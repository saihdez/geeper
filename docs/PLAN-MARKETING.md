# Plan: de hacer el video a conseguir resultados (2026-12-10)

> Encargo para otro agente. Origen: capturas de «7 usos de Claude para tu negocio» (correos, CEO personal,
> tendencias, reportes, auto-posteo, buscador de clientes, competencia) y de la skill `claude-seo`.
> Reglas del repo: `CLAUDE.md`. Vara de pantalla: `docs/PLAN-RENOVACION.md` §0.

## 0. Qué se toma de cada idea

| Idea | Geeper hoy | Decisión | Fase |
|---|---|---|---|
| 1. Mail marketing | Nada | Textos listos de correo y WhatsApp para copiar. **Geeper no envía ni guarda contactos** | F4 |
| 2. CEO personal | «Lo siguiente» (solo mejoras de un video) y calendario dentro de cada campaña | **«Tu semana»** en Inicio | F2 |
| 3. Investigador de tendencias | `tendencias.ts`, solo en Clips | Ya está planificado: `PLAN-REPOS.md` F3. **No repetir aquí** | — |
| 4. Reportes automáticos | Resultados muestra el total acumulado | **«Tu semana en números»** cada lunes | F3 |
| 5. Auto-posteo | Hecho: varias cuentas y programar (YouTube, TikTok, Instagram, Facebook) | Solo quitar pasos repetidos y copiar para otras redes | F1 |
| 6. Buscador de clientes | Nada | **No se hace** (§1) | — |
| 7. Análisis de competencia | «Mira qué le funciona a otros» da videos y ganchos | Agregar **«Lo que nadie está contando»** | F5 |
| claude-seo | Sugiere título, descripción y etiquetas | **No instalar** (§1). Mejorar la sugerencia con ciudad, enlace y capítulos; sus ideas de SEO web van a «Webs» | F1 y `PLAN-WEBS.md` fase 5 |

Orden: F1 → F2 → F3 → F4 → F5. Las primeras son más chicas y se usan en cada video.

## 1. Descartado, y por qué

- **Buscador de clientes (Mailerfind).** Es de pago (un comparador lo lista desde 97 USD al mes; no se verificó en
  su sitio), junta correos de seguidores de Instagram, que son datos de personas reales, y termina en correo no
  pedido. Rompe US$0 y expone las cuentas conectadas. No hacer tampoco una versión propia con scraping.
- **Enviar correos desde Geeper.** Pide un proveedor, lista de contactos, bajas y cumplimiento de leyes de spam.
- **LinkedIn y X por API.** X cobra por publicar y LinkedIn pide su propia app y permisos. Verificar antes de
  reconsiderarlo; por ahora basta copiar el texto (F1).
