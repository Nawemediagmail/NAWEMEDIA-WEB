# Estado de medición publicitaria — Electronic Press Kit

Fecha: 2026‑12‑15 · Rama `claude/clever-carson-ob1zjq` (no desplegada).
**[H]** verificado · **[I]** inferencia · **[P]** propuesta.

## 1. Auditoría de lo existente (producción)
| Elemento | Estado | |
|---|---|---|
| Google Analytics 4 `G-7KXMLDBHQF` | Existe en home, landing, press‑kit‑web (cargaba **sin consentimiento**) | [H] |
| Meta Pixel propio de NAWEMEDIA | **No existe** (los `fbq` del repo son de sitios de clientes) | [H] |
| Meta Conversions API | **No existe** | [H] |
| Eventos propios en la landing | Ninguno (la landing no cargaba `script.js`) | [H] |
| Webhook de PayPal | **No existía** → "pago confirmado" no medible | [H] |
| UTM | No se capturaban | [H] |

## 2. Lo implementado en la rama
- `assets/nw-analytics.js` (único punto de medición; sin dependencias): Google Consent Mode v2 con **todo denegado por defecto**, aviso Aceptar/Rechazar, "Preferencias de cookies" para cambiar la decisión, captura y sanitización de UTM (`utm_source/medium/campaign/content/term`, en `sessionStorage`), carga de Meta Pixel **solo si hay consentimiento y hay ID configurado**.
- Eventos (deduplicados; `once` por carga de página salvo `whatsapp_click`):

| Requisito | Evento GA4 | Evento Meta (si hay Pixel+consentimiento) | Dónde se dispara |
|---|---|---|---|
| Visita a la página comercial | `page_view` (automático) + `epk_landing_view` | `ViewContent` | carga de `/electronic-press-kit/` |
| Reproducción del showreel | `showreel_play` (1ª vez) | `ShowreelPlay` (custom) | `play` del `<video data-showreel>` |
| Apertura de trabajos del portfolio | `portfolio_open` (`item_name`, 1 vez por ítem) | `PortfolioOpen` (custom) | clic en `[data-portfolio]` |
| Clic en WhatsApp | `whatsapp_click` (`location`) | `Contact` | clic en cualquier `wa.me` |
| Inicio de contratación | `begin_checkout` (1 vez) | `InitiateCheckout` | primera interacción con servicios o datos del formulario |
| Solicitud de factura | `invoice_request` (`transaction_id` = invoiceId, `value`) | `Lead` con `eventID = inv_<invoiceId>` | respuesta OK de `/api/press-kit-payment` |
| **Pago confirmado** | `purchase` | `Purchase` con `event_id = paid_<invoiceId>` | **solo servidor**, desde `/api/paypal-webhook` tras verificar la firma de PayPal |

- **`purchase` jamás se dispara desde el navegador** (verificado por test E2E). Una solicitud de factura NO cuenta como compra.
- **Deduplicación**: eventos de navegador con `dedupeKey`/`once`; `Lead` e `invoice_request` con ID único por factura; `Purchase` con `event_id` estable `paid_<invoiceId>` (y el webhook ignora un segundo aviso del mismo pago: `duplicate:true`).
- **UTM** se adjuntan a cada evento y se guardan en el registro interno del pedido junto con el consentimiento.
- **Privacidad**: el teléfono nunca va a analítica; a Meta CAPI solo se envía el email con hash SHA‑256 y solo si `consentAds=true`.

## 3. Qué falta para medir de verdad (bloqueantes — nada de esto se contrató ni activó)
| Pendiente | Responsable | Nota |
|---|---|---|
| **ID de Meta Pixel** → `META_PIXEL_ID` en `assets/nw-analytics.js` | Titular de la cuenta de Meta | Sin ID, Pixel permanece inactivo. Se usa el Business Manager ya existente. |
| **Token de Conversions API** → env `META_PIXEL_ID` + `META_CAPI_TOKEN` en Vercel | Titular | Sin token no se envía `Purchase` a Meta. Sin costo adicional. |
| **API secret de GA4 Measurement Protocol** → env `GA4_MEASUREMENT_ID`, `GA4_API_SECRET` | Titular | Sin esto `purchase` no llega a GA4. |
| **Registrar el webhook de PayPal** (evento `INVOICING.INVOICE.PAID`, URL `https://www.nawemedia.com/api/paypal-webhook`) y cargar `PAYPAL_WEBHOOK_ID` | Titular | Sin esto no existe "pago confirmado". |
| Definir los eventos como conversiones en GA4 / Meta Events Manager | Titular / GPT (estrategia) | `invoice_request` = conversión primaria de optimización; `purchase` = secundaria (volumen bajo). |
| Revisión legal del aviso y la política de privacidad | Titular | Ver `DECISIONES_PENDIENTES.md`. |

## 4. Recomendación de uso para campañas (no se activó ninguna)
- Optimizar el aviso inicial hacia **`invoice_request`** (Lead). `purchase` llega con demora y poco volumen.
- Los anuncios deben apuntar a `https://www.nawemedia.com/electronic-press-kit/?utm_source=meta&utm_medium=paid&utm_campaign=<campaña>&utm_content=<creativo>`.
- No dirigir tráfico pago a la home (≈8 MB).
- Antes de gastar: verificar en Meta Events Manager (Probar eventos) que llegan `ViewContent`, `Contact`, `InitiateCheckout`, `Lead` y, tras una factura de prueba en sandbox, `Purchase`.
