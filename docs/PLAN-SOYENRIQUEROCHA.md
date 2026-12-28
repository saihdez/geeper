# Plan: qué tomar de los repos de soyenriquerocha

Analizado el 2026-12-28. Son 50 repos públicos de Enrique Rocha (tododeia). Se leyó su código sin ejecutar ni
instalar nada, y cada pieza se buscó en Geeper y en los demás productos para no repetir lo que ya hay.
**Estado:** paso 1 hecho el 2026-12-28 (`docs/DECISIONES.md` §145). Lo demás, propuesto.

## Reglas para todos los pasos

- Se toman ideas y piezas sueltas; **no se instala ningún plugin**. Traen hooks propios, y varios piden Remotion,
  Zernio, Higgsfield o la API de Claude.
- Casi todo es MIT, con un aviso que pide crédito visible. Se escribe con código propio y se acredita en
  `docs/HEREDADO.md` y `docs/fuentes.json`. Si se copia código, se conserva su `LICENSE`.
- Sus textos y sus umbrales («5,2 sílabas por segundo», «gancho de 3,5 s») son puntos de partida de su autor, no datos medidos.
- US$0, sin tarjeta y sin publicar ni escribir a nadie por la persona. Cambios de esquema: sólo sumar.
- Un repo por vez: releer la pieza → comprobar que siga faltando → hacerla con sus pruebas → mirar la pantalla →
  commit → marcarlo aquí.

Esfuerzo: **S** = un cambio chico; **M** = una función con pantalla o esquema.

## Los pasos, en orden

| # | Repo | Qué se toma | Dónde entra | Esf. |
|---|---|---|---|---|
| 1 ✅ | `cyber-neo` | Claves que hoy no se detectan: direcciones de base con contraseña, Discord, `whsec_`, contraseñas literales; se suman Supabase nuevo, Resend, OpenRouter, NVIDIA y Groq, que él tampoco trae. Aviso de `package.json` sin lockfile | `revisar-seguridad` | S |
| 2 | `claude-db` + `replica-architect` | Relaciones sin índice, migraciones que bloquean tablas, tablas sin RLS y webhooks sin firma. Además, regla propia para SQL crudo armado con texto | `revisar-seguridad` o un comando hermano, para los cinco productos | S/M |
| 3 | `game-architect` + `game-creator` | Aviso de destellos peligrosos (regla WCAG 2.3.1) en videos y juegos; prueba que juega al azar 20 s y nota si se congela; botones «El salto flota», «Resbala» | `src/lib/qc.ts`, `src/servicios/juegos.ts`, `src/lib/juegos-texto.ts` | S cada una |
| 4 | `youtube-architect` (clips) | Que el clip se entienda solo: no empieza a mitad de idea y cierra bien | `src/lib/momentos.ts` | S |
| 5 | `instagram-architect` | Medir gancho y duración del guion antes de gastar en la voz; más frases gastadas que evitar | `src/servicios/ganchos.ts`, `guion.ts`, `src/lib/tiempo-hablar.ts`, `texto-natural.ts` | S |
| 6 | `whatsapp-closer-agentkit` + `auto-crm` | Respuestas para «está caro», «lo voy a pensar», «¿descuento?», «¿garantía?»; «volver a escribirle el día X» con lista de vencidos | `src/lib/marketing/respuestas-whatsapp.ts`, `src/lib/clientes.ts` | S |
| 7 | `claude-ads` | Pregunta semanal: cuántos contactos llegaron, cuántos servían y cuántos compraron. Costo por cliente real; lo que no se responde queda vacío, nunca en 0 | `src/lib/marketing/`, `src/lib/anuncios/` | S/M |
| 8 | `open-carrusel` + `creative-architect` | **Carruseles de fotos**, que Geeper no hace: plantillas con la marca, IA local, salida en imágenes. De `creative-architect`, los bloques para convertir un pedido simple en uno bueno | Sección nueva junto a las imágenes; `src/servicios/estudio-imagenes.ts` | M |
| 9 | `youtube-architect` (comentarios) | Comentarios propios ordenados en pregunta, idea, corrección, ruido y sensible, con borrador que la persona envía | Junto a «Resultados»; `src/servicios/conversacion.ts` | M |
| 10 | `tiktok-architect` | Subir el archivo de TikTok Studio y ver tiempo visto, guardados y «rehaz estos 3»; revisión de música y rubros en cuentas de empresa | `src/lib/estadisticas/`, `src/servicios/redes/revision-texto.ts` | M |
| 11 | `claude-seo-ai` | Ver si el sitio bloquea a los buscadores de IA aunque robots.txt los deje pasar; ver si cada pregunta tiene su respuesta justo debajo | `src/servicios/diagnostico.ts`, `src/lib/diagnostico/buscadores.ts` | S |
| 12 | `founder-architect` | Margen de error en el panel de compradores y grupo de control al triple del precio, para notar si dice que sí a todo | `src/lib/anuncios/prelanzamiento/veredicto.ts` | S/M |
| 13 | `traxo-agente` | Teléfono del cliente y mensajes «Eres la siguiente entrega» y «No pudimos entregar», que envía la persona | Rumbo | S/M |
| 14 | `cuarentena` + `token-architect` | Aislar una skill antes de revisarla; recortar salidas largas de comandos y ver qué lecturas se repiten | `revisar-skills`, `recordar` | S/M |