- **Instalar [claude-seo](https://github.com/AgriciDaniel/claude-seo) (MIT) dentro de Geeper.** Pide Python con
  Playwright y otras librerías, más hooks (no se leyeron, ni `install.sh`). Geeper sí va a crear sitios
  (`PLAN-WEBS.md`), pero lo que necesitan es salir bien hechos al compilar, no una auditoría con un agente (§ «SEO
  de las webs»).
- **«Reporte de ventas».** Geeper no tiene ventas. El reporte habla solo de videos; nunca estima ni inventa cifras.

## SEO de las webs (se suma a `PLAN-WEBS.md` fase 5)

Esa fase ya trae título, imagen para compartir, favicon, `sitemap.xml` y datos del negocio. Falta comprobar en
`webs/revisar.ts`, en palabras simples y sin servicios externos:

- un solo título principal (`h1`) y una descripción para buscadores, sin textos repetidos entre `404` y portada;
- el nombre del negocio y, si tiene, la ciudad en el título o en la descripción;
- `robots.txt` que no bloquee, y enlace canónico y `sitemap.xml` solo cuando se sabe la dirección publicada;
- datos estructurados de negocio local solo con lo que la persona dio (sin horarios, precios ni opiniones inventados).

Con la web ya publicada, el dueño puede revisarla además con la skill `seo` que ya tiene.

Las otras fases ganan con la web: su dirección pasa a ser el enlace del negocio que usan F1 y F4 (solo si la
persona lo acepta; hoy puede tener ahí su WhatsApp).

## Reglas para quien implemente

- US$0, sin dependencias nuevas, sin push, sin probar con GPU. Verificar con `pnpm typecheck && pnpm lint && pnpm test`
  y capturas a 1440 px y teléfono con la instancia aislada (`CLAUDE.md`, «Probar»).
- Textos con tuteo y sin jerga (`tests/sin-jerga.test.ts`). **Ningún destino nuevo en el menú.**
- La IA corre solo al pulsar, con `SelectorModelo` y el aviso de la tarjeta. Los textos de terceros van
  delimitados y marcados como datos, no como instrucciones.
- Lógica pura en `src/lib/` con pruebas; nada de base ni red en las funciones de cálculo.
- Edita en esta carpeta y rama (`CLAUDE.md`, «Trabajo en vivo»): el dueño ve los cambios al guardar. Sin worktrees.
- Otra sesión edita el repo: mira `git status` antes de empezar, `test -e` antes de crear y commitea solo lo
  tuyo. Un commit por fase (Conventional Commits en español).

## F1 · Publicar con menos pasos y mejor texto

Hoy cada cuenta marcada se llena y se sugiere por separado (`panel-publicar.tsx`).

1. **«Marcar todas»** en la lista de cuentas (solo las conectadas que admiten el formato y no tienen ya ese video).
2. **«Usar este texto en las demás»** en cada cuenta. Respeta los límites de cada red con `revisarTexto`: si no
   cabe, muestra el problema; no recorta en silencio.
3. **Copiar para otras redes:** un botón «Copiar texto» (LinkedIn, X, estado de WhatsApp) junto a la descarga
   del video. Sin API.
4. **Sugerencia con lugar y enlace:** `DatosTexto` (`texto-publicacion.ts`) suma `ciudad?` y `enlace?` del perfil
   (`perfil-disco.ts`). La ciudad puede ir en el título o la descripción si viene al caso. El enlace lo pega el
   código al final, **no el modelo**, y solo en YouTube y Facebook (en TikTok e Instagram no se puede tocar).
   Ignorar el enlace `-` del perfil genérico. Facebook hoy no está en `RedTexto` ni tiene botón de sugerir: no
   se suma; recibe el enlace cuando se usa «Usar este texto en las demás».
5. **Capítulos de YouTube:** solo videos horizontales de más de 2 minutos. Función pura que saca los tiempos de
   `escenasEnLinea` (primero en 0:00, al menos 3, cada uno de 10 s o más; juntar escenas cortas). El nombre de
   cada capítulo sale de un texto que la escena ya tenga (revisar `esquema.ts`); al juntar escenas vale el nombre
   de la primera; si no hay uno corto y claro, no se ponen capítulos. Respetar el límite de bytes de la descripción.

**Aceptación:** pruebas de capítulos (video corto, escenas de 3 s, límite de bytes) y de la sugerencia (sin
ciudad, enlace genérico, TikTok sin enlace). Publicar en 3 cuentas pide escribir el texto una sola vez.

## F2 · «Tu semana» en Inicio

Responde «¿qué hago hoy?» **sin IA**.

- `src/lib/semana.ts`, función pura con una lista ordenada, cada punto con una frase y **un** enlace:
  1. publicaciones fallidas y cuentas en `reconectar`;
  2. entradas del calendario de las campañas sin `hecho`, atrasadas (hasta 14 días) y de hoy;
  3. publicaciones programadas de la semana (informativo);
  4. recomendaciones de proyectos recientes (`siguientes` en `asistente.ts`);
  5. «Repetir lo que funcionó», si hay un video con datos suficientes (misma regla que `LoQueFunciono`).
- Las campañas archivadas no cuentan. Fechas en la hora local de la PC.
- La tarjeta **reemplaza** a `LoSiguiente` en `lista-proyectos.tsx`: muestra «Hoy» con un punto principal y el
  resto plegado en «Esta semana». No se suman dos tarjetas.
- Marcar `hecho` desde aquí cambia **solo esa entrada** en el servidor (leer, cambiar, guardar). No mandar la
  campaña entera desde Inicio: la ruta actual no controla versiones y pisaría cambios de otra pestaña.
- Sin nada pendiente, la tarjeta no aparece.

**Aceptación:** pruebas del orden, atrasadas, cambio de semana y vacío; Inicio sigue dentro de la vara de §0.

## F3 · «Tu semana en números»

- La base guarda solo la última cifra de cada video, así que para comparar semanas hay que guardar una **foto
  semanal**: `<GEEPER_DATA>/reportes/<lunes AAAA-MM-DD>.json`, con `escribirAtomico`. Sin tocar el esquema.
- La guarda el worker junto a `estadisticasSiToca` (fuera de la cola y sin GPU) la primera vez que corre en la
  semana; si la PC estaba apagada el lunes, ese mismo reporte dice desde qué día mide.
- `src/lib/reporte.ts` (puro): videos publicados en la semana, vistas ganadas frente a la foto anterior, el que
  más creció y qué conviene repetir. Una cifra `null` es «sin dato», **no** cero; un video sin foto anterior no
  se compara.
- En Resultados, un bloque arriba con «Copiar resumen». Sin foto anterior: «El próximo lunes podrás comparar».
- No se envía a ningún lado y no usa IA.

**Aceptación:** pruebas con fotos falsas (primera semana, hueco de varias semanas, cifras `null`, video borrado).

## F4 · «Avisa a tus clientes»

En el paso de publicar del proyecto, plegado: genera **3 mensajes** (anuncio, recordatorio, último aviso), cada
uno en versión correo (asunto y cuerpo) y WhatsApp.

- `src/lib/mensajes-clientes.ts`: pedido y esquema Zod con la IA local, siguiendo `texto-publicacion.ts`: lo que
  dice el video, el nombre y el enlace del negocio, y la ficha del producto si la hay.
- Reglas del pedido: no inventar precios, fechas, descuentos ni escasez; sin la fecha de la oferta, el último
  aviso no dice que «se acaba». Limpiar con `terminosProhibidos`.
- Botones: «Copiar» y «Abrir en mi correo» (`mailto:` sin destinatario). Nota fija: «Envíalo solo a quien aceptó
  recibir tus mensajes».
- Sin campo de contactos y sin guardar direcciones.

**Aceptación:** pruebas con IA falsa (pedido sin datos inventados, respuesta mal formada, perfil genérico).

## F5 · «Lo que nadie está contando»

En la sección de competencia de una campaña (`components/anuncios/espia.tsx`), cuando la búsqueda terminó.

- Entrada: de cada video espiado, `dicho` (solo los primeros segundos) y `textoPublicacion` (el comienzo), más el
  brief propio. No hay transcripción completa: la pantalla dice «según cómo empiezan sus videos». Salida: hasta 5 temas que ellos repiten y
  hasta 3 huecos, cada uno con **en qué videos se apoya** (enlaces). Un hueco se presenta como «no apareció en lo
  que miré», no como un hecho del mercado.
- Función en `lib/anuncios/espia.ts` y guardado junto al resultado del espía (`espia-trabajo.ts`), como un paso
  más que solo corre al pulsar y respeta la cola.
- Cada hueco tiene «Usar como idea»: crea una idea con ese **tema** (`conceptos.tsx`); un hueco no es una plantilla
  de gancho y no pasa por esa vía.
- Con menos de 5 videos con texto no se ofrece. Nunca se copian frases de la competencia.

**Aceptación:** pruebas con IA falsa (enlaces que no están en la entrada se descartan, pocos videos, respuesta
vacía); los resultados guardados antes de este cambio siguen cargando.

## Al terminar

Anotar en `docs/DECISIONES.md` la decisión de no enviar correos ni buscar clientes, y la foto semanal.
Dejar al dueño lo que solo él puede probar: F1 publicando en privado con sus cuentas; F4 y F5 con la tarjeta.
