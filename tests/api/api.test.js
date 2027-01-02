// Ejecutar: node --test tests/api/   (sin dependencias; `fetch` está simulado, nunca se llama a PayPal real)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const api = (f) => path.join(__dirname, '..', '..', 'sitio', 'api', f);

function mkRes() {
  const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
}
let calls;
function stubFetch(handler) {
  calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    const out = await handler(String(url), opts);
    return {
      ok: out.status < 400, status: out.status,
      json: async () => out.json, text: async () => JSON.stringify(out.json || {}),
    };
  };
}
function fresh(f) { delete require.cache[require.resolve(api(f))]; delete require.cache[require.resolve(api('_kv.js'))]; return require(api(f)); }

const goodBody = { djName: 'DJ Prueba', clientEmail: 'a@b.com', phone: '+54 9 11 5555-1234', addons: ['imgpro'], requestId: 'abcdef-1234567890-abcd' };
let ip = 0;
const mkReq = (body, extra = {}) => ({ method: 'POST', body, headers: { 'x-forwarded-for': `10.0.0.${++ip}` }, ...extra });

process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 'sec'; process.env.PAYPAL_ENV = 'sandbox';
process.env.CF_ACCOUNT_ID = 'a'; process.env.CF_KV_NAMESPACE_ID = 'n'; process.env.CF_KV_API_TOKEN = 't';

function paypalHappy(url, opts) {
  if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 'tok' } };
  if (url.endsWith('/v2/invoicing/invoices') && opts.method === 'POST') return { status: 201, json: { href: 'https://x/v2/invoicing/invoices/INV2-AAAA-BBBB' } };
  if (url.endsWith('/send')) return { status: 202, json: {} };
  if (url.includes('/v2/invoicing/invoices/INV2-AAAA-BBBB')) return { status: 200, json: { status: 'SENT', detail: { metadata: { recipient_view_url: 'https://paypal.test/inv' } } } };
  if (url.includes('cloudflare.com')) return { status: 200, json: {} };
  return { status: 500, json: {} };
}

test('press-kit-payment: rechaza método, nombre, email, teléfono', async () => {
  stubFetch(paypalHappy);
  const h = fresh('press-kit-payment.js');
  let r = mkRes(); await h({ method: 'GET', headers: {} }, r); assert.equal(r.code, 405);
  r = mkRes(); await h(mkReq({ ...goodBody, djName: ' ' }), r); assert.equal(r.code, 400);
  r = mkRes(); await h(mkReq({ ...goodBody, clientEmail: 'mal' }), r); assert.equal(r.code, 400);
  r = mkRes(); await h(mkReq({ ...goodBody, phone: '' }), r); assert.equal(r.code, 400);
  r = mkRes(); await h(mkReq({ ...goodBody, phone: '123' }), r); assert.equal(r.code, 400);
  r = mkRes(); await h(mkReq({ ...goodBody, phone: 'abc12345678' }), r); assert.equal(r.code, 400);
  assert.equal(calls.length, 0, 'no debe llamar a ningún servicio con datos inválidos');
});

test('press-kit-payment: promo1 y promo3 son excluyentes', async () => {
  stubFetch(paypalHappy);
  const h = fresh('press-kit-payment.js');
  const r = mkRes(); await h(mkReq({ ...goodBody, addons: ['promo1', 'promo3'] }), r);
  assert.equal(r.code, 400); assert.equal(calls.length, 0);
});

test('press-kit-payment: precios fijos server-side y cálculo de adicionales', async () => {
  stubFetch(paypalHappy);
  const h = fresh('press-kit-payment.js');
  const r = mkRes();
  await h(mkReq({ ...goodBody, addons: ['ext2y', 'promo3', 'imgpro', 'inexistente', 'ext2y'], price: 1, total: 1 }), r);
  assert.equal(r.code, 200);
  assert.equal(r.body.total, 120 + 20 + 70 + 50);
  assert.equal(r.body.status, 'payment_pending');
  const create = calls.find((c) => c.url.endsWith('/v2/invoicing/invoices') && c.opts.method === 'POST');
  const payload = JSON.parse(create.opts.body);
  assert.equal(payload.items.length, 4);
  assert.match(payload.items[0].name, /Electronic Press Kit/);
  assert.ok(!JSON.stringify(payload).includes('555'), 'el teléfono no debe viajar a PayPal');
  assert.equal(create.opts.headers['PayPal-Request-Id'], 'epk-abcdef-1234567890-abcd');
});

test('press-kit-payment: teléfono solo en el log interno; estado payment_pending', async () => {
  stubFetch(paypalHappy);
  const h = fresh('press-kit-payment.js');
  const r = mkRes(); await h(mkReq({ ...goodBody, utm: { utm_source: 'meta', utm_medium: 'paid', evil: 'x', utm_campaign: '<script>' }, consentAds: false }), r);
  assert.equal(r.code, 200);
  const put = calls.find((c) => c.url.includes('cloudflare.com') && c.opts.method === 'PUT');
  assert.ok(put, 'debe guardar el log');
  const rec = JSON.parse(put.opts.body);
  assert.equal(rec.phone, '+54 9 11 5555-1234');
  assert.equal(rec.status, 'payment_pending');
  assert.deepEqual(Object.keys(rec.utm).sort(), ['utm_campaign', 'utm_medium', 'utm_source']);
  assert.ok(!rec.utm.utm_campaign.includes('<'));
  assert.equal(rec.gaClientId, null);
  assert.ok(!('paidAt' in rec));
});

