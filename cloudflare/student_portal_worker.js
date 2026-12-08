// Optional Cloudflare Worker + KV Template for Short Student Portal Links (?id=xxxxx)
// v3.6.8 — Silent Multi-Layer Protection (Zero Password for Staff):
//   1. Strict Origin validation on /publish & /update (defaults to https://almojadwel.github.io + localhost; override via env.ALLOWED_ORIGINS)
//   2. Strict JSON schema & size validation (max 2 MB, accepts valid exam timetable payloads only)
//   3. Built-in Per-IP Rate Limiting on /publish (default 20 publishes/IP/hour; read-first so blocked spam consumes 0 KV writes)
//   4. Optional Silent Cloudflare Turnstile verification (activates automatically when env.TURNSTILE_SECRET_KEY is configured)
//   5. Private editToken in KV metadata for /update (never exposed to students on /get)
// Bind a KV namespace named `PORTALS` in Cloudflare Workers settings.

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const DEFAULT_ALLOWED_ORIGINS = ['https://almojadwel.github.io'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLOT_RE = /^\d{4}-\d{2}-\d{2}(\|[12])?$/;

function getAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) return null;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  const custom = String((env && env.ALLOWED_ORIGINS) || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const allowed = custom.length ? custom : DEFAULT_ALLOWED_ORIGINS;
  const norm = origin.replace(/\/+$/, '');
  return allowed.includes(norm) ? origin : null;
}

function makeCorsHeaders(allowOrigin) {
  return {
    'Access-Control-Allow-Origin': allowOrigin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Turnstile-Token',
    'Vary': 'Origin'
  };
}

function validatePortalPayload(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: 'Payload must be a JSON object' };
  if (obj.v !== 1) return { ok: false, error: 'Unsupported payload version' };
  if (typeof obj.t !== 'string' || obj.t.length > 160) return { ok: false, error: 'Invalid schedule title' };
  if (!Array.isArray(obj.c) || obj.c.length < 1 || obj.c.length > 3000) return { ok: false, error: 'Invalid courses array' };
  if (!Array.isArray(obj.s) || obj.s.length !== obj.c.length) return { ok: false, error: 'Slots array length mismatch' };
  for (let i = 0; i < obj.c.length; i++) {
    if (typeof obj.c[i] !== 'string' || !obj.c[i].trim() || obj.c[i].length > 200) return { ok: false, error: 'Invalid course name' };
    if (typeof obj.s[i] !== 'string' || !SLOT_RE.test(obj.s[i])) return { ok: false, error: 'Invalid exam slot format' };
  }
  const cleanN = [];
  if (obj.n !== undefined) {
    if (!Array.isArray(obj.n) || obj.n.length > 200) return { ok: false, error: 'Invalid holidays array' };
    for (let i = 0; i < obj.n.length; i++) {
      if (typeof obj.n[i] !== 'string' || !DATE_RE.test(obj.n[i])) return { ok: false, error: 'Invalid holiday date' };
      cleanN.push(obj.n[i]);
    }
  }
  if (!obj.e || typeof obj.e !== 'object' || Array.isArray(obj.e)) return { ok: false, error: 'Invalid enrollments object' };
  const sids = Object.keys(obj.e);
  if (sids.length < 1 || sids.length > 50000) return { ok: false, error: 'Enrollments count out of bounds' };
  const cleanE = {};
  for (let k = 0; k < sids.length; k++) {
    const sid = sids[k];
    if (!sid || sid.length > 64) return { ok: false, error: 'Invalid student ID' };
    const idxs = obj.e[sid];
    if (!Array.isArray(idxs) || idxs.length < 1 || idxs.length > 100) return { ok: false, error: 'Invalid student course list' };
    for (let j = 0; j < idxs.length; j++) {
      const ci = idxs[j];
      if (!Number.isInteger(ci) || ci < 0 || ci >= obj.c.length) return { ok: false, error: 'Course index out of range' };
    }
    cleanE[sid] = idxs;
  }
  return { ok: true, clean: { v: 1, t: obj.t, n: cleanN, c: obj.c, s: obj.s, e: cleanE } };
}

