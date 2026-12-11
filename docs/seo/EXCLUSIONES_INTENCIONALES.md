# Exclusiones SEO intencionales — nawemedia.com

Registro de lo que **no** debe indexarse, por qué, y qué estado de Google Search
Console es el esperado para cada caso. Antes de "arreglar" un aviso de GSC sobre
alguna de estas URLs, verificar acá. Un aviso sobre una URL de esta tabla, con el
estado indicado, **no es un error**.

Última revisión: 2026-12-10. Evidencia: auditorías en `docs/seo/`, URL Inspection
API del monitor SEO, informes de GSC del 10/12/2026.

## Exclusiones por `noindex` / redirect

| URL | Mecanismo | Finalidad | Estado esperado en GSC |
|---|---|---|---|
| `/presupuesto/` | `<meta robots>` + `X-Robots-Tag: noindex, nofollow` | Cotizador embebido como iframe en la home (`#presupuesto`). No se indexa como página propia. Decisión: PR #27 (`a5cc7f1`, 15/09/2026), grupo D de la auditoría canonical. | "Excluida por una etiqueta noindex" |
| `/presupuesto/index.html` | Redirect 308 → `/presupuesto/` (`vercel.json`) | Variante duplicada del mismo archivo; nacía del `src` del iframe de la home. | "Página con redirección" (no es un error) |
| `/press-kit-web/` | `<meta robots noindex, nofollow>` | Checkout/revisión de pago de un cliente, enlazado desde la home ("Pedí el tuyo"). Transaccional. | Excluida por noindex |
| `/privacidad/` | `<meta robots noindex>` | Política requerida por Google para la app OAuth de Drive (NAWEMEDIA OPS), commit `67c3a5c`. No está enlazada desde ninguna página. El commit no justifica el `noindex` por escrito: no tocar sin decisión explícita. | Excluida por noindex o no descubierta |
| `/p/*`, `/lombardi/`, `/filmbase-leo/`, `/fiestasoops_29ago/`, `/willnava/`, `/trancho`, `/tirami*` | `<meta robots noindex, nofollow>` | Propuestas comerciales, demos y cobros de clientes. Contenido privado o de demostración. | Excluidas por noindex o no descubiertas |
| `/admin-facturas/*` | `<meta robots noindex, nofollow>` | Panel privado de facturación. Sin `Disallow` en `robots.txt` a propósito, para que Google lea el `noindex` (PR #29). | Excluida por noindex |
| `/electric-side/` | Basic Auth (401) o falla cerrada (503) + `X-Robots-Tag: noindex, nofollow` en 200 | App de gestión de un cliente. Ver `ELECTRIC_SIDE_P0_SECURITY.md`. **No modificar.** | No reconocida / error 5xx o 401 |
| `/bside/` | `X-Robots-Tag: noindex` (`vercel.json`) | Ruta de revisión del EPK de DJ B-SIDE. Su sitio público es `brunosantino.com`. | Excluida por noindex |

## No incluidas en sitemap por decisión (10/12/2026)

- `/virginiasoledispa/` y `/bside/`: EPK de clientes. No se indexan bajo `nawemedia.com`
  sin visto bueno explícito del cliente.
- `/modelo369/`: pendiente de decisión sobre su finalidad.

## Video

- El `<video>` decorativo del hero (`assets/nawemedia-wallpaper.mp4`, fondo de la home,
  sin audio ni controles) figura en GSC como "El vídeo no está en una página de
  visualización". **Exclusión aceptada** (10/12/2026). No modificar el hero para
  indexarlo.

## Regla técnica asociada

Las páginas "bundle" (HTML que se descomprime por JS y ejecuta
`document.documentElement.replaceWith(...)`, p. ej. `/presupuesto/` y
`/demos/savori-pedidos-hub.html`) **pierden** `<meta robots>`, canonical y meta
description en el DOM renderizado. Por eso todo `noindex` de una página bundle debe
estar además como header `X-Robots-Tag` en `sitio/vercel.json`.
`scripts/seo-monitor/coverage-check.mjs` lo exige en cada PR.

## Incidencia cerrada: URLs de presupuesto (10/12/2026)

- `/presupuesto/`: exclusión intencional (tabla de arriba), confirmada por GSC (crawl 06/12/2026).
- `/presupuesto/index.html`: "Duplicada sin canonical" correspondía a un rastreo del 29/07/2026,
  anterior al canonical y `noindex` del 15/09. Se resolvió con el redirect 308.
- `/naweldj/`: canonical agregado en `nawemedia-epks#33` (`d50b748`); se incorpora al sitemap.
