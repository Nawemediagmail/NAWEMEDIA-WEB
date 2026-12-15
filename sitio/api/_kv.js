// Helper compartido (prefijo "_" = no es endpoint). Cloudflare KV: mismo namespace y
// mismas variables que el log histórico: CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN.
function cfg() {
  const { CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN } = process.env;
  if (!CF_ACCOUNT_ID || !CF_KV_NAMESPACE_ID || !CF_KV_API_TOKEN) return null;
  return {
    base: `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/storage/kv/namespaces/${CF_KV_NAMESPACE_ID}`,
    headers: { Authorization: `Bearer ${CF_KV_API_TOKEN}` },
  };
}

async function put(key, value) {
  const c = cfg();
  if (!c) return false;
  const r = await fetch(`${c.base}/values/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { ...c.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  return r.ok;
}

async function get(key) {
  const c = cfg();
  if (!c) return null;
  const r = await fetch(`${c.base}/values/${encodeURIComponent(key)}`, { headers: c.headers });
  if (!r.ok) return null;
  try { return JSON.parse(await r.text()); } catch (_) { return null; }
}

async function listKeys(prefix) {
  const c = cfg();
  if (!c) return [];
  const r = await fetch(`${c.base}/keys?prefix=${encodeURIComponent(prefix)}&limit=1000`, { headers: c.headers });
  if (!r.ok) return [];
  const d = await r.json();
  return (d.result || []).map((k) => k.name);
}

module.exports = { put, get, listKeys, configured: () => !!cfg() };
