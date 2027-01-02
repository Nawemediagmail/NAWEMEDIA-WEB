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

// Actualiza un registro EXISTENTE preservando su vencimiento original (política de retención):
// reescribir una clave de KV sin `expiration` borra su TTL, por eso este es el único camino de escritura
// de este helper (las altas nuevas con TTL viven en _retention.js).
//  - `expiration`: epoch (segundos) tal como lo devuelve listEntries(). Se reenvía tal cual, sin reiniciar el plazo.
//  - Sin `expiration` (registro histórico que nunca tuvo TTL): se reescribe sin TTL, igual que antes; no se agrega ni se quita nada.
//  - KV exige que `expiration` esté al menos 60 s en el futuro: si el registro vence en menos de 60 s se usa ese piso mínimo.
// Devuelve true/false; ante error registra solo el HTTP (sin key, URL, cuerpo ni datos personales).
async function update(key, value, expiration) {
  const c = cfg();
  if (!c) return false;
  let qs = '';
  if (Number.isFinite(Number(expiration)) && Number(expiration) > 0) {
    qs = `?expiration=${Math.max(Math.floor(Number(expiration)), Math.floor(Date.now() / 1000) + 60)}`;
  }
  try {
    const r = await fetch(`${c.base}/values/${encodeURIComponent(key)}${qs}`, {
      method: 'PUT',
      headers: { ...c.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
    if (!r.ok) console.error('[kv] actualización fallida', JSON.stringify({ status: r.status }));
    return r.ok;
  } catch (e) {
    console.error('[kv] actualización fallida', JSON.stringify({ reason: (e && e.name) || 'Error' }));
    return false;
  }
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

// Igual que listKeys pero con el vencimiento de cada clave: [{ name, expiration|undefined }].
async function listEntries(prefix) {
  const c = cfg();
  if (!c) return [];
  const r = await fetch(`${c.base}/keys?prefix=${encodeURIComponent(prefix)}&limit=1000`, { headers: c.headers });
  if (!r.ok) return [];
  const d = await r.json();
  return (d.result || []).map((k) => ({ name: k.name, expiration: k.expiration }));
}

module.exports = { update, get, listKeys, listEntries, configured: () => !!cfg() };
