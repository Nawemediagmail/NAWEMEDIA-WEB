/* NAWEMEDIA · medición publicitaria del Electronic Press Kit
 * - Consentimiento: por defecto TODO denegado (Google Consent Mode v2). Nada se carga ni se guarda
 *   de publicidad hasta que la persona acepta. Rechazar = sin cookies de publicidad ni Meta Pixel.
 * - GA4 (ya existente): G-7KXMLDBHQF. Meta Pixel: se activa solo si META_PIXEL_ID tiene valor Y hay consentimiento.
 * - UTM: se capturan de la URL y se conservan en sessionStorage durante la visita.
 * - Eventos con deduplicación (once por carga de página). `purchase` NUNCA se dispara desde el navegador:
 *   solo lo envía el servidor cuando PayPal confirma el pago (api/paypal-webhook.js).
 * Sin dependencias ni build. */
(function () {
  'use strict';

  var GA_ID = 'G-7KXMLDBHQF';
  var META_PIXEL_ID = ''; // PENDIENTE: ID de Meta Pixel (no existe aún). Vacío = Pixel desactivado.
  // Aislamiento de medición: los proveedores (GA4 / Meta) solo se cargan en el dominio de producción.
  // Previews de Vercel, localhost y entornos de prueba NO envían nada a las propiedades reales; los
  // eventos siguen registrándose en dataLayer para poder probarlos.
  var PROD_HOSTS = ['www.nawemedia.com', 'nawemedia.com'];
  var IS_PROD_HOST = PROD_HOSTS.indexOf(String(window.location.hostname).toLowerCase()) !== -1;
  var CONSENT_KEY = 'nw_consent_v1';
  var UTM_KEY = 'nw_utm';
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  var w = window;
  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  w.gtag = w.gtag || gtag;

  // ---------- consentimiento ----------
  function readConsent() {
    try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); } catch (e) { return null; }
  }
  function saveConsent(granted) {
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ granted: !!granted, ts: Date.now() })); } catch (e) { /* ok */ }
  }
  var stored = readConsent();
  var granted = !!(stored && stored.granted === true);

  gtag('consent', 'default', {
    ad_storage: granted ? 'granted' : 'denied',
    ad_user_data: granted ? 'granted' : 'denied',
    ad_personalization: granted ? 'granted' : 'denied',
    analytics_storage: granted ? 'granted' : 'denied',
    wait_for_update: 500
  });

  // ---------- UTM ----------
  function captureUtm() {
    try {
      var p = new URLSearchParams(w.location.search);
      var found = {};
      UTM_KEYS.forEach(function (k) {
        var v = p.get(k);
        if (v) found[k] = v.replace(/[^\w\-.~%+ ]/g, '').slice(0, 100);
      });
      if (Object.keys(found).length) sessionStorage.setItem(UTM_KEY, JSON.stringify(found));
    } catch (e) { /* ok */ }
  }
  function getUtm() {
    try { return JSON.parse(sessionStorage.getItem(UTM_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  captureUtm();

  // ---------- carga de proveedores ----------
  var gaLoaded = false;
  function loadGA() {
    if (gaLoaded || !IS_PROD_HOST) return; gaLoaded = true;
    var s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    gtag('js', new Date());
    gtag('config', GA_ID);
  }

  var pixelLoaded = false;
  function loadPixel() {
    if (pixelLoaded || !IS_PROD_HOST || !META_PIXEL_ID || !granted) return; pixelLoaded = true;
    /* eslint-disable */
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(w, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    w.fbq('init', META_PIXEL_ID);
    w.fbq('track', 'PageView');
  }

  function fetchClientId() {
    if (!granted) return;
    try { gtag('get', GA_ID, 'client_id', function (id) { NWA.clientId = id || null; }); } catch (e) { /* ok */ }
  }

  // ---------- eventos ----------
  var fired = {};
  function send(name, params, opts) {
    opts = opts || {};
    var key = opts.dedupeKey || name;
    if (opts.once !== false) { if (fired[key]) return false; fired[key] = true; }
    var p = Object.assign({}, params || {}, getUtm());
    gtag('event', name, p);
    if (w.fbq && opts.meta) {
      var m = opts.meta; // { type: 'track'|'trackCustom', name, params, eventID }
      var extra = m.eventID ? { eventID: m.eventID } : undefined;
      w.fbq(m.type || 'trackCustom', m.name, m.params || {}, extra);
    }
    return true;
  }

  var NWA = {
    clientId: null,
    hasConsent: function () { return granted; },
    getUtm: getUtm,
    track: send,
    openConsent: function () { showBanner(true); },
    // Eventos del embudo comercial
    landingView: function () { send('epk_landing_view', { content_name: 'Electronic Press Kit' }, { meta: { type: 'track', name: 'ViewContent', params: { content_name: 'Electronic Press Kit' } } }); },
    showreelPlay: function (info) { send('showreel_play', info, { meta: { type: 'trackCustom', name: 'ShowreelPlay' } }); },
    portfolioOpen: function (name) { send('portfolio_open', { item_name: name }, { dedupeKey: 'portfolio_open:' + name, meta: { type: 'trackCustom', name: 'PortfolioOpen', params: { item_name: name } } }); },
    whatsappClick: function (where) { send('whatsapp_click', { location: where }, { once: false, meta: { type: 'track', name: 'Contact', params: { method: 'whatsapp' } } }); },
    beginCheckout: function () { send('begin_checkout', { content_name: 'Electronic Press Kit', currency: 'USD', value: 120 }, { meta: { type: 'track', name: 'InitiateCheckout', params: { content_name: 'Electronic Press Kit', currency: 'USD', value: 120 } } }); },
    // Solicitud de factura (NO es pago). event_id = invoiceId para deduplicar.
    invoiceRequest: function (invoiceId, value) {
      send('invoice_request', { transaction_id: invoiceId, currency: 'USD', value: value }, {
        dedupeKey: 'invoice_request:' + invoiceId,
        meta: { type: 'track', name: 'Lead', params: { currency: 'USD', value: value, content_name: 'Electronic Press Kit' }, eventID: 'inv_' + invoiceId }
      });
    }
  };
  w.NWA = NWA;

  // ---------- banner de consentimiento ----------
  function showBanner(force) {
    if (!force && stored) return;
    if (document.getElementById('nw-consent')) return;
    var box = document.createElement('div');
    box.id = 'nw-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Preferencias de cookies');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2000;max-width:560px;margin:0 auto;background:#14141c;color:#e8e8ee;border:1px solid rgba(245,158,11,.45);border-radius:14px;padding:16px 18px;font:13px/1.5 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)';
    box.innerHTML = '<p style="margin:0 0 12px">Usamos cookies de analítica y publicidad (Google y Meta) para medir visitas y campañas. Podés aceptar o rechazar; el sitio funciona igual. <a href="/privacidad/" style="color:#f5b83d">Más información</a></p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" data-a="1" style="flex:1;min-width:120px;padding:10px 14px;border-radius:8px;border:0;background:#f5b83d;color:#1a1200;font-weight:700;cursor:pointer">Aceptar</button>' +
      '<button type="button" data-a="0" style="flex:1;min-width:120px;padding:10px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#e8e8ee;font-weight:600;cursor:pointer">Rechazar</button></div>';
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-a]'); if (!b) return;
      setConsent(b.getAttribute('data-a') === '1');
      box.remove();
    });
    document.body.appendChild(box);
  }

  function setConsent(ok) {
    granted = !!ok;
    stored = { granted: granted };
    saveConsent(granted);
    var v = granted ? 'granted' : 'denied';
    gtag('consent', 'update', { ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v });
    if (granted) { loadPixel(); fetchClientId(); }
  }

  // ---------- init ----------
  loadGA();
  if (granted) { loadPixel(); fetchClientId(); }

  function onReady() {
    showBanner(false);
    // Delegación: WhatsApp, portafolio, showreel
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a');
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (/^https:\/\/wa\.me\//.test(href)) NWA.whatsappClick(a.getAttribute('data-where') || 'link');
      var item = a.getAttribute('data-portfolio');
      if (item) NWA.portfolioOpen(item);
    }, true);
    var vid = document.querySelector('video[data-showreel]');
    if (vid) vid.addEventListener('play', function () { NWA.showreelPlay({ video: vid.getAttribute('data-showreel') }); }, { once: true });
    var reopen = document.querySelectorAll('[data-open-consent]');
    Array.prototype.forEach.call(reopen, function (el) { el.addEventListener('click', function (ev) { ev.preventDefault(); NWA.openConsent(); }); });
    if (document.body.hasAttribute('data-epk-landing')) NWA.landingView();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady); else onReady();
})();
