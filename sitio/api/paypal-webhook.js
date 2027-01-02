// Webhook de PayPal: ÚNICA fuente de "pago confirmado" para el Electronic Press Kit.
// Requiere (en Vercel): PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV y PAYPAL_WEBHOOK_ID
// (ID del webhook registrado en el panel de PayPal con el evento INVOICING.INVOICE.PAID).
// Falla cerrado: sin PAYPAL_WEBHOOK_ID o con firma inválida no se registra nada.
//
// Al confirmarse el pago actualiza el registro interno (estado `paid`) y, SOLO si hay
// variables de entorno configuradas y la persona dio consentimiento publicitario, envía
// la conversión server-side (GA4 Measurement Protocol / Meta CAPI) con event_id estable
// `paid_<invoiceId>` para desduplicar. Nada de eso se contrata ni se activa por defecto.

const crypto = require('crypto');
const kv = require('./_kv');

function paypalBase() {
  return process.env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

async function getAccessToken() {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const r = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!r.ok) throw new Error(`auth ${r.status}`);
  return (await r.json()).access_token;
}

async function verifySignature(headers, event) {
  const token = await getAccessToken();
  const r = await fetch(`${paypalBase()}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: process.env.PAYPAL_WEBHOOK_ID,
      webhook_event: event,
    }),
  });
  if (!r.ok) return false;
  return (await r.json()).verification_status === 'SUCCESS';
}

// Devuelve también `expiration` (vencimiento original del registro) para preservarlo al actualizar.
async function findRecord(invoiceId) {
  const entries = await kv.listEntries('inv:');
  const hit = entries.find((e) => e.name.endsWith(`:${invoiceId}`));
  if (!hit) return { key: null, rec: null, expiration: undefined };
  return { key: hit.name, rec: await kv.get(hit.name), expiration: hit.expiration };
}

async function sendServerConversions(rec) {
  const out = { ga4: false, meta: false };
  // Solo con consentimiento explícito registrado en el checkout.
  if (!rec || rec.consentAds !== true) return out;
  const eventId = `paid_${rec.invoiceId}`;
  const value = Number(rec.total) || 0;
  try {
    if (process.env.GA4_MEASUREMENT_ID && process.env.GA4_API_SECRET && rec.gaClientId) {
      const r = await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(process.env.GA4_MEASUREMENT_ID)}&api_secret=${encodeURIComponent(process.env.GA4_API_SECRET)}`, {
        method: 'POST',
        body: JSON.stringify({
          client_id: rec.gaClientId,
          events: [{ name: 'purchase', params: { transaction_id: rec.invoiceId, value, currency: 'USD' } }],
        }),
      });
      out.ga4 = r.ok;
    }
  } catch (e) { console.error('GA4 MP:', e && e.message); }
  try {
    if (process.env.META_PIXEL_ID && process.env.META_CAPI_TOKEN) {
      const hash = (s) => crypto.createHash('sha256').update(String(s).trim().toLowerCase()).digest('hex');
      const r = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(process.env.META_PIXEL_ID)}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: [{
            event_name: 'Purchase',
            event_time: Math.floor(Date.now() / 1000),
            event_id: eventId,
            action_source: 'website',
            event_source_url: 'https://www.nawemedia.com/electronic-press-kit/',
            user_data: { em: [hash(rec.clientEmail)] },
            custom_data: { currency: 'USD', value },
          }],
        }),
      });
      out.meta = r.ok;
    }
  } catch (e) { console.error('Meta CAPI:', e && e.message); }
  return out;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }
  if (!process.env.PAYPAL_WEBHOOK_ID) {
    res.status(503).json({ error: 'Webhook no configurado' });
    return;
  }
  try {
    let event = req.body;
    if (typeof event === 'string') {
      try { event = JSON.parse(event); } catch (_) { event = null; }
    }
    if (!event || typeof event !== 'object') {
      res.status(400).json({ error: 'Cuerpo inválido' });
      return;
    }
    const ok = await verifySignature(req.headers || {}, event);
    if (!ok) {
      res.status(401).json({ error: 'Firma inválida' });
      return;
    }
    if (event.event_type !== 'INVOICING.INVOICE.PAID') {
      res.status(200).json({ ok: true, ignored: event.event_type || null });
      return;
    }
    const invoiceId = event.resource?.invoice?.id || event.resource?.id;
    if (!invoiceId || !/^INV2-[A-Z0-9-]+$/.test(String(invoiceId))) {
      res.status(200).json({ ok: true, ignored: 'sin invoiceId reconocible' });
      return;
    }
    const { key, rec, expiration } = await findRecord(invoiceId);
    if (!key || !rec) {
      // Factura emitida fuera de este flujo (p. ej. admin): no hay registro que actualizar.
      res.status(200).json({ ok: true, ignored: 'factura sin registro' });
      return;
    }
    if (rec.status === 'paid') {
      res.status(200).json({ ok: true, duplicate: true });
      return;
    }
    const paid = { ...rec, status: 'paid', paidAt: event.create_time || new Date().toISOString() };
    // Retención: se reescribe preservando el vencimiento original (nunca se reinicia ni se elimina el TTL).
    const saved = await kv.update(key, paid, expiration);
    if (!saved) {
      // No se confirma el evento: PayPal lo reintentará (la operación es idempotente por `status`).
      res.status(500).json({ error: 'No se pudo registrar el pago' });
      return;
    }
    const sent = await sendServerConversions(paid);
    res.status(200).json({ ok: true, status: 'paid', conversions: sent });
  } catch (e) {
    console.error('paypal-webhook:', e && e.message);
    res.status(500).json({ error: 'Error inesperado' });
  }
};

module.exports._internals = { sendServerConversions };
