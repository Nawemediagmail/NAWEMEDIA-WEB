/* NAWEMEDIA · checkout del Electronic Press Kit (compartido por /electronic-press-kit/ y /press-kit-web/).
 * - Precios SOLO para mostrar; los importes definitivos los fija el servidor (api/press-kit-payment.js).
 * - No guarda nombre, email ni teléfono en el navegador (antes iban a localStorage). Solo los adicionales elegidos, en sessionStorage.
 * - Envía el teléfono al servidor (se guarda solo en el registro interno, nunca en PayPal ni analítica).
 * - "Factura enviada" ≠ "pago": el pago se confirma por webhook de PayPal. */
document.addEventListener('DOMContentLoaded', function () {
  'use strict';
  var API = '/api/press-kit-payment';
  var ONBOARDING_URL = 'https://www.nawemedia.com/press-kit-web_formulario-DJ';
  var BASE = 120;
  var $ = function (id) { return document.getElementById(id); };

  var checkboxes = document.querySelectorAll('.addon-checkbox');
  var promo1 = $('addon-promo1'), promo3 = $('addon-promo3');
  var totalEl = $('total-price');
  var inputs = document.querySelectorAll('.form-required');
  var submitBtn = $('btn-submit'), statusMsg = $('status-msg'), form = $('checkout-form');
  var modal = $('success-modal'), modalInvoice = $('modal-invoice'), modalOk = $('modal-ok');
  if (!form) return;

  // Limpieza de datos personales que versiones anteriores dejaban en el navegador.
  ['dj-name', 'dj-email', 'dj-phone', 'addon-ext2y', 'addon-promo1', 'addon-promo3', 'addon-imgpro'].forEach(function (k) {
    try { localStorage.removeItem(k); } catch (e) { /* ok */ }
  });

  var AK = 'epk_addons';
  function loadAddons() {
    try {
      var a = JSON.parse(sessionStorage.getItem(AK) || '[]');
      checkboxes.forEach(function (cb) { cb.checked = a.indexOf(cb.getAttribute('data-key')) !== -1; });
    } catch (e) { /* ok */ }
  }
  function saveAddons() {
    try {
      sessionStorage.setItem(AK, JSON.stringify(Array.prototype.filter.call(checkboxes, function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-key'); })));
    } catch (e) { /* ok */ }
  }

  var opt1 = $('promo-option-1'), opt3 = $('promo-option-3');
  function syncPromo() {
    if (opt1) opt1.classList.toggle('is-checked', promo1.checked);
    if (opt3) opt3.classList.toggle('is-checked', promo3.checked);
  }
  function total() {
    var t = BASE;
    checkboxes.forEach(function (cb) { if (cb.checked) t += parseInt(cb.getAttribute('data-price'), 10); });
    totalEl.textContent = 'u$s ' + t;
    return t;
  }

  function phoneOk(v) { var d = String(v).replace(/\D/g, ''); return d.length >= 8 && d.length <= 15 && /^[0-9+()\-.\s]+$/.test(v.trim()); }
  function validate() {
    var ok = true;
    inputs.forEach(function (i) {
      var v = i.value.trim();
      if (!v) ok = false;
      if (i.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) ok = false;
      if (i.type === 'tel' && !phoneOk(v)) ok = false;
    });
    submitBtn.disabled = !ok;
    return ok;
  }
  function setStatus(t, err) { statusMsg.textContent = t; statusMsg.className = 'status-msg' + (err ? ' error' : ''); }

  // Inicio de contratación: primera interacción con servicios o datos.
  var started = false;
  function markStart() { if (started) return; started = true; if (window.NWA) window.NWA.beginCheckout(); }

  checkboxes.forEach(function (box) {
    box.addEventListener('change', function (e) {
      if (e.target.id === 'addon-promo1' && e.target.checked) promo3.checked = false;
      if (e.target.id === 'addon-promo3' && e.target.checked) promo1.checked = false;
      syncPromo(); total(); saveAddons(); markStart();
    });
  });
  inputs.forEach(function (i) { i.addEventListener('input', function () { validate(); markStart(); }); });

  // Idempotencia: mismo contenido → mismo requestId (un reintento no duplica la factura).
  var last = { sig: null, id: null };
  function requestIdFor(sig) {
    if (last.sig !== sig) {
      last.sig = sig;
      last.id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2) + '-0000';
    }
    return last.id;
  }

  modalOk.addEventListener('click', function () { window.location.href = ONBOARDING_URL; });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) return;
    var djName = $('dj-name').value.trim();
    var clientEmail = $('dj-email').value.trim();
    var phone = $('dj-phone').value.trim();
    var addons = Array.prototype.filter.call(checkboxes, function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-key'); });
    var consent = !!(window.NWA && window.NWA.hasConsent());
    var body = {
      djName: djName, clientEmail: clientEmail, phone: phone, addons: addons,
      requestId: requestIdFor(JSON.stringify([djName, clientEmail, phone, addons])),
      utm: window.NWA ? window.NWA.getUtm() : {},
      consentAds: consent,
      gaClientId: consent && window.NWA ? window.NWA.clientId : null
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Generando…';
    setStatus('Generando tu factura de PayPal…', false);

    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; }); })
      .then(function (res) {
        if (!res.ok || !res.data.ok) throw new Error((res.data && res.data.error) || 'No se pudo generar la factura.');
        setStatus('Factura enviada a tu email. Todavía no se realizó ningún cobro.', false);
        if (window.NWA) window.NWA.invoiceRequest(res.data.invoiceId, res.data.total);
        var url = res.data.recipientViewUrl;
        if (url && /^https:\/\//.test(url)) { modalInvoice.href = url; modalInvoice.style.display = 'block'; } else { modalInvoice.style.display = 'none'; }
        modal.classList.add('active');
        // Sin datos personales en el navegador: se vacía el formulario y los adicionales.
        form.reset(); try { sessionStorage.removeItem(AK); } catch (x) { /* ok */ }
        syncPromo(); total();
        submitBtn.textContent = 'Generar y Enviar Factura';
        validate();
      })
      .catch(function (err) {
        setStatus('Error: ' + err.message, true);
        submitBtn.textContent = 'Generar y Enviar Factura';
        validate();
      });
  });

  loadAddons(); syncPromo(); total(); validate();
});
