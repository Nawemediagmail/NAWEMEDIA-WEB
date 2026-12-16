# Checklist GO / NO‑GO — lanzamiento de publicidad paga del Electronic Press Kit

**Veredicto actual: NO‑GO para activar campañas.** El código de la rama está listo y probado en local, pero hay bloqueantes que dependen de decisiones, credenciales y autorizaciones de la dirección. No se activó ninguna campaña ni se hizo gasto publicitario.

Leyenda: ✅ verificado · 🟡 listo en rama, pendiente de despliegue/credenciales · ❌ bloqueante · ⚪ no verificable en esta sesión

## A. Seguridad y facturación
| # | Ítem | Estado |
|---|---|---|
| A1 | APIs administrativas de facturación protegidas | ✅ **Verificado en producción (commit `da58c23`, 2026‑12‑16):** `/api/invoice-log` y `/api/create-invoice` responden 401 sin token, con token inválido y con `Authorization: Bearer`; con el token real (prueba ejecutada por dirección con `verificar-admin.sh`, sin compartir el token) `create-invoice` → 400 de validación (sin emitir factura) e `invoice-log` → 200. Falta solo la revisión de facturas desde 2026‑09‑16 (A7) · Re‑verificado el 2026‑12‑16 sobre el despliegue vigente (`dpl_6mwu2Lq9…`, commit `da58c23`): 401 sin token y con token inválido, 405 en GET, checkout público y rutas existentes sin regresiones |
| A2 | Teléfono llega al registro interno (no a PayPal ni analítica) | ✅ (tests) · 🟡 despliegue |
| A3 | Solicitud de factura ≠ pago (UI, estados e historial lo distinguen) | ✅ |
| A4 | Pago confirmado solo por webhook firmado de PayPal | 🟡 código listo · ❌ registrar webhook + `PAYPAL_WEBHOOK_ID` |
| A5 | Prueba E2E en **sandbox de PayPal** (crear, enviar, pagar, webhook) | ❌ no realizada (sin credenciales sandbox) |
| A6 | Recepción de correos de PayPal | ⚪ |
| A7 | Revisión de facturas emitidas en PayPal y del período de exposición (informe privado) | 🟡 procedimiento de solo lectura preparado (script + checklist privados) · ❌ pendiente de ejecución por dirección |
| A8 | Idempotencia, errores genéricos, XSS del admin | ✅ |
| A9 | Rate limit adecuado para tráfico pago | ❌ (en memoria; ver D17) |
| A10 | Repositorio de código privado | ❌ autorizado con condiciones (plan de GitHub, integración con Vercel, Actions, dependencias externas, sin costos nuevos); verificación previa pendiente |
| A11 | Variable de entorno obsoleta del admin de facturas eliminada | ❌ autorizada tras confirmar que no hay dependencias ni configuración compartida; pendiente de verificación en Vercel (sin permiso de lectura desde la sesión de ingeniería) |

## B. Legal y datos
| # | Ítem | Estado |
|---|---|---|
| B1 | Términos y Condiciones reales enlazados desde el checkout | ❌ hoy apunta a `/#faq` sin T&C |
| B2 | Política de privacidad actualizada (checkout, teléfono, cookies/analítica) | 🟡 borrador en rama · requiere revisión legal |
| B3 | Consentimiento (opt‑in, Consent Mode v2) | ✅ implementado · decisión de política pendiente |
| B4 | Sin datos personales en el navegador | ✅ |
| B5 | Retención de datos definida | 🟡 **Base aprobada por dirección (2026‑12‑16):** datos personales operativos 12 meses; datos operativos no personales (con `invoiceId`: potencialmente seudonimizados) 24 meses; minimización; no persistir enlaces de factura; rotación periódica del token administrativo; documentación contable conservada aparte. ✅ Implementada y **desplegada en producción para registros nuevos** (PR #68, `3ff11a1`). ✅ En este PR: checkout (`press-kit-payment`) usa el helper de retención y el webhook de PayPal actualiza preservando el vencimiento original (`expiration`; nunca reinicia ni elimina el TTL), con pruebas específicas. ❌ Pendiente: verificación de TTL reales en Cloudflare con registros sintéticos aislados (script preparado, requiere credenciales del usuario), purga de históricos (no autorizada; evidencia preservada) y validación legal/contable |
| B6 | Autorización escrita de uso publicitario de Tamara Lastra y DJ B‑SIDE (y del resto del portfolio) | ❌ sin evidencia |

## C. Landing y videos
| # | Ítem | Estado |
|---|---|---|
| C1 | Denominación "Electronic Press Kit" en landing, `/press-kit-web/`, metadatos, JSON‑LD, FAQ, modal, factura PayPal | ✅ |
| C2 | Home: descripciones/FAQ con "Electronic Press Kit" (cambio mínimo) | ✅ |
| C3 | 3 videos (30/15/6 s) con CTA "Electronic Press Kit" + versión web 30 s | ✅ (audio no auditado de oído ⚪) |
| C4 | Landing desktop/mobile sin errores JS, sin desborde, sin enlaces ni imágenes rotas | ✅ (local) |
| C5 | CTA principal visible sin scroll; WhatsApp | ✅ |
| C6 | Precios, plazos y condiciones sin cambios | ✅ |
| C7 | Sin testimonios, métricas ni garantías inventadas (FAQ aclara que no se garantizan contrataciones) | ✅ |
| C8 | Alcance real del paquete vs. funciones mostradas en casos | ❌ decisión (D10) |
| C9 | Prueba en navegadores reales (Safari/iOS, Android) | ⚪ |
| C10 | Portal de onboarding sin "EPK STUDIO" | ❌ otro repo |

## D. Medición
| # | Ítem | Estado |
|---|---|---|
| D1 | Eventos del embudo sin duplicar, con UTM | ✅ (E2E) |
| D2 | `purchase` solo server‑side | ✅ |
| D3 | ID de Meta Pixel configurado | ❌ no existe |
| D4 | Token CAPI y API secret GA4 | ❌ no existen |
| D5 | Verificación en Meta Events Manager / GA4 DebugView | ❌ tras desplegar |
| D6 | Conversiones definidas en las plataformas | ❌ |

## E. Orden sugerido para pasar a GO
1. ~~Desplegar fix de seguridad (A1)~~ hecho (PR #66). `ADMIN_API_TOKEN` cargado; 401 y autenticación válida verificados en producción. Pendiente: revisar facturas (A7).
2. Redactar T&C (B1) y confirmar privacidad/consentimiento (B2–B3).
3. Deploy Preview + prueba sandbox completa (A4–A6).
4. Cargar IDs/tokens de Meta y GA4 y verificar eventos (D3–D6).
5. Obtener autorizaciones de uso publicitario (B6) y decidir alcance de funciones (C8).
6. Merge a `main`, verificación post‑deploy en solo lectura y recién ahí configurar campañas (fuera del alcance de esta misión).
