// Optional Cloudflare Worker + KV Template for Short Student Portal Links (?id=xxxxx)
// Bind a KV namespace named `PORTALS` in Cloudflare Workers settings.
// Then paste your deployed Worker URL into `js/site_config.js` -> `studentPortalWorkerUrl`.
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    const url = new URL(request.url);
    if (url.pathname === '/publish' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'Payload too large' }), { status: 413, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
      await env.PORTALS.put(id, body, { expirationTtl: 90 * 24 * 3600 });
      return new Response(JSON.stringify({ id }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    if (url.pathname === '/get' && request.method === 'GET') {
      const id = url.searchParams.get('id');
      if (!id) return new Response('Missing id', { status: 400, headers: cors });
      const data = await env.PORTALS.get(id);
      if (!data) return new Response('Not found', { status: 404, headers: cors });
      return new Response(data, { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    return new Response('Smart Scheduler Student Portal Worker', { headers: cors });
  }
};
