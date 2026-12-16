// Función serverless pública: genera y envía una factura real de PayPal (Invoicing API v2)
// para el Electronic Press Kit y devuelve el link de la factura para pagarla.
// Variables de entorno (las mismas que create-invoice.js / generate-payment.js en Vercel):
// PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV ("sandbox" o "live").
// No pide contraseña porque lo dispara el propio cliente: los precios de cada ítem
// están fijos acá (no llegan desde el request) para que no se puedan alterar. El
// cliente solo elige qué ítems opcionales sumar, no su precio.
//
// Estados del pedido (se guardan en el log interno de Cloudflare KV):
//   payment_pending  → la factura fue creada y enviada por PayPal; NO hay pago.
//   paid             → lo fija únicamente /api/paypal-webhook cuando PayPal confirma el pago.
// El teléfono es obligatorio en el formulario y se guarda SOLO en el log interno (junto
// con el email), para el onboarding y el contacto. No se envía a PayPal ni a analítica.

const attempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

function isRateLimited(ip) {
  const now = Date.now();
  const record = attempts.get(ip);
  if (!record || now - record.start > WINDOW_MS) {
    attempts.set(ip, { count: 1, start: now });
    return false;
  }
  record.count += 1;
  return record.count > MAX_ATTEMPTS;
}

const BASE_ITEM = {
  name: 'Electronic Press Kit — Diseño Completo',
  description: 'Sitio interactivo con reproductores, biografía, fotos y contacto. Incluye dominio propio y 1 año de alojamiento online.',
  unitPrice: 120,
};

const ADDONS = {
  ext2y: {
    name: 'Extensión: 2 Años Online',
    description: 'Suma un año adicional de dominio y alojamiento sobre el año ya incluido.',
    unitPrice: 20,
  },
  promo1: {
    name: 'Servicio de Promoción — 1 Mes',
    description: 'Envío de tu material a clubes y promotores de nuestra base de datos durante 30 días.',
    unitPrice: 35,
  },
  promo3: {
    name: 'Servicio de Promoción — 3 Meses',
    description: 'Envío de tu material a clubes y promotores de nuestra base de datos durante 90 días.',
    unitPrice: 70,
  },
  imgpro: {
    name: 'Imagen Profesional',
    description: 'Ordenamos el link de tu biografía de Instagram y unificamos cómo te ves en internet.',
    unitPrice: 50,
  },
};

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const { logInvoice } = require('./_retention'); // log en KV con retención (ver _retention.js)

function paypalBase() {
  return process.env.PAYPAL_ENV === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

async function getAccessToken() {
  const base = paypalBase();
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const resp = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!resp.ok) throw new Error(`No se pudo autenticar con PayPal (${resp.status})`);
  const data = await resp.json();
  return data.access_token;
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email);
}

// Teléfono: se conserva tal cual lo escribe la persona (solo dígitos, +, espacios, guiones y paréntesis),
// y debe tener entre 8 y 15 dígitos (E.164).
function normalizePhone(phone) {
  if (typeof phone !== 'string') return null;
  const cleaned = phone.trim();
  if (!/^[0-9+()\-.\s]{6,32}$/.test(cleaned)) return null;
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return cleaned.replace(/\s+/g, ' ');
}

function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  return String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 100);
}

function pickUtm(utm) {
  const out = {};
  if (utm && typeof utm === 'object') {
    for (const k of UTM_KEYS) {
      if (typeof utm[k] === 'string' && utm[k]) out[k] = utm[k].replace(/[^\w\-.~%+ ]/g, '').slice(0, 100);
    }
  }
  return out;
}

