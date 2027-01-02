# Videos con denominación "Electronic Press Kit" (M3‑F1)

Carpeta: `nawemedia-reel-v2/deliverables/V2_ElectronicPressKit/` · Versiones anteriores intactas en `deliverables/V2/` (copia de resguardo con MD5 en `/home/user/v2-archive-pre-m3/V2/MD5.txt`).

## Cambio realizado (solo el cierre/CTA; nada más se rediseñó)
| Elemento | Antes | Ahora |
|---|---|---|
| Titular | — (isotipo + wordmark) | **ELECTRONIC / PRESS KIT** (League Gothic, 2 líneas; "PRESS KIT" con el degradé de marca) |
| Subtítulo | "EPK Digital para artistas" | "Tu dossier artístico digital profesional." |
| Claim | — | "Tu música. Tu identidad. Tu booking. / Todo en un solo link." |
| Botón | "Solicitá tu EPK" | "SOLICITÁ TU ELECTRONIC PRESS KIT" (League Gothic 68 px, una línea) |
| URL | www.nawemedia.com | igual |

Escenas anteriores al cierre: **bit a bit idénticas** a la V2 aprobada (los cuadros JPEG de 0–729 / 0–324 / 0–69 no cambiaron; PSNR de los MP4 vs la versión previa ≈41–43 dB = solo ruido de recompresión). Se re‑renderizaron únicamente los cuadros 730–899 (30 s), 325–449 (15 s) y 70–179 (6 s) con `--concurrency=1`; se validó el contenido de los 168/120/100 cuadros cambiados (tamaño y luminancia). Dentro de las escenas no aparece la sigla "EPK" (los textos usan "PRESS KIT").

## Especificaciones
| Archivo | Duración | Formato | Video | Audio |
|---|---|---|---|---|
| `NAWEMEDIA_ELECTRONIC_PRESS_KIT_V2_30S_SOCIAL.mp4` (53,3 MB) | 30,0 s | 1080×1920 · 30 fps | H.264 High · yuv420p · BT.709 tv · ≈13,9 Mbps | AAC 48 kHz · −14,2 LUFS · pico −3,9 dBFS |
| `…_15S_SOCIAL.mp4` (26,5 MB) | 15,0 s | ídem | ≈13,8 Mbps | −14,1 LUFS · −3,6 dBFS |
| `…_06S_TEASER.mp4` (10,4 MB) | 6,0 s | ídem | ≈13,6 Mbps | −14,5 LUFS · −3,9 dBFS |
| `web/showreel-30s.mp4` (3,8 MB) + `web/showreel-30s-poster.jpg` | 30,0 s | 720×1280 · 30 fps | H.264 Main · CRF 26 · ≈0,9 Mbps · faststart | AAC 96 kbps |

Duración de la escena de cierre: 30 s ≈ 5 s, 15 s ≈ 3,5 s, 6 s ≈ 3 s. El botón queda visible ≈3,5 s en el 30 s, ≈2,2 s en el 15 s y ≈1,7 s en el teaser. `STORYBOARD_*.png` incluidos.

## Limitaciones
- El audio es el sintetizado en M002 y **no fue auditado de oído** por el agente.
- En el 30 s y el 15 s el claim del cierre repite el titular "TODO EN UN SOLO LINK." de la escena anterior (el claim es el solicitado; si resulta redundante, se puede acortar).
- No se generó master 2160×3840 (no solicitado en esta misión).
