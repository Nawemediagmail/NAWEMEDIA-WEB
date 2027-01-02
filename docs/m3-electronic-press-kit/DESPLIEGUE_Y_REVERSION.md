# Despliegue y reversión — requiere autorización explícita de dirección

Nada de esto está desplegado. La rama `claude/clever-carson-ob1zjq` no se mergea ni se despliega sin autorización.

## 1. Antes de mergear (variables de entorno en Vercel → proyecto de nawemedia.com)
| Variable | Para qué | Si falta |
|---|---|---|
| `ADMIN_API_TOKEN` (valor largo y aleatorio, **nuevo**) | Acceso a `/api/create-invoice` y `/api/invoice-log` (header `X-Admin-Token`; el admin lo pide al abrir y lo guarda solo en `sessionStorage`) | El admin responde 503 (falla cerrado). El checkout público no se afecta. |
| `PAYPAL_WEBHOOK_ID` | Verificar firma del webhook de PayPal | `/api/paypal-webhook` responde 503; no hay "pago confirmado". |
| `GA4_MEASUREMENT_ID`, `GA4_API_SECRET` | `purchase` server‑side a GA4 | No se envía; sin error. |
| `META_PIXEL_ID`, `META_CAPI_TOKEN` | `Purchase` server‑side a Meta | No se envía; sin error. |
| (existentes) `PAYPAL_CLIENT_ID/SECRET`, `PAYPAL_ENV`, `CF_ACCOUNT_ID`, `CF_KV_NAMESPACE_ID`, `CF_KV_API_TOKEN` | Sin cambios | — |

Además: registrar en PayPal (Developer → Webhooks) la URL `https://www.nawemedia.com/api/paypal-webhook` con el evento `INVOICING.INVOICE.PAID`, y editar `META_PIXEL_ID` en `sitio/assets/nw-analytics.js` cuando exista el ID.

## 2. Orden recomendado
1. **Hecho (2026‑12‑15)**: el PR de seguridad independiente (#66) está en `main` y en producción. Verificado: los endpoints admin fallan cerrados (503) mientras `ADMIN_API_TOKEN` no esté cargado. El token está cargado y el 401 quedó verificado en producción (2026‑12‑16). La autenticación válida con el token real también quedó verificada (400 de validación en `create-invoice`, 200 en `invoice-log`).
2. Deploy Preview de la rama (Vercel lo genera por PR): verificar landing, checkout contra **sandbox** (`PAYPAL_ENV=sandbox` solo en Preview) y webhook sandbox.
3. Merge a `main` → producción.
4. Post‑deploy (solo lectura): `POST /api/invoice-log` sin token ⇒ 401; landing 200; aviso de cookies; consola sin errores.

## 3. Compatibilidad
- Las rutas, el endpoint público `/api/press-kit-payment` y el onboarding no cambian de URL. El formulario público seguirá funcionando con navegadores que tengan el JS viejo en caché (el servidor ahora exige `phone`: un navegador con el JS anterior recibirá "Ingresá un teléfono / WhatsApp válido"; se resuelve recargando).
- El admin instalado como PWA se actualiza al subir `CACHE_NAME` a v2.

## 4. Reversión
- Revertir el merge (`git revert <merge>`) o "Instant Rollback" desde Vercel al deployment anterior (`ecc80e6`). Los registros ya creados en KV son compatibles hacia atrás (solo agregan campos).
- Si solo falla el webhook: no afecta al checkout; se puede quitar en PayPal.