async function paypalJson(url, token, opts = {}) {
  return fetch(url, {
    ...opts,
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (isRateLimited(ip)) {
    res.status(429).json({ error: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.' });
    return;
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (_) { body = null; }
    }
    const { clientEmail, phone, addons, requestId, utm, consentAds, gaClientId } = body || {};
    const djName = cleanName(body && body.djName);

    if (!djName) {
      res.status(400).json({ error: 'Ingresá tu nombre artístico' });
      return;
    }
    if (!isValidEmail(clientEmail)) {
      res.status(400).json({ error: 'Ingresá un email válido' });
      return;
    }
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      res.status(400).json({ error: 'Ingresá un teléfono / WhatsApp válido (8 a 15 dígitos, con código de país)' });
      return;
    }

    const selected = Array.isArray(addons)
      ? [...new Set(addons.filter((a) => Object.prototype.hasOwnProperty.call(ADDONS, a)))]
      : [];
    if (selected.includes('promo1') && selected.includes('promo3')) {
      res.status(400).json({ error: 'Elegí el servicio de promoción de 1 mes o de 3 meses, no ambos' });
      return;
    }

    const items = [BASE_ITEM, ...selected.map((key) => ADDONS[key])];
    const total = items.reduce((sum, it) => sum + it.unitPrice, 0);

    const base = paypalBase();
    const token = await getAccessToken();

    const invoicePayload = {
      detail: {
        currency_code: 'USD',
        note: `Electronic Press Kit · ${djName}`,
      },
      primary_recipients: [
        {
          billing_info: {
            email_address: clientEmail,
            name: { full_name: djName },
          },
        },
      ],
      items: items.map((it) => ({
        name: it.name,
        description: it.description,
        quantity: '1',
        unit_amount: { currency_code: 'USD', value: it.unitPrice.toFixed(2) },
      })),
    };

    // Idempotencia: si el navegador reintenta con el mismo requestId, PayPal devuelve la misma factura.
    const idem = typeof requestId === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(requestId)
      ? { 'PayPal-Request-Id': `epk-${requestId}` } : {};

    const createResp = await paypalJson(`${base}/v2/invoicing/invoices`, token, {
      method: 'POST',
      headers: idem,
      body: JSON.stringify(invoicePayload),
    });

    if (!createResp.ok) {
      console.error('PayPal rechazó la creación de la factura:', createResp.status, await createResp.text());
      res.status(502).json({ error: 'No pudimos generar la factura. Revisá los datos o escribinos por WhatsApp.' });
      return;
    }

    const created = await createResp.json();
    const invoiceId = String(created.href || '').split('/').pop();

    // Solo se envía si sigue en borrador (evita error al reintentar con el mismo requestId).
    let details = null;
    try {
      const d = await paypalJson(`${base}/v2/invoicing/invoices/${invoiceId}`, token);
      if (d.ok) details = await d.json();
    } catch (_) { /* se informa más abajo si no se puede enviar */ }

    if (!details || details.status === 'DRAFT') {
      const sendResp = await paypalJson(`${base}/v2/invoicing/invoices/${invoiceId}/send`, token, {
        method: 'POST',
        body: JSON.stringify({ send_to_recipient: true }),
      });
      if (!sendResp.ok) {
        console.error('Factura creada pero no enviada:', invoiceId, sendResp.status, await sendResp.text());
        res.status(502).json({ error: `La factura se creó (ID ${invoiceId}) pero no se pudo enviar. Escribinos por WhatsApp y la resolvemos.` });
        return;
      }
      try {
        const d2 = await paypalJson(`${base}/v2/invoicing/invoices/${invoiceId}`, token);
        if (d2.ok) details = await d2.json();
      } catch (_) { /* no crítico */ }
    }

    const recipientViewUrl = details?.detail?.metadata?.recipient_view_url || null;
    const env = process.env.PAYPAL_ENV === 'live' ? 'live' : 'sandbox';
    const now = new Date().toISOString();

    // Log interno (Cloudflare KV) con política de retención (_retention.js): registro personal 12 meses
    // (acá —y solo acá— se guarda el teléfono) + registro operativo 24 meses. No persiste recipientViewUrl.
    // Nunca lanza: un fallo del registro no afecta ni duplica la factura ya creada y enviada.
    await logInvoice({
      invoiceId,
      env,
      source: 'press-kit-web',
      status: 'payment_pending',
      djName,
      clientEmail,
      phone: cleanPhone,
      currency: 'USD',
      addons: selected,
      total: Number(total.toFixed(2)),
      recipientViewUrl,
      utm: pickUtm(utm),
      consentAds: consentAds === true,
      gaClientId: consentAds === true && typeof gaClientId === 'string' && /^[\d.]{3,40}$/.test(gaClientId) ? gaClientId : null,
      createdAt: now,
    });

    res.status(200).json({
      ok: true,
      invoiceId,
      env,
      status: 'payment_pending',
      total: Number(total.toFixed(2)),
      recipientViewUrl,
    });
  } catch (err) {
    console.error('press-kit-payment:', err && err.message);
    res.status(500).json({ error: 'Error inesperado. Probá de nuevo o escribinos por WhatsApp.' });
  }
};

module.exports._internals = { normalizePhone, isValidEmail, cleanName, pickUtm, ADDONS, BASE_ITEM };
