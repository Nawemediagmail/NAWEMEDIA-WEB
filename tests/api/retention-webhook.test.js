// Retención en el flujo del Electronic Press Kit (PR #65): toda actualización de un registro debe
// PRESERVAR su vencimiento original (nunca reiniciar ni eliminar el TTL), y las altas usan el helper.
// Ejecutar: node --test tests/api/retention-webhook.test.js   (fetch simulado; nunca toca PayPal ni Cloudflare)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const api = (f) => path.join(__dirname, '..', '..', 'sitio', 'api', f);

process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 'sec'; process.env.PAYPAL_ENV = 'sandbox';
process.env.CF_ACCOUNT_ID = 'cuenta-secreta-prueba'; process.env.CF_KV_NAMESPACE_ID = 'ns-secreto-prueba'; process.env.CF_KV_API_TOKEN = 'cf-token-secreto-prueba';
process.env.PAYPAL_WEBHOOK_ID = 'WH-1';

function mkRes() { const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; }
let calls = [];
function stubFetch(handler) {
  calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    const out = await handler(String(url), opts);
    return { ok: out.status < 400, status: out.status, headers: { get: () => null }, json: async () => out.json, text: async () => JSON.stringify(out.json || {}) };
  };
}
function fresh(f) { for (const m of [f, '_kv.js', '_retention.js']) delete require.cache[require.resolve(api(m))]; return require(api(f)); }

const NOW = () => Math.floor(Date.now() / 1000);
const PAID_EVENT = { event_type: 'INVOICING.INVOICE.PAID', create_time: '2026-12-16T12:00:00Z', resource: { invoice: { id: 'INV2-AAAA-BBBB' } } };

// Webhook con un registro almacenado; `expiration` simula lo que devuelve el listado de claves de Cloudflare.
function webhookWith({ expiration, putStatus = 200 }) {
  const stored = { 'inv:1:INV2-AAAA-BBBB': { invoiceId: 'INV2-AAAA-BBBB', status: 'payment_pending', total: 170, clientEmail: 'persona@example.com', consentAds: false } };
  const listed = [{ name: 'inv:1:INV2-AAAA-BBBB', ...(expiration === undefined ? {} : { expiration }) }, { name: 'invstat:1:INV2-AAAA-BBBB', expiration: NOW() + 1000 }];
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 't' } };
    if (url.includes('verify-webhook-signature')) return { status: 200, json: { verification_status: 'SUCCESS' } };
    if (url.includes('/keys')) { const pre = decodeURIComponent(new URL(url).searchParams.get('prefix')); return { status: 200, json: { result: listed.filter((k) => k.name.startsWith(pre)) } }; }
    if (url.includes('cloudflare.com') && opts.method === 'PUT') { if (putStatus < 400) stored[decodeURIComponent(url.split('/values/')[1].split('?')[0])] = JSON.parse(opts.body); return { status: putStatus, json: {} }; }
    if (url.includes('/values/')) return { status: 200, json: stored[decodeURIComponent(url.split('/values/')[1])] };
    return { status: 500, json: {} };
  });
  return stored;
}
const kvPuts = () => calls.filter((c) => c.url.includes('cloudflare.com') && c.opts.method === 'PUT');
const run = async () => { const h = fresh('paypal-webhook.js'); const r = mkRes(); await h({ method: 'POST', body: PAID_EVENT, headers: {} }, r); return r; };

test('webhook: al marcar pago reescribe el registro con SU vencimiento original (expiration), sin expiration_ttl', async () => {
  const exp = NOW() + 200 * 86400; // vence en 200 días (no es 12 meses completos: un reinicio se notaría)
  const stored = webhookWith({ expiration: exp });
  const r = await run();
  assert.equal(r.code, 200); assert.equal(r.body.status, 'paid');
  assert.equal(stored['inv:1:INV2-AAAA-BBBB'].status, 'paid');
  const puts = kvPuts();
  assert.equal(puts.length, 1, 'se actualiza un único registro (el personal); el operativo no se toca');
  assert.ok(puts[0].url.includes('/values/inv%3A1%3AINV2-AAAA-BBBB'));
  const qs = new URL(puts[0].url).searchParams;
  assert.equal(qs.get('expiration'), String(exp), 'se reenvía el vencimiento absoluto original');
  assert.equal(qs.get('expiration_ttl'), null, 'nunca se reinicia el plazo con expiration_ttl');
});

test('webhook: un registro histórico sin vencimiento NO recibe un TTL nuevo (no se modifica su política)', async () => {
  webhookWith({ expiration: undefined });
  const r = await run();
  assert.equal(r.code, 200);
  const qs = new URL(kvPuts()[0].url).searchParams;
  assert.equal(qs.get('expiration'), null); assert.equal(qs.get('expiration_ttl'), null);
});

