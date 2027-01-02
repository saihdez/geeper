# Geeper — Anuncios

<!-- 2026-11-19 · basado en AgriciDaniel/claude-ads (MIT) -->

Sección `/anuncios`: lleva una campaña del brief al video listo para el administrador de anuncios,
con cada chequeo respaldado por evidencia. **Geeper no toca las cuentas de anuncios**: prepara,
genera y revisa; la persona crea el anuncio en Google Ads, Meta, TikTok o LinkedIn.

## 1. Qué se tomó de claude-ads y qué no

[claude-ads](https://github.com/AgriciDaniel/claude-ads) (MIT, © 2026 Daniel Agrici) es una skill de
Claude Code para auditar cuentas de anuncios de 12 plataformas. Casi todo es método, no código
reusable. Se revisaron `ads/SKILL.md`, `ads/references/*` (specs, copy, compliance, benchmarks,
voice-to-style), `skills/ads-{create,creative,dna,generate,test,math}` y los agentes
`creative-strategist`, `copy-writer`, `format-adapter` y `audit-creative`.

| De claude-ads | En Geeper |
|---|---|
| Contrato de resultados `pass` / `fail` / `unknown` / `not_applicable` con evidencia; «unknown es una respuesta válida y nunca se adivina» | `src/lib/anuncios/revision.ts`: todos los chequeos |
| No congelar límites volátiles (duración, peso, caracteres); enlazar la fuente oficial y verificar con fecha | `catalogo.ts` guarda sólo el formato nativo y las URL oficiales; «Especificaciones vigentes verificadas» es manual, con evidencia y fecha |
| Puerta de especificaciones por ubicación (`platform-specs.md`, `*-creative-specs.md`) | Matriz concepto × ubicación en la pestaña Revisión |
| Conceptos «materialmente distintos»; redimensionar no es un concepto nuevo (`ads-create`, `ads-creative`) | Chequeo «Concepto distinto de los demás» (mismo gancho o mismo video = falla) |
| Marcos de copy como preguntas, sin puntaje ni ganador por defecto (`copy-frameworks.md`) | Guía del marco en el editor de conceptos (AIDA, PAS, BAB, 4P, FAB, Persona-Historia-Solución) |
| No inventar testimonios, cifras, urgencia ni garantías | Afirmaciones con prueba y aprobación en el brief; heurística que pide prueba para cifras, superlativos, garantías y urgencia |
| Categorías de alto riesgo y contenido generado con IA (`compliance.md`) | Categoría sensible en el brief; chequeo manual de etiqueta de IA cuando hay assets de MPT, TTS o Wan |
| Diseño de experimentos (`ads-test`): una variable, métrica primaria, guardarraíles, muestra decidida antes, no cortar al mirar | Pestaña Prueba con calculadora de tamaño (`muestra.ts`) |
| Copy deck y reporte (`ads-report`) | Exportar Markdown y checklist CSV |

| Lectura de la prueba (`ads-test`): verificar datos completos antes de estimar; no declarar ganador temprano | `lectura.ts`: prueba z de dos proporciones, intervalo, Bonferroni; «sigue corriendo» hasta la muestra decidida; guardarraíles antes de escalar |
| Agentes `creative-strategist` y `copy-writer`: proponen, el conductor valida | `scripts/anuncio.ts` + skill `geeper`: Claude propone conceptos y afirmaciones; diferencias antes de aplicar |
| Perfil de marca (`ads-dna`, `voice-to-style`): observado separado de inferido, la persona confirma | `marca.ts` + «Leer la marca desde su web» en el Brief; crea una plantilla con los colores confirmados |
| Variantes con un solo cambio | «Variante de gancho»: el mismo video con otra primera escena (voz en CPU, sin GPU) |

**No se tomó:** las auditorías de cuentas (Google, Meta, Amazon, Apple…) con exportaciones de la
cuenta, el núcleo Python de puntuación, la generación de imágenes con APIs pagas, el Cockpit, las
mutaciones de cuentas y los benchmarks. Geeper es un estudio de video local a US$0 sin acceso a las
cuentas de anuncios; eso sería otro producto. La tabla de voz de marca → estilo visual
(`voice-to-style.md`) queda como idea para las plantillas.

## 2. Flujo

1. **Brief:** marca, producto, objetivo, oferta, destino, botón de CTA de la red, audiencia,
   categoría sensible, ubicaciones, plantilla y afirmaciones (texto + prueba + aprobada).
2. **Conceptos:** gancho, insight, promesa, pruebas citadas, narrativa, objeciones, CTA que se dice,
   hipótesis, marco y **guion**. «Generar video» crea un proyecto de Geeper en el formato de la
   ubicación principal y manda el guion **tal cual** a MPT (`video_script`): MPT no escribe otro. Un
   concepto con video no se vuelve a generar sin desvincularlo antes.
3. **Revisión:** se recalcula en cada guardado y cada 5 s mientras un video se genera.
4. **Prueba:** control, tratamientos, variable, unidad de aleatorización, métrica, guardarraíles,
   tamaño de muestra y regla de parada.
5. **Exportar:** copy deck `.md` y checklist `.csv` (concepto, ámbito, chequeo, estado, evidencia,
   acción, fuente, fecha).

## 3. Chequeos

| Ámbito | Chequeo | Cómo se decide |
|---|---|---|
| Copy | Concepto distinto | Falla si comparte gancho (normalizado) o video con otro concepto |
| Copy | Llamado a la acción | Falla sin CTA; pasa si el guion lo dice; si no, «sin saber» (la tarjeta final puede bastar) |
| Copy | Afirmaciones con prueba | Heurística sobre gancho, promesa, guion, CTA y textos en pantalla; «sin saber» si alguna no coincide con una afirmación aprobada; «no aplica» si no hay |
| Copy | Pruebas citadas aprobadas | Falla si el concepto cita afirmaciones sin aprobar o borradas |
| Copy | Nada de lo que nunca se dice | Sólo si el perfil del negocio tiene «Lo que nunca dirías» (y su empresa, si es un producto). Falla si el texto o los textos en pantalla usan una de esas frases. Frena la publicación |
| Copy | Precios revisados | Sólo si el perfil pide «Revisar los precios antes de publicar» y el texto dice un precio. Manual, una vez por campaña (clave `precios`), con los lugares donde compararlo; vuelve a «sin saber» pasado el plazo del perfil. Sin «pasa», no se publica |
| Video | Video del concepto | Falla sin proyecto vinculado |
| Video | Render con QC aprobado | Último render de la versión actual |
| Video | Se entiende sin sonido | Regla `subtitulos` del QC |
| Video | Uso comercial y licencias | Falla si el proyecto no es comercial (botón «Preparar»); luego, regla `licencias` del QC |
| Video | IA declarada | Manual si hay assets `mpt`, `tts` o `wan` |
| Ubicación | Formato nativo | El del video contra el de la ubicación (botón para cambiarlo) |
| Ubicación | Texto fuera de la interfaz | En 9:16 con interfaz conocida, regla `zonas-seguras` con esa plataforma (botón «Preparar» si falta); en el resto, «sin saber»: se confirma en la vista previa |
| Ubicación | Especificaciones, política, vista previa | Manuales, con enlace oficial, evidencia y fecha |

«Preparar el proyecto para anuncio» aplica la edición `cambiarDestino` (uso comercial + plataformas
de las ubicaciones) y, si se pide, `cambiarFormato`; crea una versión nueva y hay que volver a
renderizar.

## 4. Tamaño de muestra

Aproximación normal para dos proporciones, bilateral (Fleiss, sin corrección de continuidad); con k
tratamientos se usa α/k (Bonferroni). Con tasas base < 1 % avisa que el número es un mínimo. Sin
tasa base o efecto mínimo no calcula nada. Verificado: 5 % → 6 %, α 5 %, potencia 80 % ≈ 8 150 por
variante (`tests/anuncios.test.ts`).

## 5. Datos

`Campana` (Prisma) con `datos` en JSON validado por `src/lib/anuncios/esquema.ts`. Los conceptos
guardan el `proyectoId` de su video; borrar la campaña no borra los proyectos. Requiere
`pnpm run db:push` una vez (crea la tabla; no toca las demás) y reiniciar `dev:up` (el worker manda
el guion a MPT).

## 6. Funciones agregadas (2026-11-19)

**Lectura de resultados** (pestaña Prueba): unidades y conversiones por variante, copiadas del
administrador. Mientras alguna variante no llegue a la muestra decidida, dice «sigue corriendo» y
muestra los números como provisionales. Con la muestra completa: diferencia, intervalo y p por
tratamiento, α corregido por Bonferroni; «gana» sólo si es significativo y positivo, y no recomienda
escalar si un guardarraíl se rompió o no se confirmó.

**Conceptos con Claude:** `pnpm tsx scripts/anuncio.ts listar | ver <id> | proponer <id> propuesta.json
[--aplicar]`. Sólo cambian las claves que trae la propuesta. Las afirmaciones nuevas entran sin aprobar,
y una aprobada cuyo texto cambia vuelve a quedar sin aprobar. No se pueden vincular videos, aprobar
afirmaciones ni quitar conceptos con video (el esquema lo rechaza). Instrucciones en la skill `geeper`.

**Variante de gancho** (Conceptos → Video): copia el proyecto con sus assets, cambia el texto de la
primera escena y encola `voz.regenerar` de esa escena (Kokoro de MPT, en CPU) y el render. Crea un
concepto nuevo vinculado; si la prueba está vacía, la arma (original contra variante, variable
«gancho»). Necesita el contenedor de Kokoro de MPT encendido.

**Marca desde la web** (Brief): sólo http/https públicos (bloquea localhost, redes privadas y la IP de
metadatos, también tras una redirección), 2 MB de HTML y 3 hojas de estilo del mismo dominio, 10 s
por pedido, sin ejecutar nada de la página. Los colores con más saturación son la propuesta de acento;
las fuentes son sólo observación (se usan si la persona confirma que están disponibles y con licencia).
«Crear plantilla y usarla» copia la plantilla base y cambia marca, colores, CTA y tarjeta final.
Límite conocido: no protege contra un DNS que cambie entre la comprobación y la descarga (uso local).

## 7. Modo guiado para quien nunca hizo anuncios (2026-11-19)

- **Asistente de creación** (`/anuncios/nueva`): 4 preguntas, una por pantalla (qué vendes, qué quieres
  lograr, dónde, qué ofreces), con tarjetas grandes y ejemplos. Llena el brief; el resto se afina después.
- **Siguiente paso** (`src/lib/anuncios/siguiente.ts`, como `/ads next` de claude-ads): una tarjeta fija
  con la etapa (Tu negocio › Ideas › Videos › Revisión › Prueba › Lanzar), qué hacer ahora y un solo
  botón. También aparece en cada tarjeta de la lista.
- **Lenguaje simple:** pestañas «Tu negocio · Ideas · Revisión · Comparar · Lanzar»; cada término tiene
  un «?» con su explicación (`src/components/anuncios/textos.ts`); los textos de la revisión y de la
  lectura de resultados no usan jerga (sin «CTA», «QC», «render», «guardarraíl» ni «control»).
- **Editor de ideas simple:** gancho, guion, qué pides al final y dónde se ve; lo demás (insight, marco,
  datos, objeciones…) en «Más detalle (opcional)».
- **Revisión «Lo que falta, en orden»:** primero lo que falla, luego lo que falta saber, y aparte lo que
  se revisa en la plataforma. Una idea sin video muestra una sola tarea («Hacer video») en vez de diez.
- **Comparar:** valores preelegidos (métrica, mejora pequeña/mediana/grande); α, potencia y unidad de
  aleatorización en «Opciones avanzadas».
- **Campaña de ejemplo** («Ver un ejemplo»): ficticia, marcada como tal, con dos ideas y una prueba con
  resultados. Sólo se crea una vez.
- **«Propónme ideas»** (`src/servicios/anuncios/ideas.ts`): 3 borradores con el LLM local de MPT (Ollama,
  `ollama_model_name` de `config.toml`, o `GEEPER_OLLAMA_MODEL`). Se le habla desde el contenedor de la
  API de MPT porque Ollama no publica su puerto. Toma el candado de GPU sin esperar (si está ocupada,
  avisa), libera la VRAM al terminar (`keep_alive: 0`) y pasa por `propuesta.ts`: ideas nuevas sin video,
  afirmaciones nuevas sin aprobar, ganchos repetidos descartados. Los datos del negocio van delimitados
  y el prompt prohíbe inventar cifras, testimonios, garantías y urgencia. Errores claros si Docker o MPT
  no están corriendo. **Pendiente:** probarlo en vivo (Docker Desktop estaba cerrado durante la prueba).

## 9. Variantes en una tabla (2026-11-19)

Idea de la combinación de datos de DesignCraft: cada fila es un video nuevo y el original no se toca.
En la tarjeta «Video» de un concepto con video: **▦ Varias variantes en una tabla**.

- Columnas: **gancho** (lo primero que se dice), **texto en pantalla** al inicio, **imagen del inicio** y
  **botón final**. Lo que se deja vacío queda igual que en el original. Hasta 10 filas.
- Se puede escribir en la tabla o **pegar desde Excel o Google Sheets** (o abrir un .csv). Reconoce
  encabezados en español («gancho», «texto en pantalla», «botón»…); sin encabezados toma ese orden.
- Las filas se guardan con la campaña (`datos.tablas[<concepto>]`). Las imágenes van a
  `~/geeper-data/anuncios/<campaña>/` y sólo se aceptan de ahí.
- «Crear videos» copia el proyecto por cada fila nueva (`crearVariante` en `variantes.ts`): gancho →
  voz nueva de la primera escena (CPU) y render; si no, sólo render. Cada una entra como concepto nuevo;
  si la prueba está vacía queda armada (original contra variantes, con la variable que corresponda). Una
  fila con problemas queda marcada en rojo con el motivo y no frena a las demás.
- El botón final propio va en `geeper.json` como `cta` (edición `cambiarCta`); sin él, el de la plantilla.
- Requiere la tabla `Campana` en la base (`pnpm db:push`), igual que el resto de esta sección.

## 10. Mira qué le funciona a otros (2026-12-01)

En Ideas, debajo de la lista. La persona pega hasta 10 perfiles (de su competencia o de su rubro) o enlaces
de videos sueltos. Geeper busca los videos que **se dispararon** y deja su gancho como plantilla para
usarlo en una idea. Es el método de la skill «spy» de
[tenfoldmarc/spy-skill](https://github.com/tenfoldmarc/spy-skill). Ese repo no tiene licencia: se tomó
sólo la idea, no el texto ni el código.

- **YouTube Shorts se lee de la página pública** desde 2026-12-28 (`listarPerfil`): yt-dlp los da sin vistas.
- **Sin Apify ni cuentas (US$0):** TikTok y los videos largos de YouTube se listan con
  `yt-dlp --flat-playlist`. TikTok necesita `curl_cffi`. Instagram se lee con instaloader
  (`py/espia_instagram.py`) sin iniciar sesión, y sin sesión Instagram no da las vistas: ahí la medida es
  «me gusta». Los reels sueltos, los TikToks y los anuncios de la Biblioteca de Meta (`facebook:ads`) se
  abren por enlace. No se usa la sesión de la persona: Instagram puede suspender la cuenta por leer
  perfiles en automático.
- **Disparado:** en las últimas 50 publicaciones, un video con 5 veces o más la mediana de su cuenta, en
  los últimos 30 días (si la red da la fecha; YouTube sólo la da de los 15 más nuevos). Si ninguno llega, entran sus
  3 mejores, marcados aparte. Se toman hasta 12 (máximo 20): primero los que más veces superan su propia
  mediana, para que una cuenta enorme no tape a una chica.
- **Trabajo `anuncios.espiar` (CPU):** baja cada video (≤ 720p), saca el cuadro del segundo 1,
  transcribe los primeros 15 s con whisper (idioma automático) y borra el video. Queda el cuadro.
- **Trabajo `anuncios.plantillas` (fila de la tarjeta):** el modelo local (el mismo de «Propónme
  ideas») lee el texto en pantalla en los cuadros y devuelve la plantilla de cada gancho (lo específico
  va [ENTRE CORCHETES]), el tipo y por qué funciona. Si el modelo no tiene visión, repite sólo con el
  texto. Espera su turno en gpu-lock. Lo de los videos es contenido de terceros: va delimitado y el
  modelo tiene prohibido seguir órdenes que aparezcan ahí.
- **Ranking:** junta las plantillas iguales de distintas cuentas. Primero las que usan más cuentas;
  vistas y «me gusta» no se suman entre sí. «Usar este gancho» crea una idea con la plantilla como
  gancho. «Propónme ideas» recibe las 5 mejores y debe usar al menos una, llenando los corchetes con el
  negocio y sin copiar otras palabras ni nombres de marcas.
- **Datos:** `~/geeper-data/anuncios/<campaña>/espia/` (`espia.json` y los cuadros `v<n>.jpg`), fuera de
  `Campana.datos`, porque la página guarda la campaña entera mientras se escribe y pisaría lo del
  worker. Una búsqueda nueva reemplaza la anterior.
- **Pendiente:** probarlo en vivo con la IA local (el paso 2 usa la tarjeta). El listado de los
  perfiles (YouTube, TikTok e Instagram sin sesión) se probó el 2026-12-01.

## 11. Consola Dimerso (2026-12-03)

La consola Dimerso (`~/dev/dimerso/platform/consola`) lleva el control de las campañas de los productos
de Dimerso (Farol, Booka, Delfín). **Sólo las ve**: se crean y se editan aquí. Geeper le manda un
resumen de todas sus campañas; la consola guarda el último.

Cómo implementar el receptor en otro sistema, el contenido real de cada producto (content/v1: «Traer lo
real», «Preguntarle a <Producto>», capturas) y la regla de no inventar: `docs/INTEGRACIONES.md`.

- **Contrato:** campaigns/v1 (`PUT /api/campaigns/v1/snapshot`, firma `console-sig-v1`). Copia verificada
  de `packages/contrato/src/{firma,campanas}.ts` (commits c60f111 y 567c3c6) en `src/lib/consola-dimerso/`, sin
  cambios salvo la cabecera; `tests/consola-dimerso.test.ts` compara la copia con ese commit si el repo
  de la consola está en la PC. Para actualizarla: copiar de nuevo y cambiar el commit en la cabecera y
  en la prueba. La carpeta no se llama `consola/` porque `src/lib/consola.ts` es la de los juegos de PS2.
- **Qué viaja** (`resumen.ts`): nombre, estado, producto, marca, objetivo, ubicaciones, etapa y título del
  siguiente paso, cuántas ideas y videos, la revisión (fallan / falta saber / pasan), la prueba (métrica,
  variantes con nombre, base, personas y resultados, estado `sin-prueba|sin-datos|corriendo|terminada`, la
  frase de decisión de `lectura.ts`, fechas) y el gasto. **Nunca** audiencia, oferta, destino, notas,
  afirmaciones, guiones ni archivos: el resumen se arma campo por campo y una prueba lo vigila.
- **Calendario de videos** (`publicaciones` del resumen): las publicaciones en redes de los últimos 90
  días y todas las futuras (máximo 2000; si sobran, quedan las más cercanas a hoy, y si el cuerpo pasa
  de 2 MiB se dejan fuera primero las más lejanas). Cada una lleva título, red, cuenta (alias o
  @usuario), estado, creada, programada, publicada y el enlace sólo si es https; nunca la descripción,
  el id externo, los tokens ni los errores. `producto` es el de la publicación o, si no tiene, el de la
  campaña cuyo concepto apunta a ese proyecto; `campana` es el id de esa campaña. `publicada` es cuando
  el worker la cerró (`publicadaEn`), y si estaba programada para más tarde (YouTube) va vacía hasta esa
  hora y el calendario usa la hora programada.
- **El plan también viaja (2026-12-16):** las fechas de la pestaña «Calendario» de cada campaña que todavía
  no tienen video subido van en `publicaciones` como `borrador`, con la hora planeada en `programada`, el
  nombre de la idea como título, la red de la ubicación y `cuenta` vacía (id `plan-` + hash de campaña y
  entrada). Nunca la nota. Quedan fuera las campañas archivadas, las fechas marcadas como hechas, LinkedIn y
  las que ya tienen una publicación real de la misma campaña, en la misma red y el mismo día
  (`planDelCalendario` en `resumen.ts`). Las reales tienen prioridad si no caben todas. La consola no las
  cuenta en «Qué videos sirven» porque no traen cifras. Sin cambios en el contrato.
- **Producto de un video suelto:** «¿De qué producto de Dimerso es?» al publicar (Publicar en redes),
  ya elegido con el de la campaña si el video es de una. Se guarda en `Publicacion.productoDimerso`
  (columna opcional nueva). Una publicación ya creada no se edita: para cambiarlo hay que publicar de
  nuevo. **Base:** `pnpm run db:push` una vez; si no se corre, `src/lib/db.ts` agrega la columna sola al
  abrir la base (`COLUMNAS_NUEVAS`), igual que en la app de escritorio.
- **Campos nuevos** (con valor por defecto, las campañas guardadas cargan igual): `brief.productoDimerso`
  (el id de uno de tus repos o `null`; hasta 2026-12-29 era `farol | booka | delfin | null`. «¿De cuál de tus
  productos es?» en Tu negocio y, opcional, en el asistente) y `prueba.gasto` + `prueba.moneda` (en Comparar → Resultados; unidades mayores, máximo
  10 000 000; moneda de 3 letras, USD por defecto).
- **Gasto en centésimas para todas las monedas:** `Math.round(gasto * 100)`, también en JPY o CLP, que no
  usan centavos. La consola muestra los montos dividiendo por 100 y formateando con la moneda, así que
  ¥1 500 viaja como 150000 y se ve como ¥1 500. En las monedas de 3 decimales se pierde la milésima.
- **Cuándo se envía:** ~1,5 s después de crear, guardar, borrar o correr una acción sobre una campaña
  (varios guardados seguidos terminan en un envío), y con «Enviar a la consola» en la cabecera de la
  campaña. Un envío a la vez, 5 s de tiempo límite, sin seguir redirecciones y sin reintentos: el
  siguiente guardado lo vuelve a intentar con el resumen al día. Nunca bloquea ni rompe el guardado.
  También se envía al publicar, reintentar o cancelar una publicación y cuando el worker termina de
  subirla (publicada, fallida, cancelada o en espera). El worker no lee `.env.local`: al arrancar toma
  de ahí (y de `.env`) sólo las `GEEPER_CONSOLA_*` que no tenga ya en el entorno.
  El editor de campañas por terminal (`scripts/anuncio.ts`) no envía: lo hará el próximo guardado.
- **Respuestas:** 204 = enviado; 409 `version_conflict` = la consola ya tenía uno más nuevo (no es error);
  401, 413, 400, sin respuesta o sin conexión quedan como «No se pudo enviar: …» en palabras simples.
  El último resultado queda en `<datos>/consola-dimerso.json` (`cuando`, `ok`, `mensaje`), sin tablas nuevas.
- **Configuración** (variables de entorno del servidor de Geeper; sin las cuatro, o con un secreto de menos
  de 32 bytes, la consola no está configurada: no se envía nada y no se muestra nada):

  | Variable | Qué es |
  |---|---|
  | `GEEPER_CONSOLA_URL` | Dirección de la consola, sólo `http(s)://`, sin usuario ni query (p. ej. `http://127.0.0.1:3400`) |
  | `GEEPER_CONSOLA_AUDIENCIA` | `consola:<ambiente>`, la misma que espera la consola (p. ej. `consola:local`) |
  | `GEEPER_CONSOLA_LLAVE` | Id de la llave, `k1` si no se pone |
  | `GEEPER_CONSOLA_SECRETO` | Secreto compartido con la consola (≥ 32 bytes). Nunca en git |

  En desarrollo van en `.env.local` del repo (ignorado por git); en la app de escritorio, en el entorno
  del proceso. `GET /api/anuncios/consola` sólo dice si está configurada y cómo salió el último envío.
- **Estadísticas de cada video (2026-12-03):** cada publicación del resumen lleva `estadisticas`
  (`vistas`, `meGusta`, `comentarios`, `compartidos`, cada una null si la red no la da; `fuente` `red` o
  `manual`; `medidas`), o null si nadie las midió ni anotó o si no está publicada. Salen de lo que Geeper
  lee de cada red cada 6 h o de lo anotado a mano (PUBLICAR.md §14). `publicada` es ahora
  `Publicacion.publicadaEn` (si estaba programada y la hora ya pasó, la programada). Se envía al terminar
  cada lectura con cifras nuevas y al anotar a mano. La consola arma el ranking por red con la misma
  función `rendimiento()` del contrato.
- **Usar lo que sirvió:** «Propónme ideas» de una campaña y «Sugiéreme 3» del asistente agregan al pedido
  al modelo, dentro de `<datos>`, los 3 videos publicados con más vistas por día y los 3 con menos del
  mismo producto de Dimerso (en una campaña, sólo de las redes de sus ubicaciones), con título, red,
  vistas, vistas por día, interacción y la idea y el gancho de la campaña si salieron de una. Sin cuenta
  ni enlaces. No cuentan los de menos de 100 vistas, y sin producto no se agrega nada. La UI dice «Me
  basé en tus N videos que mejor funcionaron». La IA sigue llamándose sólo al pulsar.

## 12. Plantillas de campaña y calendario (2026-12-09)

«Anuncios → Desde una plantilla» (`/anuncios/plantillas`) arma una campaña completa a partir de uno de los
productos de la persona, las plataformas y un calendario. Todo está en `src/lib/paquetes/` y es puro (sin base ni red).

- **Los productos son tus repos** (desde 2026-12-29, DECISIONES §155): uno por cada repo en uso de ShadyAI
  («Tus repos», `src/servicios/repos-usuario.ts`). `src/servicios/productos.ts` lee de cada uno su README
  (`README.es.md` primero), `package.json` y, si lo trae, `geeper-producto.json` (esquema `ProductoEscrito` en
  `src/lib/productos.ts`: nombre, qué hace, público, botón, enlace, plataformas, calendario, funciones, temas y
  plantillas de clientes). Sin red ni IA. Ya no hay productos fijos en el código. `GET /api/productos`.
- **Producto × plataforma** (`catalogo.ts`, `infoProducto()`): los temas que trae escritos el repo o uno por cada
  función de su README (hasta cuatro, con marcos PAS, BAB, AIDA y FAB), sin inventar nada más. Cada plataforma (`PERFILES`) decide qué partes del mensaje dice y en
  qué orden (gancho, problema, promesa, prueba, llamado), la hora de partida, cuántas etiquetas y consejos.
  Las afirmaciones nacen **sin aprobar**: la revisión pide la prueba. No hay cifras inventadas.
- **Secciones de Geeper:** cada idea lleva `seccion` (`secciones.ts`): Nuevo video, Avatares, Clips, Escenas 3D,
  Workflows, Invitaciones, Juegos. «Cómo les fue» aparece en el calendario como revisión. Sólo se crean las
  ideas que el calendario usa.
- **Calendarios** (`calendarios.ts`): Lanzamiento 4 semanas, Constancia 8 semanas y Prueba rápida 2 semanas.
  Cada casilla dice semana, día, pieza y plataforma (1.ª, 2.ª… la que se haya elegido). Empiezan en lunes.
  Se guardan en `datos.calendario` (`EntradaCalendario`, con valor por defecto: las campañas viejas cargan
  igual) y se ven y editan en la pestaña «Calendario» de la campaña.
- **Es un plan, no una subida:** no crea `Publicacion`, porque ésta necesita un render y una cuenta. La
  publicación real sigue siendo «Publicar en redes» del proyecto; cada fila enlaza al video cuando existe.
- **Clientes** (`clientes.ts`): los tipos de negocio que trae escritos el repo o uno genérico («Un negocio que
  usa …», con sus funciones), que habla en nombre del negocio (`{negocio}`) y de sus clientes. La campaña de un cliente sale con
  `productoDimerso = null` y estilo vacío; ojo: el nombre del negocio viaja a la consola como `marca`.
- **Listo para usar:** la pantalla sólo pide lo que nadie más puede decidir, en este orden: producto, para
  quién (y nombre del negocio), enlace del botón, lunes de inicio y la confirmación de que las afirmaciones
  son ciertas (sin ella quedan sin aprobar). Lo demás viene elegido (`recomendado()`): plataformas y calendario
  según el público de cada producto o negocio, el enlace que dice su repo (si lo dice), la prueba de cada
  afirmación (su fuente), textos listos para pegar en las piezas de Escenas 3D, Workflows e Invitaciones y la
  pestaña «Comparar» ya armada (control, variantes, métrica, regla de parada y fechas). Cambiar el producto o
  el tipo de negocio vuelve todo a lo recomendado. Sin enlace en el repo, se pide. Sin repos, la pantalla
  lleva a ShadyAI para sumarlos.
- **Pendiente:** estilos de canal propios por producto (colores y logo reales: los pone el dueño) y más
  tipos de cliente.

## 13. Calendario de Anuncios (2026-12-16)

«Anuncios → Calendario» (`/anuncios/calendario`) junta en un solo lugar lo planeado en la pestaña «Calendario» de
cada campaña y las publicaciones reales, por mes o por semana (en el teléfono, una agenda con los días que tienen
algo). Filtros de producto (tus repos, más los de campañas guardadas, o sin producto), red y campaña; todo queda en la dirección
(`?vista=semana&fecha=&negocio=&producto=&red=&campana=`). El filtro de negocio aparece si hay más de uno.

- **Datos:** `GET /api/anuncios/agenda?desde=&hasta=` (como mucho 62 días) arma `src/lib/anuncios/agenda.ts`; las
  cuentas de días y los filtros son puros, en `agenda-vista.ts`. Sólo lee; sin tablas nuevas.
- **Reglas:** una fecha del plan cuyo video ya tiene una publicación real en la misma red y el mismo día no se
  repite (queda la real). Las campañas archivadas no aportan su plan. Una publicación toma producto y campaña de
  la suya o de la campaña cuyo concepto apunta a su proyecto. Las pendientes sin hora van arriba, «Sin fecha».
  Las publicadas antes de `publicadaEn` caen el día de su última actualización.
- **Al tocar una fecha:** ventana con dónde, estado, producto y campaña; «Ya lo hice» (o deshacerlo) usa el mismo
  `PATCH /api/anuncios/<id>/calendario` que «Tu semana» y avisa a la consola. «Abrir la campaña» abre su
  pestaña Calendario (`?pestana=calendario`, sirve para cualquier pestaña).
- **Colores:** violeta planeado, azul programada o subiendo, verde publicada o hecha, rojo falló; un punto de
  color por producto (siempre el mismo para cada uno, sacado de su id).

## 14. Marketing por negocio y piloto (2026-12-16)

Cada negocio de «Mis negocios» tiene su **Marketing** (`/negocios/marketing?negocio=<id>`), guardado aparte en
`<datos>/marketing/<id>.json` (esquema `src/lib/marketing/esquema.ts`; `negocios.json` no cambia):

- **Quién:** propio o de un cliente (contacto, espacio en Farol, estado, servicios) y si es Farol, Booka o Delfín
  (`productoDimerso`: así sus campañas viajan a la consola con su slug).
- **Catálogo:** cada producto con qué es, para quién, precio, enlace y lo que se puede decir con su fuente. Las
  campañas sólo usan esto; las afirmaciones entran **sin aprobar** a la revisión.
  «Sacar catálogo de una web» (`src/lib/productos-web.ts`, `POST /api/negocios/catalogo`) lee la tienda y la persona elige qué suma.
  Lo elegido también baja como Excel para cargarlo en Farol (productos) o Booka (productos o servicios): `src/lib/catalogo-web.ts`, DECISIONES §103.
- **Plan y metas:** videos por semana, redes, hora, temas y metas del mes (`METRICAS_META`). Las vistas se cuentan
  solas; lo demás se anota.
- **Cuentas** del negocio (el piloto las pone primero) y **su web** (`/api/negocios/web` la publica en Netlify si
  hay cuenta de Netlify conectada —desde Invitaciones → Compártela, o `GEEPER_NETLIFY_TOKEN`—; si no, «Descargar» y Netlify Drop).

En el brief, «¿De qué negocio es?» rellena marca, producto, destino, redes y afirmaciones (`marketing/campana.ts`;
lo ya escrito queda). `brief.negocioId` y `productoNegocio` son campos nuevos que sólo suman.

**Piloto** (`src/servicios/marketing/piloto.ts`), siempre con un «sí»:

1. **Crear la campaña del mes** (`POST /api/negocios/plan`, `marketing/plan.ts`): 4 semanas desde el lunes que
   viene. Para Farol, Booka o Delfín usa su plantilla de campaña. Para los demás, una idea por producto activo
   (o por tema) con guion armado sólo de sus datos. Si falta el enlace, las redes o el catálogo, lo dice y no arma nada.
2. **Hazla toda** (en Ideas, o en el piloto del negocio): pone en fila el video de cada idea que falta, con el estilo
   del negocio y prioridad según su primera fecha (`Trabajo.prioridad`, 1–100).
3. **Aprueba la semana** (`/anuncios/semana`): cada fecha con su estado (sin video, falta revisar, lista,
   aprobada, publicada, falló). Al aprobar se fijan el render aprobado, la cuenta, el título y el texto
   (`EntradaCalendario.aprobada`).
4. **El worker publica** lo aprobado cuando llega su hora (`publicarLoQueToca`, cada minuto). Hay 6 h de margen:
   pasado eso no publica y deja el error en la fecha. Es idempotente por render y cuenta, y usa el mismo
   `publicarRender` que «Publicar en redes».

**Medición:** los enlaces de cada publicación llevan `utm_source=<red>`, `utm_medium=social`,
`utm_campaign=<campaña>` y `utm_content=<idea>` (`marketing/utm.ts`; WhatsApp queda igual). **Cómo le va**
(`/negocios/reporte?negocio=&mes=`, `marketing/reporte.ts`) muestra lo publicado del mes, sus cifras, los cinco
videos con más vistas, cada campaña (con las conversiones y el gasto de «Comparar») y el avance de las metas.

**Para el cliente:** «Exportar → Para el cliente (.html)» descarga una página de un archivo con las ideas y qué se
publica cada día, sin nada interno, para que el cliente la apruebe sin entrar a Geeper.

## 8. Pendiente

- Leer resultados reales (CTR, retención) por las APIs oficiales y cruzarlos con el concepto: es el
  bucle D2 de `BRECHAS.md`.
- Medir la banda segura de Stories y Feed (hoy sólo Shorts, TikTok y Reels).
- 4:5 para Feed de Meta.

## 5. Antes de lanzar (founder-skill)

<!-- 2026-12-09 · basado en Jakeschincariol/founder-skill (MIT, © Jake Schincariol) -->

Pestaña «Antes de lanzar» de la campaña: prueba si el negocio sale la cuenta **antes** de pagar anuncios.
Las 11 skills de [founder-skill](https://github.com/Jakeschincariol/founder-skill) también están
instaladas en toda la PC (`/founder-board`, `/founder-cfo`, `/founder-consumer`…; script
`~/.local/bin/founder-skill`, clon en `~/dev/externos/founder-skill`, timer diario `founder-skill.timer`).

| De founder-skill | En Geeper (`src/lib/anuncios/prelanzamiento/`) |
|---|---|
| `founder-cfo/unit_economics.py` | `economia.ts`: lo que deja cada venta, equilibrio al día, año 1 por mes, dinero necesario y los tres «¿y si…?». Pasado a TS para correr igual en web, escritorio y PC; verificado contra el ejemplo del README (186/día, 38 %, $93 926, mes 8, $34 092) |
| `founder-pricing/van_westendorp.py` | `precio.ts`: rango de precio aceptable; da lo mismo que el Python con las mismas respuestas (`tests/anuncios-prelanzamiento.test.ts`) |
| `founder-plan/compile.py` | `veredicto.ts`: «Listo para lanzar» / «Todavía no» / «Falta información», **calculado con los números**, nunca por la IA |
| `founder-board` | `junta.ts`: tres miembros, cada uno con UN marco (la oferta, el mercado, el producto), con la IA de Geeper (Nemotron y, si no, la local). Sin nombres de personas en pantalla ni en el prompt |
| `founder-consumer` | `junta.ts` `armarPanel`: 15 compradores simulados en una sola llamada (no 100 sub-agentes); sus cuatro precios alimentan el rango de precio |

**No se tomó:** competidores, ofertas, marca, operaciones, lanzamiento y marketing (son conversaciones
largas con sub-agentes y búsquedas web: se usan como skills de Claude Code) ni el compilador de Markdown.
Lo guardado va en `~/geeper-data/anuncios/<id>/prelanzamiento.json` (fuera de `Campana.datos`, igual que
el espía); la IA sólo corre al pulsar «Convocar la junta» o «Armar el panel». API: `GET/PUT/POST
/api/anuncios/<id>/prelanzamiento` (otros sistemas de Dimerso pueden leer el veredicto de ahí).
Los compradores simulados no son clientes: la pantalla pide una preventa real antes de gastar mucho.