async function verifyTurnstileIfConfigured(request, env, ip) {
  const secret = String((env && env.TURNSTILE_SECRET_KEY) || '').trim();
  if (!secret) return { ok: true };
  const token = String(request.headers.get('X-Turnstile-Token') || '').trim();
  if (!token) return { ok: false, error: 'Missing Turnstile verification token' };
  try {
    const form = new URLSearchParams();
    form.append('secret', secret);
    form.append('response', token);
    if (ip) form.append('remoteip', ip);
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const data = await resp.json();
    return data && data.success ? { ok: true } : { ok: false, error: 'Turnstile verification failed' };
  } catch (_) {
    return { ok: false, error: 'Turnstile verification unavailable' };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const reqOrigin = request.headers.get('Origin') || '';
    const allowedOrigin = getAllowedOrigin(request, env);

    if (request.method === 'OPTIONS') {
      const optCors = (url.pathname === '/publish' || url.pathname === '/update') ? makeCorsHeaders(allowedOrigin || DEFAULT_ALLOWED_ORIGINS[0]) : makeCorsHeaders('*');
      return new Response(null, { status: 204, headers: optCors });
    }

    if (url.pathname === '/get' && request.method === 'GET') {
      const getCors = makeCorsHeaders('*');
      const id = String(url.searchParams.get('id') || '').trim();
      if (!id || !/^[a-zA-Z0-9_-]{4,32}$/.test(id)) return new Response('Missing or invalid id', { status: 400, headers: getCors });
      const data = await env.PORTALS.get(id);
      if (!data) return new Response('Not found', { status: 404, headers: getCors });
      return new Response(data, { headers: { ...getCors, 'Content-Type': 'application/json' } });
    }

    if ((url.pathname === '/publish' || url.pathname === '/update') && request.method === 'POST') {
      if (reqOrigin && !allowedOrigin) {
        return new Response(JSON.stringify({ error: 'Origin not allowed' }), { status: 403, headers: { ...makeCorsHeaders(DEFAULT_ALLOWED_ORIGINS[0]), 'Content-Type': 'application/json' } });
      }
      if (!reqOrigin && String((env && env.ALLOW_NO_ORIGIN) || '') !== 'true') {
        return new Response(JSON.stringify({ error: 'Missing Origin header' }), { status: 403, headers: { ...makeCorsHeaders(DEFAULT_ALLOWED_ORIGINS[0]), 'Content-Type': 'application/json' } });
      }
      const writeCors = makeCorsHeaders(allowedOrigin || DEFAULT_ALLOWED_ORIGINS[0]);
      const jsonHeaders = { ...writeCors, 'Content-Type': 'application/json' };
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

      if (url.pathname === '/publish') {
        const maxPerWin = Math.max(1, Number((env && env.RATE_LIMIT_MAX) || 20) || 20);
        const winSec = Math.max(60, Number((env && env.RATE_LIMIT_WINDOW) || 3600) || 3600);
        const rlKey = 'rl:' + ip;
        const currentCount = Number(await env.PORTALS.get(rlKey)) || 0;
        if (currentCount >= maxPerWin) {
          return new Response(JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }), { status: 429, headers: jsonHeaders });
        }

        const tsCheck = await verifyTurnstileIfConfigured(request, env, ip);
        if (!tsCheck.ok) {
          return new Response(JSON.stringify({ error: tsCheck.error }), { status: 403, headers: jsonHeaders });
        }

        const rawBody = await request.text();
        if (rawBody.length > MAX_PAYLOAD_BYTES) {
          return new Response(JSON.stringify({ error: 'Payload too large (max 2MB)' }), { status: 413, headers: jsonHeaders });
        }
        let parsed;
        try { parsed = JSON.parse(rawBody); } catch (_) { return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: jsonHeaders }); }
        const valid = validatePortalPayload(parsed);
        if (!valid.ok) return new Response(JSON.stringify({ error: valid.error }), { status: 400, headers: jsonHeaders });

        const cleanStr = JSON.stringify(valid.clean);
        const id = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
        const editToken = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
        await env.PORTALS.put(id, cleanStr, { expirationTtl: 90 * 24 * 3600, metadata: { editToken } });
        await env.PORTALS.put(rlKey, String(currentCount + 1), { expirationTtl: winSec });
        return new Response(JSON.stringify({ id, editToken }), { headers: jsonHeaders });
      }

      if (url.pathname === '/update') {
        let reqData;
        try { reqData = await request.json(); } catch (_) { return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: jsonHeaders }); }
        const id = String(reqData && reqData.id || '').trim();
        const editToken = String(reqData && reqData.editToken || '').trim();
        if (!id || !editToken || !reqData.payload) return new Response(JSON.stringify({ error: 'Missing id, editToken, or payload' }), { status: 400, headers: jsonHeaders });
        const valid = validatePortalPayload(reqData.payload);
        if (!valid.ok) return new Response(JSON.stringify({ error: valid.error }), { status: 400, headers: jsonHeaders });
        const payloadStr = JSON.stringify(valid.clean);
        if (payloadStr.length > MAX_PAYLOAD_BYTES) return new Response(JSON.stringify({ error: 'Payload too large (max 2MB)' }), { status: 413, headers: jsonHeaders });
        const existing = await env.PORTALS.getWithMetadata(id);
        if (!existing || existing.value === null) return new Response(JSON.stringify({ error: 'Link not found or expired' }), { status: 404, headers: jsonHeaders });
        if (!existing.metadata || existing.metadata.editToken !== editToken) return new Response(JSON.stringify({ error: 'Invalid edit token' }), { status: 403, headers: jsonHeaders });
        await env.PORTALS.put(id, payloadStr, { expirationTtl: 90 * 24 * 3600, metadata: { editToken } });
        return new Response(JSON.stringify({ id, updated: true }), { headers: jsonHeaders });
      }
    }

    return new Response('Smart Scheduler Student Portal Worker (v3.6.8)', { headers: makeCorsHeaders('*') });
  }
};