### Detalles que no hay que perder

- **Pasos 4, 5, 9 y 10:** los pueden cruzar las sesiones de `video-editor-architect`, `matriz-viralidad` y Zernio. Se
  mira qué dejaron hecho antes de empezar.
- **Paso 2:** contar relaciones sin índice da un tope: no ve los índices creados en SQL y no todas lo necesitan. Se
  informa; no se crean índices en lote.
- **Paso 3:** saber si se gana, pierde y reinicia pide un acuerdo con el juego que OpenGame puede no respetar. Queda fuera.
- **Paso 8:** publicar fotos en las redes sería otro paso. Este termina en descargar las imágenes.
- **Paso 10:** hace falta un archivo real exportado por el dueño para conocer sus columnas.
- **Paso 11:** es un indicio. Muchos sitios reconocen a los robots por su dirección y no por el nombre.

## Para más adelante

- **Curva de retención de YouTube** (`youtube-architect`): «aquí se van, y decías esto». Primero hay que comprobar que
  YouTube Studio exporte la curva punto por punto.
- **Aprender las palabras que la persona siempre cambia** (`linkedin-architect`), sobre lo de `docs/DECISIONES.md` §141.
- **Listas de comprobación de pagos** (`agente-pagokit`, `the-architect`): firma sobre el cuerpo crudo, monto que
  nunca viene del navegador, céntimos. Para la skill `revision-seguridad`.
- **Variables que el código lee y nadie documentó** (`all-deploy`, `env_extract.py`).

## En otras sesiones

`matriz-viralidad`, `aprende-skill` (ya en §141) y `video-editor-architect`.

## Descartados

| Motivo | Repos |
|---|---|
| Ya está cubierto en Geeper o en esta PC | `humanizalo`, `claude-banana`, `claude-webkit`, `skill-vault`, `abogado-del-diablo`, `claude-anatomy`, `kaizen`, `day-trader-architect`, `whatsapp-agentkit` |
| Pide servicios de pago | `higgsfield-studio`, `avater-appkit`, `jarvis-architect` |
| Usa Remotion, y el motor de Geeper es HyperFrames | `motion-architect`, `editor-pro-max` (además incluye una pieza AGPL), `tododeia-animaciones` |
| Sin uso para Dimerso | `maia-skill`, `vzla-hub`, `enpoint-agentkit`, `youtube-skill-architect`, `construyeconia`, `claude-nexo`, `modo-tdah` |
| Vacío, viejo o arriesgado | `tiktok-live-animations` (vacío), `claude-skill` (datos de junio), `claude-cmd` (instala con `curl \| bash` y permite trabajar sin permisos) |

## Lo que no se comprobó

No se ejecutó nada, así que la calidad de sus scripts sale de leerlos. De los repos más grandes se leyó una parte.
«Falta en Geeper» sale de buscar en el código: por eso cada paso empieza comprobándolo otra vez.
