// Optional Cloudflare Worker + KV Template for Short Student Portal Links (?id=xxxxx)
// Supports publishing new links (/publish) and updating an existing link in-place (/update)
// using a private editToken stored in KV metadata (never exposed to students on /get).
// Bind a KV namespace named `PORTALS` in Cloudflare Workers settings.
export default {
  async fetch(request, env) {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url), jsonHeaders = { ...cors, 'Content-Type': 'application/json' };
    if (url.pathname === '/publish' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > 1024 * 1024) return new Response(JSON.stringify({ error: 'Payload too large' }), { status: 413, headers: jsonHeaders });
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 8), editToken = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
      await env.PORTALS.put(id, body, { expirationTtl: 90 * 24 * 3600, metadata: { editToken } });
      return new Response(JSON.stringify({ id, editToken }), { headers: jsonHeaders });
    }
    if (url.pathname === '/update' && request.method === 'POST') {
      let reqData; try { reqData = await request.json(); } catch (_) { return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: jsonHeaders }); }
      const id = String(reqData && reqData.id || '').trim(), editToken = String(reqData && reqData.editToken || '').trim(), payloadStr = JSON.stringify(reqData && reqData.payload || null);
      if (!id || !editToken || !reqData.payload) return new Response(JSON.stringify({ error: 'Missing id, editToken, or payload' }), { status: 400, headers: jsonHeaders });
      if (payloadStr.length > 1024 * 1024) return new Response(JSON.stringify({ error: 'Payload too large' }), { status: 413, headers: jsonHeaders });
      const existing = await env.PORTALS.getWithMetadata(id);
      if (!existing || existing.value === null) return new Response(JSON.stringify({ error: 'Link not found or expired' }), { status: 404, headers: jsonHeaders });
      if (!existing.metadata || existing.metadata.editToken !== editToken) return new Response(JSON.stringify({ error: 'Invalid edit token' }), { status: 403, headers: jsonHeaders });
      await env.PORTALS.put(id, payloadStr, { expirationTtl: 90 * 24 * 3600, metadata: { editToken } });
      return new Response(JSON.stringify({ id, updated: true }), { headers: jsonHeaders });
    }
    if (url.pathname === '/get' && request.method === 'GET') {
      const id = url.searchParams.get('id'); if (!id) return new Response('Missing id', { status: 400, headers: cors });
      const data = await env.PORTALS.get(id); if (!data) return new Response('Not found', { status: 404, headers: cors });
      return new Response(data, { headers: jsonHeaders });
    }
    return new Response('Smart Scheduler Student Portal Worker (v3.6.7)', { headers: cors });
  }
};
