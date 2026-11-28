// Cloudflare Worker for performances-api
// Route: christianhales.com/performances-api
// Secret: NOTION_TOKEN (Notion integration "Performance Site", shared with the Performance Database page)
//
// GET /performances-api -> JSON array of performances from the Notion "Performances" database.
// The Notes column is private and is never returned.
// Responses are cached at the edge for 1 hour.

const DATABASE_ID = '426ba1739b5581b4b7a1e8b022a2bb8a';
const CACHE_SECONDS = 3600;
const ALLOWED_ORIGINS = ['https://christianhales.com', 'https://www.christianhales.com'];

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
}

const text = (prop) => (prop && prop.rich_text ? prop.rich_text.map((t) => t.plain_text).join('') : '');

async function fetchAll(token) {
  const rows = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/databases/${DATABASE_ID}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
    });
    if (!res.ok) throw new Error(`Notion ${res.status}`);
    const data = await res.json();
    for (const page of data.results) {
      const p = page.properties;
      rows.push({
        date: p.Date && p.Date.date ? p.Date.date.start : '',
        title: p.Title ? p.Title.title.map((t) => t.plain_text).join('') : '',
        composer: text(p.Composer),
        conductor: text(p.Conductor),
        soloist: text(p.Soloist),
        ensemble: p.Ensemble && p.Ensemble.select ? p.Ensemble.select.name : '',
      });
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return rows;
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Not found', { status: 404, headers: cors });

    const cache = caches.default;
    const cacheKey = new Request(new URL('/performances-api', request.url).toString());
    let cached = await cache.match(cacheKey);
    if (!cached) {
      try {
        const rows = await fetchAll(env.NOTION_TOKEN);
        cached = new Response(JSON.stringify(rows), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
        });
        ctx.waitUntil(cache.put(cacheKey, cached.clone()));
      } catch (e) {
        return new Response(JSON.stringify({ error: 'Could not load performances' }), {
          status: 502, headers: { 'Content-Type': 'application/json', ...cors },
        });
      }
    }
    const res = new Response(cached.body, cached);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },
};