test('webhook: registro a punto de vencer (<60 s) usa el piso mínimo de KV y jamás vuelve a 12 meses', async () => {
  webhookWith({ expiration: NOW() + 5 });
  const r = await run();
  assert.equal(r.code, 200);
  const exp = Number(new URL(kvPuts()[0].url).searchParams.get('expiration'));
  assert.ok(exp >= NOW() + 59 && exp <= NOW() + 65, `expiration=${exp - NOW()}s`);
});

test('webhook: nunca toca el registro operativo "invstat:" (búsqueda solo en "inv:")', async () => {
  webhookWith({ expiration: NOW() + 1000 });
  await run();
  assert.ok(kvPuts().every((c) => !c.url.includes('invstat')));
  assert.ok(calls.filter((c) => c.url.includes('/keys')).every((c) => new URL(c.url).searchParams.get('prefix') === 'inv:'));
});

for (const status of [403, 429, 500]) {
  test(`webhook: si la actualización del registro falla (KV ${status}) responde 500 para que PayPal reintente, sin enviar conversiones`, async () => {
    webhookWith({ expiration: NOW() + 1000, putStatus: status });
    const cap = []; const orig = console.error; console.error = (...a) => cap.push(a.join(' '));
    let r; try { r = await run(); } finally { console.error = orig; }
    assert.equal(r.code, 500);
    assert.ok(!calls.some((c) => /google-analytics|facebook/.test(c.url)));
    for (const l of cap) for (const x of ['persona@example.com', 'cf-token-secreto-prueba', 'cuenta-secreta-prueba', 'INV2-AAAA-BBBB']) assert.ok(!l.includes(x), `log con dato prohibido: ${x}`);
  });
}

test('_kv.update: la actualización con vencimiento no introduce expiration_ttl y el registro conserva su plazo (unidad)', async () => {
  stubFetch(() => ({ status: 200, json: {} }));
  const kv = fresh('_kv.js');
  const exp = NOW() + 1234567;
  assert.equal(await kv.update('inv:1:X', { a: 1 }, exp), true);
  assert.ok(calls[0].url.endsWith(`?expiration=${exp}`));
  assert.ok(!calls[0].url.includes('expiration_ttl'));
});

test('press-kit-payment (EPK): el alta usa el helper de retención (TTL 12/24 meses), sin recipientViewUrl y con teléfono solo en el registro personal', async () => {
  delete process.env.ADMIN_API_TOKEN;
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 'tok' } };
    if (url.endsWith('/v2/invoicing/invoices') && opts.method === 'POST') return { status: 201, json: { href: 'https://x/v2/invoicing/invoices/INV2-TEST-0001' } };
    if (url.endsWith('/send')) return { status: 202, json: {} };
    if (url.includes('/v2/invoicing/invoices/INV2-TEST-0001')) return { status: 200, json: { status: 'DRAFT', detail: { metadata: { recipient_view_url: 'https://paypal.test/i' } } } };
    return { status: 200, json: {} };
  });
  const h = fresh('press-kit-payment.js');
  const r = mkRes();
  await h({ method: 'POST', body: { djName: 'DJ Ficticio', clientEmail: 'persona@example.com', phone: '+54 9 11 5555-1234', addons: ['imgpro'], requestId: 'abcdef-1234567890-abcd' }, headers: { 'x-forwarded-for': '10.8.0.1' } }, r);
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.recipientViewUrl, 'https://paypal.test/i');
  const [personal, operational] = kvPuts();
  assert.ok(personal.url.endsWith(`?expiration_ttl=${365 * 86400}`) && personal.url.includes('/values/inv%3A'));
  assert.ok(operational.url.endsWith(`?expiration_ttl=${730 * 86400}`) && operational.url.includes('/values/invstat%3A'));
  assert.ok(personal.opts.body.includes('5555-1234') && personal.opts.body.includes('payment_pending'));
  for (const c of [personal, operational]) assert.ok(!c.opts.body.includes('paypal.test'));
  for (const prohibido of ['5555-1234', 'persona@example.com', 'DJ Ficticio']) assert.ok(!operational.opts.body.includes(prohibido));
});

test('guardia estática: ningún archivo de sitio/api escribe en KV sin pasar por _retention (altas con TTL) o _kv.update (preserva vencimiento)', () => {
  const dir = path.join(__dirname, '..', '..', 'sitio', 'api');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    if (f === '_retention.js' || f === '_kv.js') continue;
    assert.ok(!/method:\s*['"]PUT['"]/.test(src), `${f}: no debe escribir a KV directamente (usar _retention o _kv.update)`);
    assert.ok(!/kv\.put\b/.test(src), `${f}: no debe usar kv.put (sin TTL)`);
  }
  const kvSrc = fs.readFileSync(path.join(dir, '_kv.js'), 'utf8');
  assert.ok(!/\bput\b\s*[,}]/.test(kvSrc.split('module.exports')[1]), '_kv.js no debe exportar put (sin TTL)');
});