test('press-kit-payment: errores de PayPal no se filtran al cliente', async () => {
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 'tok' } };
    return { status: 422, json: { name: 'SECRETO_INTERNO' } };
  });
  const h = fresh('press-kit-payment.js');
  const r = mkRes(); await h(mkReq(goodBody), r);
  assert.equal(r.code, 502);
  assert.ok(!JSON.stringify(r.body).includes('SECRETO_INTERNO'));
});

test('press-kit-payment: rate limit', async () => {
  stubFetch(paypalHappy);
  const h = fresh('press-kit-payment.js');
  let last;
  for (let i = 0; i < 7; i++) { last = mkRes(); await h({ method: 'POST', body: { djName: '' }, headers: { 'x-forwarded-for': '9.9.9.9' } }, last); }
  assert.equal(last.code, 429);
});

test('create-invoice / invoice-log: fallan cerrado sin token y con token incorrecto', async () => {
  for (const f of ['create-invoice.js', 'invoice-log.js']) {
    stubFetch(paypalHappy);
    delete process.env.ADMIN_API_TOKEN;
    let h = fresh(f);
    let r = mkRes(); await h({ method: 'POST', body: {}, headers: {} }, r); assert.equal(r.code, 503, f);
    process.env.ADMIN_API_TOKEN = 'correcto';
    h = fresh(f);
    r = mkRes(); await h({ method: 'POST', body: {}, headers: { 'x-admin-token': 'incorrecto' } }, r); assert.equal(r.code, 401, f);
    r = mkRes(); await h({ method: 'POST', body: {}, headers: {} }, r); assert.equal(r.code, 401, f);
    assert.equal(calls.length, 0, 'sin token no debe llamarse a servicios externos');
  }
  delete process.env.ADMIN_API_TOKEN;
});

test('paypal-webhook: sin configurar → 503; firma inválida → 401; pago válido → paid', async () => {
  delete process.env.PAYPAL_WEBHOOK_ID;
  stubFetch(paypalHappy);
  let h = fresh('paypal-webhook.js');
  let r = mkRes(); await h({ method: 'POST', body: {}, headers: {} }, r); assert.equal(r.code, 503);

  process.env.PAYPAL_WEBHOOK_ID = 'WH-1';
  h = fresh('paypal-webhook.js');
  stubFetch((url) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 't' } };
    if (url.includes('verify-webhook-signature')) return { status: 200, json: { verification_status: 'FAILURE' } };
    return { status: 500, json: {} };
  });
  r = mkRes(); await h({ method: 'POST', body: { event_type: 'INVOICING.INVOICE.PAID' }, headers: {} }, r); assert.equal(r.code, 401);

  const stored = { 'inv:1:INV2-AAAA-BBBB': { invoiceId: 'INV2-AAAA-BBBB', status: 'payment_pending', total: 170, clientEmail: 'a@b.com', consentAds: false } };
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 't' } };
    if (url.includes('verify-webhook-signature')) return { status: 200, json: { verification_status: 'SUCCESS' } };
    if (url.includes('/keys')) return { status: 200, json: { result: Object.keys(stored).map((name) => ({ name })) } };
    if (url.includes('cloudflare.com') && opts.method === 'PUT') { const k = decodeURIComponent(url.split('/values/')[1]); stored[k] = JSON.parse(opts.body); return { status: 200, json: {} }; }
    if (url.includes('/values/')) { const k = decodeURIComponent(url.split('/values/')[1]); return { status: 200, json: stored[k] }; }
    return { status: 500, json: {} };
  });
  r = mkRes(); await h({ method: 'POST', body: { event_type: 'INVOICING.INVOICE.PAID', resource: { invoice: { id: 'INV2-AAAA-BBBB' } } }, headers: {} }, r);
  assert.equal(r.code, 200); assert.equal(r.body.status, 'paid');
  assert.equal(stored['inv:1:INV2-AAAA-BBBB'].status, 'paid');
  assert.deepEqual(r.body.conversions, { ga4: false, meta: false }, 'sin consentimiento no se envían conversiones');
  // duplicado
  r = mkRes(); await h({ method: 'POST', body: { event_type: 'INVOICING.INVOICE.PAID', resource: { invoice: { id: 'INV2-AAAA-BBBB' } } }, headers: {} }, r);
  assert.equal(r.body.duplicate, true);
  // otro evento
  r = mkRes(); await h({ method: 'POST', body: { event_type: 'INVOICING.INVOICE.CREATED' }, headers: {} }, r);
  assert.equal(r.body.ignored, 'INVOICING.INVOICE.CREATED');
});
