# Decisiones del MVP

Lo que cambió respecto de `PRODUCTO.md` o del encargo, y por qué. Cada entrada dice la alternativa
elegida; nada de esto cambia el alcance en silencio.

## 1. La música la mezcla Geeper, no MPT

**Choque:** MPT elige la música al azar (`bgm_type: random`) y no registra cuál usó, así que no se puede
volver a mezclar después de quitar una escena o cambiar la voz, ni anotar su licencia.

**Decisión:** Geeper pide a MPT el video **sin música** (`bgm_type: ""`) y arma su propia mezcla con
ffmpeg: voz por escenas con fundidos de 15 ms, música en bucle con *ducking* (`sidechaincompress`) y
salida suave. La pista sale de la carpeta que diga la plantilla, se elige de forma estable por proyecto
y queda en `geeper.json` con su licencia. Los shorts que MPT ya había generado con música se importan
con su voz limpia (`audio.mp3`) y la música de la plantilla, no la original.

## 2. Licencia de la música de MPT: desconocida

El README de MPT dice que `resource/songs` viene de videos de YouTube («si infringe, bórrala»).
«GTA VI Shorts» la sigue usando para no cambiar el sonido del canal, pero cada asset dice
`licencia: desconocida` y el QC lo muestra como **aviso** (no bloquea). «Dimerso» va sin música.

**Propuesta (costo US$0):** bajar a mano una carpeta de música con licencia clara (por ejemplo, la
Biblioteca de audio de YouTube o pistas CC0) y apuntar `musica.carpeta` y `musica.licencia` de la
plantilla ahí desde la página Plantillas.

## 3. Voz al 0,85 para acercarse a ≤ 17 caracteres por segundo

**Choque:** la voz Kokoro `ef_dora` a velocidad 1 habla a ~17,2 car./s **de media** (medido en un short
de 47 s). Con eso ninguna agrupación deja todos los subtítulos en ≤ 17 car./s, que es la regla del QC.

**Decisión:** las plantillas piden la voz a **0,85** (`voice_rate` de MPT y `voz.velocidad`) y el
compilador:
- corta grupos de hasta 4 palabras como `mpt-acabado`, partidos para que quepan en 2 líneas,
- **suaviza el ritmo**: une grupos vecinos o les pasa una palabra mientras baje el exceso sobre
  17 car./s y sigan cabiendo en 2 líneas (un grupo puede cruzar un corte de escena),
- deja que cada grupo aparezca hasta 0,3 s antes si hay silencio y se quede hasta 0,6 s después,
- empieza cada video con **0,3 s de entrada** en silencio (la imagen ya se ve), así el primer
  subtítulo no queda a 19 car./s porque la voz arrancaba en el segundo 0.

El QC mide exactamente los mismos intervalos que anima el compilador (`intervalos()` en
`src/lib/linea.ts`).

**Medido** sobre 5 shorts reales de MPT (voz regenerada con el Kokoro de MPT):

| Velocidad | Aprobados por legibilidad | Peor pico |
|---|---|---|
| 0,9 | 1 de 5 | 17,44 car./s |
| 0,85 | 3 de 4 | 17,39 car./s (el que falla) |

**Pendiente del dueño:** con 0,85 un short de cada cuatro todavía queda apenas por encima (17,4). Las
salidas son (a) voz a 0,8, (b) aceptar 18 car./s para shorts con karaoke (el texto aparece al ritmo
de la voz, no hay que leerlo de corrido) o (c) dejarlo así y corregir a mano el guion de los que
fallen. La regla vive en `OBJETIVO.maxCps` (`src/lib/qc.ts`).

En 9:16 el subtítulo pasa de 74 a 60 px (24 caracteres por línea en una pastilla de 940 px) y en 1:1 a
58 px, para que quepan grupos más largos.

### 3 bis. Regenerar la voz: Kokoro de MPT, no el de Hyperframes

`hyperframes tts` (Kokoro-82M por kokoro-onnx) a 0,9 habla tan rápido como MPT a 1,0 y reparte peor
las pausas: necesitaría ~0,82 para pasar el QC. Por eso regenerar la voz usa `POST /api/v1/audio` de
MPT (sólo voz: Kokoro en CPU, sin LLM ni imágenes, sin GPU) y suena igual que el short original. El
motor `kokoro` (Hyperframes, con el venv del estudio en `HYPERFRAMES_PYTHON`) queda como alternativa por
proyecto si MPT no está levantado.

## 4. Los cortes de escena se ajustan a silencios y fin de frase

MPT reparte los clips cada 6 s sin mirar la voz. Geeper corta las escenas cerca de esos múltiplos,
pero en el límite entre palabras con más silencio y, si hay, en un punto o una coma (±2 s). Así quitar
o mover una escena no corta una palabra. Whisper suele dar tiempos contiguos, por eso el puntaje
premia la puntuación.

## 5. Render con NVENC si la GPU está libre; si no, CPU

El render pasa por `gpu-lock`, pero **sin esperar**: si la GPU está ocupada (por ejemplo, MPT generando
otro tema del lote), renderiza con libx264 y Chrome por software. Así reeditar nunca queda bloqueado
detrás de una generación. Chrome captura siempre por software en WSL (Hyperframes no ve
`/dev/dri/renderD128`): es como ya funcionaba `mpt-acabado`.

## 6. whisper.cpp corre en CPU

`hyperframes transcribe` compila whisper.cpp sin CUDA (`GGML_CUDA=OFF`), así que la alineación no
usa la GPU ni toma `gpu-lock`. `medium` tarda unos 30 s por un short de 47 s.

## 7. Detección de reinicio: Kernel-Power 41 + arranque de WSL + lease

Al arrancar, el worker busca eventos Kernel-Power 41 posteriores al último latido guardado y, además,
compara el arranque de WSL (`/proc/stat btime`) con ese latido, porque un reinicio limpio o un
`wsl --shutdown` no deja un evento 41. Si hubo reinicio, todo lo que estaba «corriendo» pasa a
«interrumpido». Sin reinicio, se mira el lease: los trabajos de GPU con lease vencido quedan
«interrumpidos» (nunca se reintentan solos) y los de CPU vuelven a la cola.

Revisión de Nemotron Ultra (2026-11-17), verificada contra el diseño:
- **Aceptado:** un trabajo «hecho» no se puede relanzar (evita que la cadena se bifurque); la huella
  del motor (`input_hash`) incluye la versión de ffmpeg y de Hyperframes; ancla de encuadre por clip.
- **Descartado:** quitar la consulta de Kernel-Power 41 (el encargo la pide; el lease ya es la
  evidencia principal); «ripple» manual de los clips (la posición en la línea de tiempo no se guarda,
  se deriva del orden); que el `flock` lo herede el render (es hermano del proceso que retiene el
  candado, no hijo); quitar `mostrar` (va por palabras, no por desplazamientos de texto).

## 8. Correcciones de subtítulos y regenerar la voz

Corregir un subtítulo guarda una corrección sobre las palabras **oídas** de la escena (índices), no
sobre el texto. Si después se regenera la voz y la escena dice exactamente las mismas palabras, las
correcciones se conservan; si el texto cambió, se descartan (los índices ya no valen) y hay que
volver a corregir.

## 9. Vista previa: el render, no `hyperframes preview` (superada por §14)

La vista previa del proyecto es el último render (aprobado o no). `hyperframes preview` abre un
servidor por proyecto y un estudio pensado para editar HTML, que en Geeper no se edita a mano. Se puede
abrir igual desde la terminal sobre `~/geeper-data/<proyecto>/build/hf-9x16`.

## 10. Duración en el QC: la del stream de video

El contenedor MP4 suma el relleno del códec AAC (unos 0,1 s), así que medir `format.duration` rechazaba
renders correctos. El QC mide la duración del stream de video contra la esperada (± 2 fotogramas) y
aparte exige que el audio no se aparte más de 0,15 s del video.

## 11. Pico real a −2 dBTP

`loudnorm` apunta a −2 dBTP (no −1,5): tras codificar en AAC el pico real sube unas décimas y con
−1,5 quedaba en −1,03, al borde de la regla de ≤ −1.

## 12. Puerto, datos y procesos

Web en `:3300`, worker aparte (`pnpm run worker`) y los dos juntos con `pnpm run dev:up`. Base SQLite y
proyectos en `~/geeper-data/`, fuera del repo. El worker no recarga código en caliente: tras cambiar
código, reinicia `dev:up` (reiniciarlo deja «interrumpido» lo que estaba corriendo). Si el worker muere
solo, `dev:up` lo vuelve a lanzar (hasta 5 veces en 10 min) y el barrido de leases marca
«interrumpido» lo que tenía. Un `kill -9` del worker deja huérfano el render de Hyperframes que estaba
corriendo: termina solo y su temporal nunca recibe el nombre final.

## 13. Entrega liviana: libx264 High CRF 20 sobre el máster de Hyperframes

**Choque:** el render `--quality delivery` de Hyperframes sale en H.264 Main a ~16 Mbps: un short de
57 s pesaba 115 MB, que es lento de subir y ocupa disco sin ganar calidad visible.

**Decisión:** el render de Hyperframes queda como máster (`build/crudo-<perfil>.mp4`) y el archivo
entregado se recodifica en la misma pasada que el `loudnorm` (`ENTREGA` en `src/lib/qc.ts`): libx264
`slow`, CRF 20, perfil High, keyframe cada 2 s, tope de 12 Mbps, etiquetas Rec.709 y AAC 192k sin PNS
(`-aac_pns 0`, de explainroo). Medido sobre el short de los barcos: **115 MB → 31,5 MB** (4,2 Mbps),
SSIM 0,992 frente al máster, 14 s de CPU, QC aprobado. CRF 18 daba 43 MB (SSIM 0,993) y CRF 22,
23 MB (0,991). No hay `libvmaf` en el ffmpeg local; si se instala, el criterio es VMAF ≥ 93.

Cada render deja también `v<N>-<perfil>.srt` con los mismos intervalos que anima el compilador, para
subirlo junto al video.

Origen: revisión de `zhuyansen/awesome-claude-video-skills` (2026-11-18). Lo heredado y lo
descartado está en `docs/HEREDADO.md`.

## 14. Vista previa en vivo con `<hyperframes-player>`

El editor tiene dos pestañas: «En vivo» y «Último render». «En vivo» compila la versión actual sin
renderizar (`src/lib/vista-previa.ts`: mezcla + compilación, ~0,8 s la primera vez y ~30 ms después,
cacheado por versión, compilador y plantilla en `build/vista-<formato>/`) y la reproduce con
`@hyperframes/player` 0.10.79, de la misma versión que el render. Al guardar una edición se ve al
instante; el QC y la descarga siguen siendo del render.

**Choque encontrado:** si la composición expone `window.__timelines`, el player la maneja «en directo»
(sólo GSAP) y no inyecta el runtime de Hyperframes, que es quien muestra y oculta cada clip: se veía
siempre el último clip. La vista previa enlaza una copia local de `@hyperframes/core` 0.10.79
(`hyperframe.runtime.iife.js`, sin CDN); el HTML del render no cambia. Verificado en Chrome headless:
listo en ~0,5 s, duración 57,44 s igual al render y saltos exactos con el mismo clip y subtítulo que el
render (`scripts/ui/vista-en-vivo.ts`).

Diferencias conocidas: el ajuste de línea de los subtítulos puede variar un poco por las fuentes del
navegador, y los clips de MPT tienen un keyframe cada 6 s, así que un salto tarda un instante más en
mostrar la imagen.

## 15. Esquema v2: pistas libres y textos aparte, migración en la lectura

**Decisión:** `geeper.json` pasa a `schemaVersion: 2` sin romper nada. Las pistas `visual`, `voz` y
`musica` siguen reservadas (un clip por escena, en orden); cualquier otra pista es **libre** y sus
clips llevan `inicio` en la línea final (superposiciones y efectos de sonido). Los textos superpuestos
van en un arreglo `textos` propio y no como pistas, para que toda pista tenga clips con asset y el
resto del código no cambie de tipos. `validarProyecto` migra v1 → v2 antes de validar, así las
versiones viejas guardadas en la base se leen igual; al guardar quedan en v2.

**Transiciones:** se montan sobre el final de la escena anterior (que se alarga lo que dura la
transición) en vez de comerle tiempo a la escena nueva: la voz no cambia de lugar. Escenas pares e
impares van en carriles distintos de Hyperframes. Sin transición propia ni movimiento, la escena
conserva el golpe de zoom de la plantilla; `corte` lo quita.

## 16. Edición por texto: recortes en tiempo del audio, no índices de palabras

Un recorte guarda `{ inicio, fin, motivo }` en tiempo del asset de voz, no índices: así sirve igual
para palabras, muletillas y silencios. Recortar palabras corta de la mitad del silencio anterior a la
mitad del siguiente (nunca se come una palabra vecina). La mezcla arma la voz por tramos con fundidos
de 15 ms; los subtítulos se recolocan en los tramos y una palabra cuyo centro cae en un recorte no se
muestra. La imagen de la escena sigue corrida (no salta): el material de MPT es B-roll sobre la voz.

Regenerar la voz descarta los recortes (sus tiempos eran de la voz anterior) pero **no** vuelve a decir
lo recortado: se sintetiza el texto sin esas palabras. No se puede recortar una escena entera (para eso
está «Quitar escena»).

## 17. Confianza de la alineación sin probabilidades de whisper

`hyperframes transcribe` (whisper.cpp) no da probabilidad por palabra (comprobado: sólo `text`,
`start`, `end`, `id`). La confianza se calcula con el parecido entre la palabra del guion y lo que oyó
whisper en ese tiempo, si cae dentro de un silencio (`silencedetect` −35 dB / 0,6 s) y si dura menos de
30 ms o más de 2 s. Menos de 0,6 es «dudosa»; con más del 20 % dudosas el QC bloquea (transcripción
fallida), si no, avisa. Los proyectos importados antes no tienen confianza («sin medir») hasta que se
regenera su voz.

**Corregido el 2026-11-20 (HEREDADO.md, OpenWhispr):** whisper.cpp sí da probabilidad por token en
`--output-json-full`; la descartaba `hyperframes transcribe`. Ahora whisper corre directo (`whisper.ts`,
con VAD Silero y los umbrales de OpenWhispr) y, en los clips, la `p` de cada palabra entra como cuarta
señal (`topePorProbabilidad`: < 0,35 = dudosa). En las voces TTS no: el subtítulo sale del guion y una
`p` baja no dice nada de su tiempo. Si whisper todavía no está en disco, se usa Hyperframes como antes.

## 18. Pulsos: se mueve la música, no los cortes

Los cortes los decide la voz (pausas y fines de frase). Para cortar al ritmo se elige desde qué segundo
empieza la música (hasta 30 s) para que más cortes caigan a ≤ 70 ms de un pulso. Los pulsos los da
`hyperframes beats`, que devuelve vacío si la pista no tiene pulso estable (comprobado con la música
actual de MPT: 0 pulsos; con un clic sintético a 120 BPM: 40 pulsos a 5 ms del real). El importador lo
intenta solo; el QC lo informa como aviso.

## 19. Licencias, plataformas, pico real, máster y pesos

- **Uso comercial** (`comercial: true`): el QC bloquea todo asset cuya licencia no se reconozca como
  comercial. Sin la marca sigue siendo aviso, como antes (la música de MPT, DECISIONES §2).
- **Plataformas** en 9:16: la banda segura es la intersección de lo que no tapa la interfaz de cada
  una (fracciones de explainroo, HEREDADO.md). Con TikTok la banda queda en x 119–864: los subtítulos
  pasan a menos caracteres por línea y marca y tarjeta final se centran en esa banda. Sin plataformas,
  todo queda como antes.
- **Pico real:** tras codificar, si el archivo pasa de −1 dBTP se limita el audio a 192 kHz y se
  recodifica sólo el audio (el video se copia), hasta 4 veces con un tope cada vez más bajo.
- **Máster:** con `entrega.master`, un segundo render de Hyperframes en MOV calidad alta, en CPU.
- **Pesos:** el sha256 de `ggml-medium.bin` y `kokoro-v1.0.onnx` entra en la huella de la alineación y
  en `regenerar` de cada voz, con caché por tamaño y fecha en `~/geeper-data/modelos.json`. Los modelos
  dentro del contenedor de MPT no se ven desde aquí.

## 20. Un paso hecho con otra ruta de salida se reutiliza

**Bug (venía de antes):** `paso()` daba por hecho un paso si las salidas *del manifiesto anterior*
seguían intactas, sin mirar si eran las rutas pedidas ahora. El render de entrega lleva el número de
versión en el nombre (`v<N>-<perfil>.mp4`): al renderizar una versión nueva con la misma imagen y el
mismo sonido (p. ej. después de «Volver a esta» o de cambiar sólo «uso comercial»), `entrega.loudnorm`
se saltaba y el QC fallaba porque `v<N>.mp4` no existía.

**Arreglo:** si el resultado ya existe con otra ruta, se enlaza (o copia) a la ruta pedida y el paso
sigue saltado. Medido: re-render de una versión sin cambios de imagen ni sonido en 6 s. Prueba en
`tests/reanudar.test.ts`.

## 21. Clips de material largo (G5 + E4), con lo útil de gtavi-claudecode

Revisión del kit Bodila51/gtavi-claudecode (MIT, Python, commit dd95d39) el 2026-11-19. Qué se tomó,
qué no y por qué (detalle de cada pieza en HEREDADO.md).

- **Puntuar primero sin transcribir.** Su `moments.py` transcribe el VOD entero con faster-whisper;
  aquí la sonoridad (dB por segundo menos su media móvil de 30 s), «lo más visto» de YouTube y el chat
  dan los candidatos en segundos aunque el VOD dure horas, y **sólo los candidatos** se transcriben
  (whisper `medium`) para ajustar los bordes a frases y sumar palabras de emoción en inglés y español.
  Medido con un material de 60 s: 22 s en total, un candidato. Transcribir un VOD de 4 h entero en CPU
  costaría ~1 h.
- **El visual sigue a la voz (`sincro: "voz"`).** En un clip la imagen y el audio son la misma
  grabación. Antes, el video de una escena corría seguido aunque se recortaran palabras: con stock da
  igual, con la cara de un streamer se desincroniza la boca. El compilador emite un tramo de video por
  cada tramo que suena, con el mismo desplazamiento sobre el asset; `velocidad` se ignora. No se guarda
  la lista de tramos (se deriva de los recortes, como el audio), así no hay dos verdades.
- **El reencuadre se hornea** como asset 1080×1920 con ffmpeg (paso con manifiesto). `regenerar`
  guarda todo para rehacerlo igual sin volver a detectar: modo, caja de la cámara, bordes, seguimiento
  de la cara, recorte, offset del juego, versión y sha256 de YuNet. Hacer la pantalla partida en el
  compilador no compensa hoy.
  - *react*: cara arriba (1080×730), juego abajo, corrido para no mostrar la cámara ni overlays fijos
    (contadores, alertas). Si no hay cara estable o fuera de la cámara no hay juego, cae a «contener».
  - *cara*: 9:16 a toda la altura siguiendo la cara (IRL o cámara a pantalla completa). Si la cara
    está en una webcam sobre el juego, se niega y sugiere *react*.
- **Tramo con 1 s de margen** a cada lado y un keyframe por segundo (vista en vivo, E1).
- **La voz es la del creador:** no hay música por defecto y `voz.regenerar` se niega en un clip.
- **Licencia «revisar»** salvo que se diga el permiso (`--permiso`, queda como «permiso del creador:
  …»). Con `comercial: true`, el QC bloquea un clip sin permiso.
- **Regla de QC «clip»** (bloquea): sin leaks, «jugar antes», piratería, trampas de dinero ni bots en
  título y textos; nunca «oficial»; crédito del creador presente; duración dentro de la campaña si se
  cargó (`--campania`). Los insultos racistas u homófobos se enmascaran en los subtítulos (vía
  `mostrar`); el audio no se toca.
- **Descartado:** grabar directos en vivo (`live.py`) y leer el chat de Twitch por IRC anónimo o su GQL
  con el Client-Id de la web (zona gris de los términos; sólo VODs ya publicados o archivos propios);
  traducir con Google Translate web y voces de edge-tts (servicios en línea: choca con «todo local»;
  D3 irá con un LLM local y Kokoro); su `cut.py` (Geeper ya compila, normaliza y hace QC); buscadores
  de campañas, trucos y secretos de GTA (contenido, no producto).
- **Segunda opinión (Nemotron Ultra):** aceptado puntuar sin transcribir, guardar todos los parámetros
  del recorte, contrato con versión y ping del puente Python, términos prohibidos en el QC y no grabar
  directos. Descartado: guardar `mapaVoz[]` en el esquema (duplica lo que dan los recortes), marca de
  agua obligatoria (decisión del dueño, no del producto) y portar su loudnorm (Geeper ya lo hace en
  dos pasadas con reintento del pico).
- **UI:** página Clips (buscar momentos como trabajo `clip.momentos`, radar de tendencias, «Hacer
  clip»), origen del clip y crédito en el editor, y la descripción del post sale con crédito, mención y
  hashtags de la campaña. «Seguir la cara» (trabajo `visual.reencuadrar`) sirve en cualquier proyecto
  9:16 y cambia el video en todas las escenas que lo usan.
- **Radar de tendencias** (de `trends.py`): YouTube por vistas por hora con yt-dlp, de a 6 pedidos en
  paralelo, guardado una hora por consulta. Excluye directos en curso.
- **Título legible:** el estilo `titulo` usaba la tinta de la plantilla (blanco) sobre el degradado de
  acentos y daba 1,8:1 en GTA VI Shorts (el `hyperframes check` lo bloqueaba). Ahora el compilador elige
  la tinta del título por contraste WCAG (≥ 4,5:1 con los dos acentos): casi negro en las dos
  plantillas actuales.
- **Verificado de punta a punta** (2026-11-19, base y datos aislados): clip react de 25 s de un material
  de 60 s → importar 35 s (reencuadre 6 s, whisper 15 s) → render y QC. Pasan sonoridad, pico, color,
  integridad, `hyperframes check`, alineación y la regla «clip»; la licencia avisa («revisar», sin
  permiso). El ritmo de subtítulos daba 17,4–17,8 car./s y bloqueaba; con la decisión siguiente el
  clip queda aprobado con ese aviso. También: búsqueda de momentos y creación de clip desde la API, reencuadre posterior
  (cubrir → react en las 3 escenas) y capturas de la UI a 1440 px y 390 px sin errores.
- **Ritmo de subtítulos en clips: aviso** (decisión del dueño, 2026-11-19). La voz es la del creador y
  no se puede frenar como la de Kokoro (§3): en clips, pasarse de 17 car./s es la regla de aviso
  «subtitulos-ritmo»; el largo de línea (≤ 42) y el número de líneas (≤ 2) siguen bloqueando. Los
  shorts propios no cambian.

## 22. Clips para quien no sabe nada de video (asistente de 3 pasos)

Decisiones del dueño (2026-11-19): asistente guiado, ganchos sugeridos con el modelo local, permiso con
casilla y la UX simple primero en clips (el resto de la app, después).

- **Paso 1, elige tu video:** pegar un enlace o arrastrar un archivo. La subida va en flujo (el
  cuerpo es el archivo, hasta 20 GB, sin cargarlo en memoria) a `~/geeper-data/_subidos/`. El idioma
  se pregunta en palabras («¿En qué idioma hablan?»); la duración mínima y máxima quedan en «Más
  opciones». El radar se ofrece como «¿No sabes qué video usar?».
- **Paso 2, elige un momento:** cada candidato trae una vista previa liviana (480p, 10 s de aire a
  cada lado) y una miniatura; el play reproduce sólo el momento. El puntaje se muestra como 1 a 3
  estrellas (por tercios) y los motivos en palabras («El chat explotó»).
- **Paso 3, ajusta y crea:** barras de inicio y fin sobre la vista previa, «Ver mi recorte», estilos
  con dibujo, «✨ Sugerirme ideas» y permiso con casilla (campaña, autorización escrita o video propio).
  El paso vive en la URL: recargar no saca del paso.
- **Ganchos con Ollama local** (`gemma4:26b` del stack de MPT, vía `docker exec`, sin abrir puertos):
  toma el candado de la GPU sin esperar (si está ocupada lo dice), descarga el modelo al terminar
  (`--keepalive 0s`) y filtra lo que devuelve: sin comillas (serían palabras en boca del creador), sin
  términos prohibidos, sin repetidos. Si Docker está apagado lo dice y el campo queda para escribir.
- **Motor apagado:** la página avisa si el worker no late hace más de 60 s y cómo encenderlo.
- **QC en palabras:** «¿Está listo para publicar?» con «Listo», «Listo, con cosas para mirar» o «Falta
  arreglar N cosas», y por cada una qué se revisa y qué hacer (`src/lib/qc-explicado.ts`). La tabla
  técnica queda plegada.
- **Marca:** en react la etiqueta de arriba tapaba los ojos del streamer y abajo no cabe (quedan 20 px
  entre los subtítulos y el borde de la banda segura; la etiqueta mide ~80). `marca: false` la quita
  durante el video (la tarjeta final la muestra igual); los clips react nacen así y el editor la
  enciende o apaga en «Destino».
- **Verificado:** subida por API (y rechazo de lo que no es video), análisis con vistas previas,
  sugerencias con Docker apagado (mensaje claro en 0,3 s), los 3 pasos a 1280 y 390 px, «Crear mi
  clip» con clics reales, el QC en palabras y un render react sin marca aprobado. En `next dev` dentro
  del worktree la página se recarga en bucle (también `/trabajos`, que no se tocó): las pruebas de UI
  se hicieron con `next build` + `next start`, donde no pasa.


## 23. Versión en otro idioma: una copia, Gemma con el guion entero y el video se estira, no la voz

«Hacer una versión en otro idioma» (`src/servicios/traducir.ts`, panel en el editor) crea un **proyecto
aparte**: el original no cambia y la copia comparte los assets por enlace duro (no ocupa espacio).
Idiomas: inglés, portugués (Brasil), francés e italiano, los que tienen voz en Kokoro y whisper entiende
(medido: las 7 voces dicen y whisper devuelve la frase exacta). La voz es del mismo tipo que la original.

- **Gemma traduce el guion entero repartido en las mismas escenas**, porque una escena suele empezar o
  terminar a mitad de frase. Se le da a cada escena un largo orientativo (15 car./s × su duración).
- **Gemma 4 con `--think=false`**: con el razonamiento activado escribe un «Thinking…» largo antes del
  JSON (que lo rompía) y tardaba ~4 min; sin él, ~30 s. `titulos.ts` y `ganchos.ts` llaman igual a Gemma
  sin esa opción: revisarlos.
- **Ollama puede estar apagado o recién encendido** (gpu-solo lo pausa mientras corre Wan): con el
  gpu-lock tomado se enciende si hace falta y se espera a que responda antes de preguntar.
- **Ajuste a los tiempos** (idea del doblaje de VoiceStudio, reescrita): en Geeper la escena dura lo
  que su voz, así que el único problema es que el clip de video se acabe antes. Primero el video hasta
  0,8× (casi no se nota en planos de apoyo); si no alcanza, Gemma acorta la frase y se vuelve a decir;
  después hasta 0,67×; si aun así no alcanza, el clip se repite y la escena queda marcada.
- Se traducen los textos en pantalla y el botón de la tarjeta final (el de la plantilla también, que
  queda como botón propio de la copia); las reglas «mostrar» se quitan (eran del español).
- La copia muestra arriba qué se ajustó, escena por escena y en palabras simples.

Prueba real (2026-11-20, «Los faros más extraños del mundo» → inglés): traducción, 38,6 s de voz,
alineación, una frase acortada (escena 7, video a 0,88×) y otra a 0,97×; ~94 s en total sin contar la
espera de la GPU. Render aprobado por el QC (subtítulos ≤ 17 car./s, −14 LUFS); 11 % de palabras
dudosas, casi todas al final, como en español.

## 24. Voz nueva: VoxCPM2 diseña una vez y después clona su propia muestra

Comparativa en MODELOS.md («Comparativa de modelos locales»). VoxCPM2 (Apache 2.0) porque con **un solo
modelo** diseña una voz desde una descripción y la repite clonando la muestra: el diseño cambia en cada
corrida, la clonación no (Nemotron Omni: mismo hablante, 9/10). Sin eso cada escena regenerada sonaría
a otra persona. Qwen3-TTS necesitaría dos modelos (VoiceDesign y Base).

- La persona **elige escuchando**, no por el nombre del modelo: tarjetas con «▶ Escuchar» y «Usar esta
  voz» (que ofrece poner la voz ya en todo el video). «Crear una voz nueva» propone 3 tomas; la elegida
  se guarda con nombre en `~/geeper-data/voces/<id>/` (muestra + transcripción) y sirve para cualquier
  proyecto (`motor: "voxcpm"` en `geeper.json`).
- Sólo voces inventadas: no se ofrece clonar a una persona real (pediría su consentimiento escrito).
- VoxCPM2 habla a 17–18 car./s: la velocidad del proyecto se aplica con `atempo` (conserva el tono).
- `torch.compile` falla en la RTX 5080 bajo WSL («CUDA error: unknown error»): se apaga
  (`TORCHDYNAMO_DISABLE=1`). Cargar el modelo tarda 60–95 s la primera vez, por eso regenerar el guion
  completo (una carga) conviene más que escena por escena.
- Toma el gpu-lock y espera su turno (~6 GB). Venv `~/dev/video-tools/venvs/voxcpm`.

### 24 bis. «Usar mi voz» (2026-12-08): se puede copiar la voz de quien la graba, con su confirmación

El dueño pidió grabar su voz o subir audios y videos para que Geeper la aprenda y se la ponga a los avatares
y a los videos. Esto **cambia** el «sólo voces inventadas» de arriba: ahora se permite copiar una voz **si la
persona confirma que es suya o que tiene el permiso por escrito de quien habla** (casilla obligatoria; el
texto y la fecha quedan en `voz.json` como `consentimiento`, igual que en los avatares con foto).

- Mismo motor que las voces diseñadas (VoxCPM2 clonando una muestra + su transcripción), así que sirve en
  videos (`motor: "voxcpm"`) y en avatares sin tocar nada más. `src/lib/voz-propia.ts`: limpia el audio
  (`limpiarVoz`), lo transcribe con whisper y elige el tramo más largo de habla clara y pegada (6–20 s,
  `elegirTramo`); descarta frases dudosas y pausas largas. Se borra el original: sólo queda la muestra.
- Trabajo `voz.clonar` (fila «tarjeta», porque whisper puede usar la GPU); `POST/GET /api/voces/clonar`;
  componente `clonar-voz.tsx` (micrófono del navegador o subir audio/video) en «Voz del video» y en el
  paso de voz del avatar. Voces con `origen: "propia"`.
- Pendiente: medir el parecido real con la GPU (lo prueba el dueño), y considerar clonar con varias
  muestras o un modelo mejor si el parecido no alcanza.

## 25. Efectos de sonido generados: MOSS-SoundEffect con gpu-solo y biblioteca compartida

MOSS-SoundEffect v2.0 (Apache 2.0, del inventario de VoiceStudio). Su pipeline genera siempre un bloque
de 30 s y recorta: así llegó a **15,95 GB** (de 16) y ~40 s por efecto, y en la segunda prueba se quedó
sin memoria. Los efectos de hasta 10 s se generan en una ventana de 10 s (`max_inference_seconds`):
**14,5 GB y ~9 s por efecto**, sin pérdida de calidad que se note (a ciegas con Nemotron Omni: whoosh
30 s 9/10 frente a 10 s 7/10, olas 10 s 9/10 frente a 30 s 6/10; ruido del juez, no tendencia). Corre con
`gpu-solo`, que pausa Ollama y el servidor de imágenes de MPT, en la misma fila que MPT y Wan
(`efecto.generar`, motor `mpt`). Si falla, el log del trabajo guarda el error real.

- Cada efecto queda en `~/geeper-data/efectos/` (índice `efectos.json`, id = hash de descripción y
  duración): pedir el mismo sonido otra vez no usa la GPU y entra al instante.
- El modelo entiende inglés: hay 12 sonidos listos con su descripción en inglés, y una descripción
  propia en español la reescribe Gemma antes (Ollama tiene que estar encendido, por eso va primero).
- En el editor, 3 pasos: qué sonido, cuándo suena (al empezar una escena o en un segundo exacto) y
  agregar. Entra en la pista libre `efectos` a volumen 0,6; se quita desde «Superposiciones y efectos
  de sonido».

## 26. Escenas 3D: plantillas de Blender, el modelo local sólo elige ajustes

El dueño pidió (2026-11-25) poder hacer videos con Blender, con UI para quien no sabe nada, a partir de
`ahujasid/mcp-for-blender`. Ese repo es un puente MCP para que un asistente maneje un Blender **abierto**
(el complemento no arranca en `blender -b`); sirve para trabajar con Claude Code en el estudio
(`~/dev/video-tools/LEEME-BLENDER.md`), no dentro de la app. Decisiones del dueño (las recomendadas):

- **Plantillas + «Descríbelo y lo armo».** Cinco plantillas hechas con código en `py/blender/escena3d.py`
  (título, logo, producto en pedestal, fondo en bucle, caja sorpresa), sin modelos bajados. Al describir,
  el modelo local (llama.cpp) **no escribe Python**: devuelve plantilla, texto, estilo, movimiento y colores
  en JSON, que se validan; sin modelo o con la tarjeta ocupada, se eligen por palabras clave. Lo que la
  persona puso entre comillas manda sobre lo que proponga el modelo.
- **Sección «Escenas 3D» y «Escena 3D aquí» en cada escena del editor**; pedida desde el editor, al
  terminar se pone sola (versión nueva, se deshace en el historial).
- **Blender 5.2.5 LTS con un clic** (Windows zip, Linux tar.xz, macOS arm64 dmg), verificado con el
  `.sha256` de blender.org; GPL, se baja al instalar (no viaja dentro de Geeper). Siempre `blender -b
  --factory-startup`: no toca un Blender que la persona use aparte.
- **Generadores 3D de pago bloqueados** (Meshy, Tripo, Rodin, World Labs): se muestran con aviso de costo.
  De Poly Haven sólo se usa un HDRI de estudio CC0 (1,6 MB, sha256 fijo) para los reflejos; sin él, luz gris.
- Render con **Cycles en la GPU** (OptiX → CUDA → HIP → Metal; si no hay, CPU), con el candado de GPU y en la
  fila `mpt` (`escena3d.crear`). Cycles y no EEVEE porque corre igual sin pantalla en Windows, Linux/WSL y
  macOS. Cuadros PNG → MP4 H.264 con ffmpeg. Vista transform «Standard» para que el fondo salga del color
  exacto de la marca; la luz se ajustó para que no queme colores con fondos claros.
- Muestras de cada plantilla (`py/blender/previas/`) hechas en CPU con `scripts/previas-escenas3d.sh`.

## 27. Cámara 3D sobre las fotos: profundidad + Blender en vez del zoom plano

El dueño pidió (2026-11-25) que Blender ayude a que **toda** la plataforma se vea lo más real posible. Orden
elegido: 1) cámara 3D en fotos, 2) producto en escenas reales, 3) demos dentro de celular/laptop 3D, 4) intro y
cierre 3D con la marca.

- **Cómo:** Depth Anything V2 **Small** (Apache-2.0; Base y Large son CC-BY-NC, no sirven) en ONNX con
  onnxruntime en CPU (~0,6 s por foto; OpenCV DNN no acepta sus formas dinámicas) → `py/blender/camara3d.py`:
  malla con la profundidad, **reproyectada desde la posición inicial de la cámara** para que el primer cuadro
  sea la foto exacta (sin eso, el primer plano salía agrandado y deformado) → la cámara se mueve (acercarse,
  pasar de lado, rodear, alejarse, subir) con desenfoque de lente enfocado en la cara o en lo más cercano, y
  desenfoque de movimiento. Emisión sin luces: los colores no cambian. Cycles sin denoiser (borraba la textura).
  Cada movimiento se limita al margen que sobra de la foto (si no alcanza, pasa a «acercarse»).
- **Dónde:** en «Rápido» reemplaza el zoom de cada escena de MPT; en «Equilibrado» y «Lo más real posible» es
  el plan B cuando Wan falla en una escena; a mano, «Cámara 3D» en cada escena con foto del editor. Sin Blender,
  todo queda como antes (zoom). Un video de verdad no se congela: sólo fotos y los clips de zoom de MPT.
- `onnxruntime==1.31.1` entra al venv `geeper-clips` («Preparar el estudio» se lo suma a un venv existente sin
  rehacerlo) y el modelo (99 MB, revisión y SHA-256 fijos) se baja ahí mismo.

## 28. Asistente: recomendaciones calculadas primero, el modelo local después

- **Qué:** un panel «Asistente» arriba del editor del proyecto con lo que mejoraría el video, de lo que
  bloquea la descarga a las ideas (`src/lib/recomendaciones.ts`), y el agente `geeper-experto` de Claude
  Code (`.claude/agents/geeper-experto.md`) que parte de lo mismo (`scripts/recomendar.ts <slug> --json`)
  y suma su criterio (gancho, ritmo, qué herramienta del estudio usar).
- **Por qué así:** las reglas (silencios, muletillas, tiempos dudosos, licencias, subtítulos que no caben,
  gancho, fotos fijas largas, QC del último render, cambios sin renderizar, plataformas) se calculan sin
  GPU en milisegundos y son repetibles. Cada recomendación con ediciones se prueba antes con
  `aplicarPasos`: si no aplica, no se ofrece, y lo que ahorra se mide aplicándola (no se estima). Lo que
  pide criterio (qué texto poner, qué escena quitar) lleva a su lugar de la página; nunca se aplica solo.
- **Chat (2026-11-27, pedido del dueño):** un ícono abajo a la izquierda en todas las páginas abre el
  asistente como chat (`src/components/chat-asistente.tsx`, `src/lib/chat-asistente.ts`). Ejecuta las
  mismas acciones que los botones: las que cada página registra en el buscador Ctrl+K (`paleta.tsx`), las
  secciones (`destinos.ts`) y las recomendaciones del proyecto abierto. **Entiende sin IA** (frases
  comunes y búsqueda por palabras); la IA local sólo cuando la persona pulsa «Preguntarle a la IA» (decisión
  del dueño: carga la tarjeta en cada respuesta), toma la GPU sin esperar y **sólo puede devolver ids de
  acciones que la página mandó**: muestra botones, nunca ejecuta. Nada se hace sin un clic; lo que pide
  confirmación la pide igual que en el buscador, y lo que cambia el proyecto ofrece «Deshacer».
  Descartado: que la IA responda cada mensaje (GPU en cada uno, y no responde mientras se renderiza) y
  una biblioteca de búsqueda difusa (dependencia nueva para lo que resuelven unas reglas).

## 29. Programas: otros programas por CLI-Anything, siempre con el «sí» de la persona

Decidido por el dueño el 2026-12-01. Geeper maneja otros programas (los suyos y cualquiera que se le
indique) con los CLIs de [CLI-Anything](https://github.com/HKUDS/CLI-Anything) (Apache-2.0) y su
catálogo, CLI-Hub. Está en `src/servicios/programas.ts`, `programas-texto.ts` y la página `/programas`.

- **Propone y la persona confirma.** La IA local lee la ayuda del CLI (`--help` del comando y de cada
  subcomando, y su SKILL.md) y arma la orden. Geeper la explica en palabras, dice si crea o cambia algo
  y sólo la corre al pulsar «Hacerlo». La IA sólo se usa al pulsar «Preparar la orden», como en el chat (§28).
- **Siempre por la cola**, sin shell: los argumentos van tal cual al comando, que tiene que estar en la
  carpeta del entorno de CLI-Hub. Lo que usa la tarjeta (Blender, ComfyUI, Ollama, VideoCaptioner…)
  va en la fila de toda la tarjeta, con su candado y el aviso «Ya guardé…».
- **Instala sólo lo que va por pip**, en su propio entorno (`<herramientas>/venvs/cli-anything`). Lo que va
  por npm, brew o `curl | bash` toca todo el equipo: se instala a mano.
- **Sin Git (2026-12-08).** Geeper instala con el pip del entorno, no con `cli-hub install`: ése pasa
  `git+https://github.com/…` a pip, que falla en un Windows sin Git. Geeper cambia esa dirección por el .zip
  del repo (`archive/HEAD.zip#subdirectory=…`), que pip baja sin Git. Pedirle a la persona que instale Git
  sería un paso técnico de más.
- **LM Studio es un programa propio de Geeper** (`py/programas/lmstudio`, `cli-anything-lmstudio`): envuelve
  el `lms` de LM Studio (listar, cargar, sacar de la memoria y bajar modelos, encender el servidor, preguntar).
  CLI-Hub no tiene uno. Va en la fila de la tarjeta, como Ollama.
- **Las apps de Media también son programas (2026-12-08, pedido del dueño).** Cada Craft trae en su versión de
  escritorio un comando `<app>-cli` (`run`, `convert`, `exec`, `commands`…). «Instalar» baja esa versión (SHA-256 de la
  release, como Media) y «Pedirle algo» la maneja igual que a las de CLI-Hub, en el grupo «Tus apps de Media». Su lista
  de órdenes no cabe en el contexto del modelo local (VectorCraft: 830 KB), así que la IA recibe sólo las 25 que más
  tienen que ver con el pedido (también por palabras traducidas al inglés). Craft Anything va en la fila de la tarjeta.
- **Un programa que no está en el catálogo no lo crea Geeper.** La página da la instrucción para Claude
  Code (`/cli-anything:cli-anything <repo>` y el `pip install -e` en ese entorno). Lo que aparece en esa
  carpeta fuera del catálogo se lista como «Hecho con Claude».
- **Sin telemetría:** CLI-Hub manda datos de uso salvo con `CLI_HUB_NO_ANALYTICS=1`, que Geeper pone siempre.
- Cada programa trabaja en `~/geeper-data/programas/<nombre>/`. Desde «Lo último que hicieron» se pueden
  bajar los archivos que creó o cambió.

## 30. Juegos: OpenGame con la IA local, aislado y revisado en un navegador

Pedido del dueño el 2026-12-01: aprovechar [OpenGame](https://github.com/leigest519/OpenGame)
(Apache-2.0, fork de qwen-code) como herramienta de Geeper. Sección «Juegos» (`/juegos`): la persona
describe un juego, el agente lo programa (Phaser + Vite), dibuja sus personajes y lo prueba; se juega
dentro de Geeper, se graban partidas en MP4 para los videos y se descarga en .zip para itch.io.
Código en `src/lib/juegos*.ts`, pantallas en `src/components/juego(s).tsx`.

- **US$0, nada sale de la PC.** OpenGame pide APIs pagas (DashScope, Doubao, OpenAI). Geeper le da un
  puente propio compatible con OpenAI en 127.0.0.1 (`juegos-puente.ts`): texto con llama.cpp y dibujos
  con Z-Image por Wan2GP. Video (I2V) apagado: OpenGame cae solo a cuadros por imagen. La música la
  escribe el modelo en ABC y la pasa a WAV symusic en CPU (fijado a 0.5.8 con numpy<2: la 0.6.0 falla al
  devolver el audio). El recorte de fondo (imgly, onnxruntime) se instaló sin CUDA: va en CPU.
- **Modelo:** GameCoder-27B (el de OpenGame) no está publicado. «Mejor resultado» usa Qwen4-35B-A3B
  (desde 2026-12-16; enlace en `modelos/gguf` al de LM Studio en E:, con los expertos en la RAM, como
  `llama atajos qwen4`): empata en capacidad con el Qwen3.8-27B Q4 de antes, que no cabía en la tarjeta e iba a
  ~10 tokens/s, y usa sólo ~3B por palabra. «Más rápido», el Qwen3.8-27B IQ3_S del resto de Geeper. Contexto 64K con caché en 8 bits y
  compresión de OpenGame al 38 %; sin razonamiento (`GEEPER_JUEGOS_PENSAR=1` lo prende).
- **Toda la tarjeta todo el trabajo**, en la fila de MPT y Wan, con gpu-solo (pausa MPT y lo devuelve al
  terminar o si el worker muere). Texto y dibujos no caben juntos en 16 GB: el puente cierra llama.cpp
  antes de cada dibujo y lo reabre con el siguiente pedido de texto; atiende uno a la vez.
  `candadoTomado` en `wan2gp.ts` evita que Wan2GP espere un candado que ya es del trabajo.
- **El agente no tiene una terminal libre.** En modo sin preguntas OpenGame o no corre comandos o corre
  cualquiera. Geeper lo corre con `tools.core` cerrado: sus herramientas de archivos y de juego, sin red
  (web_fetch/web_search), sin memoria global ni subagentes, y como comandos sólo las copias exactas de la
  plantilla para cada tipo de juego, sus `mkdir -p docs/…`, `npm run build`, `npm run test` y `npx tsc --noEmit`
  (OpenGame compara el comando entero o seguido de espacio; rechaza `$()`). Sin `npm install` (las
  dependencias se instalaron una vez en `<herramientas>/opengame-modulos` y se enlazan con enlaces duros)
  ni `npm run dev`. Probado con el CLI real y un modelo falso: rechaza `npm install` y `curl`. No es una
  caja aislada (revisado con Nemotron): a un `cp` permitido se le pueden sumar argumentos, y el agente
  escribe el `package.json` que corre `npm run build`. Se acepta porque el agente es el modelo local
  siguiendo lo que pidió la persona, sin texto de terceros; aislarlo de verdad pediría un contenedor.
- **Sin telemetría ni ajustes ajenos:** cada juego tiene su HOME (`.casa`) y su `.qwen/settings.json`
  con estadísticas, telemetría y actualizaciones apagadas.
- **Se juega aislado.** `/api/juegos/<id>/jugar/` sirve `dist/` con CSP `sandbox allow-scripts` (origen
  opaco: sin cookies, sin tocar la página ni la API de Geeper; el proxy ya rechaza lo que no es GET de un
  origen opaco) y sin internet. La grabación la hace el propio juego (MediaRecorder sobre su lienzo y su
  WebAudio, inyectado al principio) y se pasa por mensajes; Geeper la convierte a MP4 H.264 30 fps.
- **Revisión tipo OpenGame-Bench, sin juez con IA:** Geeper arma con Vite (sin los scripts del
  proyecto), lo abre en el Chrome sin ventana de Hyperframes (WebGL por software), pulsa Enter, Espacio
  y un clic, y mira errores de consola, si hay lienzo y si la pantalla quedó de un solo color. Si falla,
  hasta 2 vueltas más del agente con lo que vio. La captura queda como portada.
- **Sólo en la PC del estudio (Linux)** por ahora: la app de escritorio no trae npm ni llama.cpp.
- **Vite 8 en vez del 6 de la plantilla (2026-12-24).** `HERRAMIENTAS_JUEGO` (`juegos-instalar.ts`) fija Vite 8.4.6 y
  Vitest 4.1.12. Medido con la plantilla de plataformas: armar baja de ~3,5 s a ~1 s, la memoria de 800–970 MB a
  ~330 MB y el juego de 1,52 a 1,23 MB. Los cinco tipos de juego dan lo mismo que con el 6 en tipos, pruebas y
  navegador, y pasa la prueba con el agente real y un modelo falso. Para subir de versión: cambiar la constante,
  repetir esa comparación y correr «Preparar Juegos», que instala aparte y cambia la carpeta sólo si salió bien.
  El resto de Geeper no usa Vite: la web es Next con Turbopack y el escritorio se arma con esbuild; Vitest trae el suyo.

## 31. Tus juegos de consola: texturas y sonidos de un disco de PS2 propio, con console-skill

Pedido del dueño el 2026-12-01: que Geeper sirva también para sacar y crear recursos de juegos, usando
[console-skill](https://github.com/Jakeschincariol/console-skill) (MIT, commit a508929). «Juegos» → «Tus juegos de
consola» (`/juegos/consola`): subes la imagen de tu disco, Geeper saca sus texturas y sonidos para verlos y
bajarlos (PNG y WAV), y puedes cambiarlos por los tuyos y llevarte el .zip de los cambios.
Código en `src/lib/consola.ts`, `py/recursos_consola.py` y `src/components/consola.tsx`.

- **Sólo tres herramientas del paquete, copiadas sin cambios** en `py/consola/`: `iso.py` (abrir el disco),
  `tim2.py` (texturas) y `vag.py` (sonido). Sólo biblioteca estándar de Python: no hay entorno que instalar y
  corre también en la app de escritorio (con el Python del estudio). Las otras ocho skills (portar el juego con
  PS2Recomp, mandos, parches, memory cards…) no son de Geeper: quedan como skills `/console-*` de Claude Code.
- **Un solo proceso por disco.** El script importa las herramientas y llama a su `main(argv)`: un disco tiene
  miles de archivos y lanzar Python por cada uno era lento. Busca texturas y sonidos en todos los archivos (sueltos
  o dentro de un empaquetado, por su cabecera) y une los repetidos: una pieza que aparece en varios lugares se
  cambia en todos a la vez.
- **Sin piezas superpuestas.** Si dos hallazgos se pisan en el mismo archivo (un falso sonido dentro de una
  textura), se queda el primero (las texturas van antes: su cabecera es más estricta). Si no, volver una a la
  original borraría el cambio de la otra.
- **El disco copiado no se toca nunca.** Cada cambio va en una copia del archivo dentro de `mod/`, escrito en el
  mismo lugar y con el mismo largo (el juego lo sigue encontrando). Volver a la original reescribe esos bytes y, si
  el archivo queda igual al del disco, lo borra. La imagen subida se borra cuando termina de copiarse, para no
  ocupar el doble.
- **Geeper ajusta lo que subes** con ffmpeg: la imagen llena el tamaño de la textura y se recorta al centro (las
  texturas con paleta se reducen de colores con `--quantize`); el audio pasa a mono, a la frecuencia del original y
  un poco más corto que él, con un final suave. Un sonido no puede crecer: el juego le tiene el lugar contado.
- **Abrir va por la cola, en CPU** (`consola.abrir`, fila «voz»); cambiar una pieza es rápido y lo hace la API,
  una operación a la vez por juego. Datos en `<datos>/consola/<id>/`, sin tablas nuevas en la base.
- **Sólo juegos propios.** La pantalla lo dice antes de subir y no hay forma de bajar juegos ni de publicar lo que
  sale: el .zip trae sólo los archivos que la persona cambió. Juegos que guardan todo comprimido o a su manera no
  muestran nada (se avisa); abrir esos formatos queda para más adelante.

## 32. Campañas de anuncios en la consola Dimerso: Geeper empuja un resumen firmado

Pedido del dueño el 2026-12-03: la consola Dimerso lleva el control de las campañas de Farol, Booka y Delfín, pero
**sólo las ve**; se crean y editan en Geeper. Detalle en `docs/ANUNCIOS.md` §11.

- **Geeper empuja, la consola no pregunta.** Geeper corre en una PC sin dirección fija y la consola puede estar en
  la nube: un `PUT` con el resumen completo después de cada guardado (con espera corta para juntar guardados) y con
  un botón. La consola guarda sólo el último y rechaza con 409 uno más viejo, así que dos envíos cruzados no pisan
  el más nuevo y no hace falta cola ni reintentos.
- **Firma `console-sig-v1` copiada del contrato**, no reimplementada: el mismo archivo que usan los productos, con
  prueba de que verifica. El secreto vive sólo en el entorno del servidor.
- **Resumen mínimo.** Sale de la PC sólo lo que la consola necesita para el control (nombres, conteos, resultados,
  gasto). El brief (audiencia, oferta, afirmaciones), los guiones y los archivos se quedan en Geeper.
- **Números a mano.** Resultados y gasto los carga la persona desde el administrador de anuncios; nada de APIs de
  las redes (US$0, sin cuentas conectadas).
- **Sin tablas nuevas:** el estado del último envío es un archivo en la carpeta de datos.
- **Calendario de videos (2026-12-03):** el resumen lleva también las publicaciones en redes (90 días atrás y todas
  las futuras). El producto de un video suelto se elige al publicar y queda en `Publicacion.productoDimerso`; si
  falta, vale el de la campaña del video. El worker avisa al terminar una publicación con la misma lógica de envío
  (importa `enviar.ts`; de `.env.local` lee sólo las `GEEPER_CONSOLA_*`).

## 33. Estadísticas por red: vistas por día y un mínimo de 100 vistas

Pedido del dueño el 2026-12-03: «ver por red social con las estadísticas para saber qué videos sirven más y
publicar sobre lo que mejor sirva». Detalle en `docs/PUBLICAR.md` §14 y `docs/ANUNCIOS.md` §11.

- **Geeper lee solo, con las cuentas ya conectadas (US$0)**; donde la red no deja (sandbox de TikTok,
  permiso que falta), se anota a mano. La cifra de la red gana campo por campo sobre lo anotado: es la
  fuente más confiable y lo anotado no se pierde en los campos que la red no da.
- **Permisos nuevos mínimos:** `video.list` (TikTok), `instagram_business_manage_insights` y `read_insights`
  (Facebook). Nada de YouTube Analytics: daría los compartidos, pero pide otro consentimiento por una sola
  cifra. Las cuentas viejas siguen publicando; sólo les faltan esas cifras hasta reconectar.
- **Se ordena por vistas por día**, no por vistas totales: un video de hace un mes siempre tendría más vistas
  que uno de ayer. Dividir por los días publicado (mínimo 1) los compara parejo. Es la función
  `rendimiento()` del contrato de la consola, copiada tal cual: Geeper y la consola dicen lo mismo.
- **Mínimo de 100 vistas** para comparar e interpretar la interacción: con 20 vistas, un me gusta más mueve la
  interacción 5 puntos. Por debajo queda «pocos datos todavía», al final de la lista, y no entra en las ideas.
- **Se compara dentro de cada red:** las vistas de TikTok y de YouTube no se cuentan igual.
- **Lectura por fuera de la cola:** es sólo red y CPU, cada 6 h; pasar por la cola la haría esperar detrás de
  un render o de una subida y no tiene nada que reanudar.
- **`publicadaEn`:** la fecha de publicada era `actualizado`, que ahora cambia con cada lectura; se guarda
  aparte (y en filas viejas se fija con el `actualizado` de antes de la primera lectura).

## 34. Poly Haven: lugares, fotos, texturas y modelos reales

El dueño pidió (2026-12-07) usar todo lo que sirva de polyhaven.com (1.001 HDRI, 875 texturas, 522 modelos,
todo CC0). Su API es gratis también para uso comercial y sin clave; pide un User-Agent propio («Geeper
(estudio de video de Dimerso)») y que la interfaz diga de dónde viene lo que muestra. Su sitio web prohíbe
leerlo con programas: sólo se usa la API y `dl.polyhaven.org`.

- **Base (`src/lib/polyhaven.ts`):** catálogo por tipo guardado en `<datos>/polyhaven/`, renovado cada
  semana y usado viejo si no hay internet; descargas sólo desde los dominios de Poly Haven, verificadas por
  md5, escritas a un temporal y renombradas. Nada viaja dentro del instalador: se baja al elegirlo.
- **Primera aplicación: «Un lugar real» en «¿Qué va detrás?» de Escenas 3D.** Siete grupos (estudio,
  adentro, ciudad, naturaleza, atardecer, noche, sólo cielo), los 36 más bajados de cada uno con su
  miniatura. El HDRI se baja en 4k (~25 MB) y hace dos cosas: se ve detrás y da la luz (fuerza 1,0 en vez de
  0,7). La cámara desenfoca el fondo (f/1,8 enfocado en lo que mira), como una foto de producto, y así 4k
  alcanza; 8k pesa ~100 MB por lugar. Las sombras de pared no se dibujan en un lugar real.
- **Fotos reales (los 208 lugares con backplates):** `ElegirFoto` elige lugar y foto con las miniaturas del
  CDN de Poly Haven. En las invitaciones, «🌲 Fondo realista» ofrece primero «📷 Foto de un lugar real»: la
  foto (`jpg_plain`, ~12 MB, sin retoque de color) se baja una vez, se recorta al centro a 9:16 y queda
  como `fondo.webp` de 1080 px, sin usar la GPU; «Dibujado con IA» sigue al lado. En Escenas 3D, «Una foto»
  puede ser tuya o de un lugar real (`foto_lugar`); la subida manda si están las dos.
- **Texturas en el pedestal de «Tu producto» (`superficie`):** lista corta y curada (madera, madera clara,
  piedra clara, mármol oscuro, concreto, terrazo, cuero) en 1k jpg: color, relieve OpenGL y rugosidad,
  proyectadas en caja (no dependen de las UV). No hay un mármol blanco sin baldosas en Poly Haven: los
  nombres dicen lo que se ve.
- **Objetos a los lados del producto (`adornos`):** parejas de modelos glTF de 1k (plantas, florero y
  libros, frutas, elegante), uno a cada lado, apoyados en el suelo y escalados a una altura fija. Se
  descartó `brass_candleholders` (son tres piezas separadas que ensanchan el cuadro). Un modelo que no
  abre se salta con un aviso, no tumba la escena.
- **`/files/<id>` también se guarda una semana** (`<datos>/polyhaven/files/`): la lista de fotos y los
  archivos de texturas y modelos salen de ahí, y sin internet sirve lo guardado. Las rutas que trae un
  .gltf se validan (nada de `..` ni rutas absolutas) y el .gltf se escribe al final: si está, está todo.
- **Fuera por ahora:** el editor de videos 2D no tiene dónde poner un fondo por escena (sus imágenes
  salen de crear el proyecto); «Todo en 3D» arma sus escenas con el director y no elige objetos. Ahí se
  sumaría la misma base cuando esas partes lo pidan.

## 35. Lo local de Open-Generative-AI: música con ACE-Step e imagen de escena con los modelos de Avatares

Revisión del 2026-12-08 (`47aa47e`): casi todo el repo es una interfaz para MuAPI (nube de pago), así que
no entra. Lo que sí se aprovecha son los equivalentes locales que Wan2GP ya trae instalado:

- **Música a la medida** (su «Audio Studio»): ACE-Step 1.5 Turbo 2B (MIT), modelo `ace_step_v1_5`, el
  camino sin el LM de 5 Hz (el más liviano, 8 pasos). Siempre instrumental (`[Instrumental]` como letra):
  la voz del video ya habla encima. El estilo sale del ánimo de la biblioteca (`ESTILOS_MUSICA`, mismas
  claves que `ANIMOS`); una descripción propia la pasa al inglés Gemma y se suma. ACE-Step termina con un
  desvanecido antes de lo pedido (del 67 al 97 % de la duración): se pide un tercio más y se recorta al
  largo del video con un fundido de 2 s. Entra como la música del proyecto con el mismo volumen que
  tenía; sale fuerte (~−10 LUFS) y la mezcla de Geeper la baja bajo la voz. Trabajo `musica.generar`,
  fila `mpt`. Es el tercer paso de la tarjeta «Música», después de las canciones libres (que siguen
  siendo lo primero: entran al instante y sin tarjeta).
- **Imagen de una escena** (su «Image Studio»): crear una nueva (Z-Image Turbo) o retocar la que se ve
  (Qwen Image Edit 2511 + Lightning 4 pasos), los mismos modelos de Avatares: no bajan pesos nuevos. Los
  dos leen español, así que no hay traducción. Una sola imagen por pedido que reemplaza el visual de la
  escena en una versión nueva («Historial» la deshace) y no pisa un cambio hecho mientras se dibujaba.
  Trabajo `escena.imagen`, fila `mpt`.
- **Fuera, por licencia** (se pueden sumar si el dueño las acepta): Lucy Edit para editar un video con
  palabras (licencia propia de Decart), el escalador a 1080p de HunyuanVideo 1.5 (Tencent Hunyuan
  Community License: excluye la UE, el Reino Unido y Corea del Sur) y Bria RMBG 3.0 para quitar fondos
  (CC BY-NC: no comercial). Stable Audio 3 queda sin mirar: su repo en Hugging Face pide sesión.
- **Fuera, porque ya está:** sincronización de labios (InfiniteTalk), influencer (Avatares), cambiar la
  persona o la cámara de una toma (`rehacer.ts`), recortes de material largo (`/clips`), workflows
  (ComfyUI), agentes (Asistente), marketing (Anuncios) y efectos de sonido (MOSS).
- **sd.cpp** para imágenes sin Docker en la app de escritorio: no por ahora. En los equipos de escritorio
  los videos nuevos se hacen en el PC del estudio (ESCRITORIO.md), y la imagen de escena ya corre con
  Wan2GP donde esté instalado.

## 36. «Un objeto en 3D»: Sculta arma la forma y Blender hace el resto

Pedido del dueño el 2026-12-08: usar Sculta (antes «Forma») desde la app, empezando por un catálogo.

- **Sculta sólo modela; Blender sigue haciendo todo lo demás** (material, luz, movimiento, render, el `.blend`
  editable). Sculta no anima ni tiene render de verdad, así que no reemplaza a Blender en ninguna plantilla.
- **Catálogo antes que «descríbelo con palabras»:** 8 objetos fijos (`OBJETOS_3D`) escritos a mano en
  `objetos3d.ts`. Salen bien siempre, al instante y sin la tarjeta. Que la IA escriba el código de Sculta a
  partir de una descripción queda para después: usa la tarjeta para la IA y a veces hay que reintentar.
- **GPL-3.0 como programa aparte, igual que Blender:** se baja la primera vez que hace falta del registro de
  npm (`sculta-3d`, 1,6 MB, sin dependencias, SHA-256 fijado), a `<herramientas>/sculta/<versión>`, y se
  corre como proceso hijo con el Node de Geeper. No es dependencia del `package.json` ni va en el instalador:
  así Geeper sigue siendo Apache-2.0. Lo que sale (el GLB, el video) es de la persona.
- **El texto lo escribe Blender, no Sculta:** la fuente de Sculta sólo tiene mayúsculas sin tildes. Sculta
  marca el lugar con una lámina `zona_texto` y Blender pone ahí el texto con su fuente y la borra; el color
  sale del acento o, si no se lee contra la superficie, blanco o negro.
- **Colores por nombre de material:** las piezas `principal` y `acento` del GLB toman los colores y el
  estilo (brillante, metal, mate) que eligió la persona.
- **La vista previa con tus colores es la de Sculta** (plana, en menos de un segundo, sin la tarjeta); las
  miniaturas del catálogo y el video de muestra son de Blender, hechos en el procesador.

## 37. Geeper en la web: la interfaz en GitHub Pages y el motor en la PC

Decidido el 2026-12-01 con el dueño: la web es sólo para él (se empareja con su PC) y va en GitHub Pages
(gratis, sin cuentas nuevas). Detalle en `docs/WEB.md`.

- **Sitio estático, no un servidor en la nube.** La interfaz ya pedía todo a `/api`, así que se exporta tal
  cual. La nube no ve proyectos ni usa GPU: US$0.
- **Una puerta aparte del motor (127.0.0.1:3301), no CORS en el motor.** El proxy de Next copia y corta en
  10 MB los cuerpos que revisa, lo que rompería las subidas de video. Además, el proxy del motor queda
  igual de cerrado.
- **El service worker pasa los pedidos.** Así los `<img>`, los `<video>`, las descargas y los iframes de
  Craft llegan al motor con la clave sin tocar cientos de llamadas. El primer pedido sale de la página,
  porque Chrome exige un toque para el permiso de red local.
- **Emparejar se aprueba en la PC.** La clave viaja en el fragmento y se guarda sólo su hash.
- **Descartado por ahora:** varias personas con la misma web. Hace falta antes una forma de saber qué
  motor es de quién, y explicar cómo instalarlo.
- **2026-12-03: de GitHub Pages a Vercel, en `geeper.vercel.app`.** El dueño pidió la misma infraestructura
  que Farol. Sólo la parte estática: Supabase y Railway no hacen falta porque la web no guarda nada ni corre
  nada en la nube (US$0 extra, en el equipo de Vercel que ya existe). Ninguna otra página comparte el origen
  de la web, que era el riesgo de `saihdez.github.io`. El instalador de Windows
  sigue sin firma (decisión del dueño: Azure Trusted Signing costaría ~US$10/mes). No va bajo `dimerso.com`:
  `geeper.dimerso.com` es el sitio legal registrado en las apps de las redes, y cualquier subdominio de
  `dimerso.com` es el mismo «sitio» que la consola, Rumbo y Farol (sus cookies `SameSite=Lax` viajarían
  en pedidos hechos desde la web de Geeper). `vercel.app` está en la lista de sufijos públicos, así que
  `geeper.vercel.app` queda aislada como estaba `github.io`.

## 38. Nemotron como IA base; la IA local de respaldo y para lo privado

Decisión del dueño (2026-12-08). La IA de Geeper pregunta primero a Nemotron por NVIDIA NIM
(`src/servicios/nemotron.ts`), que es gratis con una clave de build.nvidia.com (US$0) y no carga la tarjeta de
esta PC, que se apaga con carga sostenida de GPU.

- **Dos niveles.** «pensar» = Nemotron Ultra 550B para lo que no se espera mirando la pantalla: órdenes a
  programas, director 3D, ideas de anuncios y ganchos de otras cuentas (las traducciones, desde §49, no salen de la PC). «rapido» = Nemotron
  3.5 Lightning sin razonamiento para el chat, los ganchos, los títulos, el texto de publicación y las
  escenas 3D. Medido con un pedido corto: Lightning ~1 s, Ultra ~3 s.
- **Lo privado no sale.** Lo que lleva datos de personas reales (tema y mensaje de las invitaciones) no
  marca `nube` y sigue con la IA local. Una tarea nueva va a la nube sólo si se marca a propósito.
- **Respaldo automático.** Sin clave, sin internet, con la cuota agotada, con un error de NVIDIA o con una
  respuesta sin la forma pedida, se sigue con la IA local (llama.cpp, luego Ollama) y se avisa en una
  línea. Las imágenes van siempre a la local.
- **La clave.** `GEEPER_NVIDIA_KEY`, o `~/.config/geeper/nvidia.key` (la pega la persona en Sistema; se
  prueba antes de quedar guardada), o la de las herramientas de desarrollo (`~/.config/nemotron/nvidia.key`).
  `GEEPER_NUBE=0` la apaga; las pruebas corren así y nunca salen a internet.

## 39. ShadyAI: el chat que conversa y cambia repos, corriendo en Linux

Decisión del dueño (2026-12-08). Una ventana más de Geeper (`/shady`) para conversar con la IA y pedir
cambios en Geeper, Farol u otros repos.

- **Diseño propio, no una copia de Freebuff Desktop.** La app instalada es cerrada; su motor de agentes es
  abierto (CodebuffAI/freebuff, Apache-2.0). Replicarla con Craft Anything habría sido horas de GPU con el
  modelo local. Para cambiar código se usa Claude Code, que ya trae subagentes y respeta el CLAUDE.md de
  cada repo. Si más adelante se arma un agente propio con Nemotron, se toma de ese repo con su NOTICE.
- **Corre en Linux** (`pnpm run shady`, `scripts/shady/servidor.ts`, 127.0.0.1:3322), donde están los
  repos, git, pnpm, Docker y Claude Code. Geeper (Windows o Linux) lo muestra por `/api/shady`; en Windows
  lee la clave con `wsl.exe` y puede encender el servicio. Un servicio fijo en vez de `wsl.exe` por mensaje
  (segunda opinión de Nemotron Ultra): sin segundos de arranque en cada vuelta.
- **Conversar:** Nemotron Ultra en «automático» (Lightning a elección), o la IA local (llama.cpp, por la
  fila de la GPU) para lo que no debe salir. La pantalla avisa que no se peguen datos de clientes con
  Nemotron.
- **Cambiar un repo:** Claude Code de la suscripción del dueño (`claude -p`, `acceptEdits`), en un worktree
  aparte (`~/.local/share/shady/worktrees`, rama `shady/<id>`, fuera del repo para no despertar a Turbopack).
  Puede correr pnpm, pruebas y git de lectura y commit; no puede subir, reescribir historia, `sudo`, `gh`,
  `vercel`, `supabase` ni leer `.env`, claves ni `~/.config` (`PROHIBIDO_CLAUDE`). Se integra con
  «Integrar» (`git merge --no-ff`) sólo si el repo está limpio y en la misma rama; si no, la rama queda.
  Nunca push. Sin contenedor por tarea (opción del dueño): así puede usar el Docker local de Farol.
- **Repos permitidos:** geeper y farol, más los de `~/.config/geeper/shady.json` (`{"repos": {...}}`).
- **Clave del servicio:** `~/.config/geeper/shady.token` (600); rechaza todo pedido con `Origin` (un
  navegador nunca le habla directo) y sin la clave.

## 40. Una app que se entiende sola: «Tu negocio» y Modo avanzado

Decidido al ejecutar `docs/PLAN-RENOVACION.md` (2026-12-09).

- **«Tu negocio» se guarda en `perfil.json`**, en la carpeta de datos (en la web, en el navegador). No toca
  `geeper.db` ni `geeper.json`: sólo da valores iniciales a los formularios y nunca obliga.
- **Los presets viven en `src/lib/presets.ts`** como datos. `tests/presets.test.ts` exige que cada valor
  exista en el catálogo de su pantalla.
- **Simple por defecto; nada se borra.** Lo técnico se esconde tras «Modo avanzado» o un resumen plegado
  (`components/solo-avanzado.tsx`). El buscador Ctrl+K sigue encontrando todas las secciones.
- **El menú tiene cinco grupos** (`lib/destinos.ts`); sólo se abre el de la página en la que estás.
- **Sin jerga a la vista:** `tests/sin-jerga.test.ts` falla si aparece, salvo en las excepciones que declara
  con su motivo.

## 41. Elegir el modelo de IA en cada sección (2026-12-09)

El dueño pidió ver con qué modelo se genera y poder cambiarlo. El catálogo está en
`src/lib/modelos-ia-tareas.ts` y la elección se guarda por tarea en la tabla `Sistema`
(`modelo.<tarea>`), no en cada pedido. «Automático» deja todo como antes. Donde sólo hay un modelo
instalado, el selector lo muestra. Las invitaciones llevan nombres de personas y nunca ofrecen la nube.
Es la excepción a «sin nombres técnicos en pantalla».

## 42. Cerrar la vara de la renovación (2026-12-09)

- **Música de las invitaciones:** por defecto va una canción de `audio-libre/` (CC0, sin permisos ni
  tarjeta) según el tipo de evento; Spotify, YouTube y audio propio siguen igual.
- **La vara de ≤ 7 acciones** se cumple plegando, no quitando: recetas, grupos de programas, datos de las
  redes y formas 3D extra se abren con un clic.
- **«Todas las secciones usan `PantallaGuiada`»** se cumple por piezas: los formularios largos conservan
  su estructura y comparten el aviso «Falta: …» (`LineaFalta`) y el plegado «Ajustes». Reescribirlos
  sobre un solo componente no cambiaba lo que se ve.
- **Los videos salen con el negocio:** «Tu negocio» crea el estilo `mi-negocio` (nombre, color, logo, frase
  final, voz y música libre del tipo de negocio) y es el que viene puesto en Nuevo video y Clips
  (`lib/estilo-negocio.ts`). Con «Saltar por ahora» sigue el de siempre.

## 43. «Segunda mirada»: revisa quien no sabe nada (2026-12-10)

Idea de Elephant-Goldfish, copiada al producto sin instalar el plugin. En el asistente del proyecto, la IA
recibe sólo lo que se oye y lo que se lee en pantalla (incluidas la marca y la tarjeta final, porque se
ven) y dice de qué trata, para quién es, qué pide y qué no se entiende. **No recibe** tema, nombre del
proyecto, perfil del negocio ni ficha del producto: con ese contexto dejaría de notar lo que falta. No pone
nota ni cambia nada. «Automático» es la IA de la PC; Nemotron sólo si la persona lo elige (§38).

## 44. De hacer el video a conseguir resultados: sin envíos ni búsqueda de clientes (2026-12-10)

- **Geeper no envía correos ni guarda contactos.** «Avisa a tus clientes» sólo escribe mensajes para copiar.
  Enviar pediría un proveedor, lista de contactos, bajas y cumplir las leyes de correo no pedido.
- **No hay buscador de clientes**, ni de pago ni propio con scraping: junta correos de personas reales sin
  permiso, expone las cuentas conectadas y rompe US$0.
- **Sin publicar en LinkedIn ni X por API** (X cobra; LinkedIn pide app y permisos propios): se copia el texto.
- **Foto semanal de cifras.** La base guarda sólo la última cifra de cada video; el worker aparta una copia por
  semana en `<datos>/reportes/<lunes>.json`, sin tocar el esquema. Una cifra que falta es «sin dato», no cero.

## 45. Luz de cine e imagen al ritmo (2026-12-10)

Plan en `docs/PLAN-VISUALES.md`, fases 1 y 2. Nada de esto se enciende solo.

- **Resplandor y borde de colores** son filtros SVG propios en la pila de efectos (ramas que leen la misma
  entrada); **«Fuga de luz»** es una transición más. El bloque `light-leak` del catálogo no sirve: es un
  WebGL que fotografía HTML como textura y no puede pasar de un video a otro.
- **La imagen sigue la música** (`ritmo` en `geeper.json`). El render y la vista previa detectan los pulsos
  (con caché, en CPU) y se los pasan al compilador: los marcadores de «Alinear cortes» pueden quedar
  viejos al cambiar de canción. Sólo se mueve el plano visual, en su contenedor `#ritmo`.
- No se sube `VERSION_COMPILADOR`: un proyecto sin las opciones nuevas compila el mismo HTML.

## 46. Efectos animados como hojas de cuadros (2026-12-10)

De PixelFX no se trae el motor: se exportan 24 efectos una vez (`efectos-animados/`, 7,6 MB, MIT) y el
compilador salta de cuadro con `tl.set`, así que vista previa y render pintan lo mismo. 15 cuadros por
segundo y menos tonos para bajar de 50 MB a 7,6. Van con mezcla `screen`: lo oscuro (humo, troncos) casi no
se ve sobre fondos claros.

## 47. Planos de lanzamiento: una capa del compilador (2026-12-10)

Seis planos (`planos` en `geeper.json`) que se dibujan en HTML/GSAP a pantalla completa, bajo la marca y los
subtítulos: la voz sigue. No se prerrenderizan, así que «En vivo» es lo que sale. Sólo se ve lo que la
persona escribió; los ejemplos viven en la pantalla de elegir, marcados. Las cifras de «Barras» son suyas.

## 48. Escenas 3D «Juego antiguo» y videos que explican (2026-12-10, `PLAN-3D-ESTILOS.md`)

**E1, aspecto.** `acabado: "retro"` es distinto de `estilo` (el material) y se aplica *después* de armar la
plantilla (`py/blender/retro.py`), así ninguna plantilla tiene su versión aparte: caras planas, texturas de
64 px sin suavizar, el 25 % de la resolución y un temblor con Geometry Nodes que ajusta los vértices a una
rejilla del mundo (se queda en el `.blend`). Los 48 colores con tramado y la ampliación sin suavizar los
pone ffmpeg, así el video final mide lo mismo que siempre; con `-tune animation` y CRF 18 el tramado
sobrevive a H.264. Con fondo transparente sólo se amplía. Las letras tienen un mínimo de 14 px del cuadro
chico, y en las barras los nombres largos se abrevian a 3 letras. Con `normal`, ffmpeg recibe exactamente
los mismos argumentos que antes.

**E2, mapache y patio.** «Mapache» es un personaje propio hecho con código (no se usa three.js ni el de la
captura): pelo del color del personaje, traje del color de detalle, y las mismas partes que mueve `animar`.
`escenario: "patio"` (por defecto `liso`) pone pasto, cerca y cielo; sólo con el personaje y fondo «Color».

**E3, explicar por puntos.** `puntos` (hasta 6) sale en un cartel y se resalta el que se dice
(`src/lib/escenas3d-frases.ts`). Con Kokoro se sintetiza frase por frase y se unen con 0,25 s, así los
tiempos son exactos; en una grabación, las frases son los tramos entre silencios de la boca. Cada punto
empieza en la primera frase libre que comparte una palabra con él (un saludo no corre todo); si ninguna, en
orden. Hay una pose por frase sin repetir la anterior. Sin `puntos`, el personaje se anima como antes.

**E4, «Por dentro».** De 2 a 5 capas escritas por la persona (`py/blender/capas3d.py`); la interfaz dice que es
un esquema, nada se inventa. Dos formas: discos que se separan, o un objeto de Sculta cortado por la mitad.
En el objeto se pinta **toda** la mitad de atrás por bandas y no sólo la cara del corte: casi todos son
huecos (taza, trofeo) y la cara de corte es un filo.

**E5, ambiente.** `ambiente` (atardecer, noche, niebla, lluvia) sólo en título, personaje, producto y objeto
(`py/blender/ambiente.py`); el resplandor y la viñeta, con ffmpeg y nunca sobre fondo transparente. La niebla
son planos translúcidos: el volumen doblaba el tiempo por cuadro (0,77 s → 1,59 s). Con niebla se ocultan los
planos que sólo atrapan la sombra, que cortaban la bruma con una línea recta. La lluvia da vueltas enteras en
la duración (bucle sin salto) con claves lineales: `clave(..., "CONSTANT")` no respeta la interpolación.

**Tiempos medidos en CPU** (32 hilos, producto de 3 s, calidad Rápida a 16 muestras; la tarjeta no se probó).
Normal a 1080×1920: unos 8,4 s por cuadro (~12 min). «Juego antiguo»: 75 s en total, unas 10 veces menos.
Ambientes, comparados entre sí al 25 %: estudio 48 s, atardecer 47 s, noche 56 s, lluvia 54 s, niebla 76 s;
por eso `minutosEstimados` multiplica la niebla por 1,6.

## 49. Claude con la suscripción de la persona, y traducir sin salir de la PC

Decisión del dueño (2026-12-10).

- **Traducir en «Automático» es local.** Los subtítulos ya no pasan por Nemotron.
- **Claude como opción para escribir**, sólo si la persona lo elige y sólo en tareas que admiten internet
  (`src/servicios/claude-texto.ts`). Se llama al Claude Code oficial instalado, con la sesión que la persona inició
  en él (`claude auth login`), sin herramientas ni su configuración, y sin claves de API (no hay cobro por
  uso). Geeper no ofrece su propio inicio de sesión ni toca credenciales: Anthropic no permite a terceros
  ofrecer el login de claude.ai ni intermediar sus credenciales
  (code.claude.com/docs/en/legal-and-compliance). La excepción que permiten es que cada persona use Claude
  Code sin modificar con su propia suscripción; si Geeper se distribuye a más gente, conviene confirmarlo
  con Anthropic.

## 50. Pilas y «Tu pantalla en un aparato» (2026-12-10, `PLAN-VISUALES.md` fase 3)

- **Pilas** es un tipo más del gráfico, no una plantilla: comparte disposición, rótulos y conteo con las
  barras. Cada pieza vale un número redondo (`valorPorPieza`, hasta 24 piezas en la pila más alta) y la
  última puede ser una parte, así la altura es exacta. La cifra escrita es siempre la de la persona.
- Los billetes son bloques lisos con una faja: no imitan ninguna moneda real.
- Los aparatos (teléfono, reloj, portátil) se modelan con código, genéricos y sin marcas
  (`py/blender/aparatos3d.py`). La captura o el video se muestra con emisión, sin que la luz cambie sus
  colores; se recorta para llenar la pantalla si la proporción difiere poco (≤ 30 %) y si no, se ve entera.
- El video va como textura de película y se repite, sin sonido. Se acepta hasta 100 MB.

## 51. Escenas con física: dominó, torre y frasco (2026-12-10, `PLAN-VISUALES.md` fase 6)

- Cuerpos rígidos de Blender con pasos fijos, simulados una vez al armar la escena y pasados a fotogramas
  clave (`py/blender/fisica3d.py`): dos corridas dan las mismas posiciones, un render cortado se retoma y
  el `.blend` se abre sin volver a simular.
- La física no decide el mensaje ni las cifras: el texto final aparece aparte, por encima de las piezas, y
  el frasco suelta exactamente tantas bolitas como el porcentaje (0 a 100), con el número escrito.
- Topes: 22 fichas, 100 bolitas y 15 s de simulación (después las piezas quedan quietas).
- La bola de la torre la mueve la animación, no la física, para que el golpe sea siempre igual.

## 52. Atardecer retro, onda de la voz y dos aspectos (2026-12-10, `PLAN-VISUALES.md` fase 7)

- «Atardecer retro» es un fondo 3D más (`py/blender/atardecer3d.py`).
- La **onda de la voz** es una capa del compilador (`onda` en `geeper.json`, opcional). El bloque
  `waveform` del catálogo de Hyperframes se descartó: es un sombreador WebGL de adorno que no sigue el
  audio. El volumen sale de una mezcla aparte con sólo la voz (`onda.ts`), y la figura es un SVG que se
  desliza con un solo movimiento: igual en la vista previa y en el render.
- «Tinta» usa efectos que ya había; «Papel recortado» suma el efecto `posterizar`. Hechos desde cero.

## 53. Webs: se elige de un catálogo, la IA no escribe código (2026-12-10, `PLAN-WEBS.md`)

- **`web.json` es la fuente de verdad** y `src/lib/webs/compilar.ts` lo convierte en HTML, CSS y un poco de
  JavaScript. La persona (y más adelante la IA) elige secciones, variantes y estilo, y escribe textos
  cortos. El código libre de un modelo local sale irregular y se rompe en el teléfono.
- **Sin GSAP en las webs generadas:** su licencia gratuita limita las herramientas que crean animaciones sin
  código. El movimiento es CSS, `IntersectionObserver` y un `scroll`, con `prefers-reduced-motion`.
- **La vista previa es una sola página** (`/api/webs/<id>/vista`) con letras e imágenes dentro y `sandbox`
  en la cabecera. `/api/archivos` no sirve nada de `webs/`.
- Sin cambios en Prisma: `<datos>/webs/<id>/`, como las invitaciones.

## 54. «Desde una carpeta»: Claude Code encerrado (2026-12-10, `PLAN-CARPETA-BRAG.md`)

- Se trabaja sobre una **copia filtrada por lista de permitidos** (código, textos, imágenes, audio, video y
  letras); nunca claves, bases de datos, volcados, hojas de cálculo, PDF ni enlaces. Se borra al terminar.
- Claude se abre con `--safe-mode --restricted --strict-mcp-config`, sin permisos sueltos: sus herramientas
  de archivos no salen de la carpeta de trabajo y los programas sólo corren dentro de la **caja de Claude
  Code** (`bwrap` + `socat`): sin internet, sin la carpeta personal ni `/mnt`. Si la caja no arranca, no se
  hace el video. Se descartó encerrar todo Claude con `bwrap`: sus programas podrían leer la sesión y salir a
  internet. Comprobado con Haiku (Claude Code 2.1.330).
- Las instrucciones de `brag-slim` se pasan como texto, porque en ese modo no se cargan complementos.
- **No se reintenta, pausa ni relanza**: gasta la suscripción. Sólo se pide desde la PC (ni la web ni la VPN).
- Límite conocido: lo que Claude lee de la copia llega a Anthropic, y el filtro de claves escritas dentro del
  código sólo reconoce los formatos más comunes.
- Sólo en Linux. El resultado no es un proyecto editable de «Mis videos»; se decide con la segunda parte.

**Carpetas grandes (2026-12-10).** El tope de la copia no rechaza la carpeta: quedan fuera las pruebas y,
hasta 8.000 archivos y 600 MB, se copia primero la raíz, luego medios, pantallas y estilos, código y textos.

**Comandos permitidos (2026-12-10).** `--allowedTools Bash`: sin él, la caja no aprueba sola los comandos
encadenados y el video nunca se arma (visto en la primera prueba real). Todos siguen encerrados; probado.


## 55. «Mi negocio» como cerebro de marca (2026-12-10, `PLAN-CEREBRO.md`)

- **Un estilo por negocio.** El primero conserva `mi-negocio`; los demás, `mi-negocio-<id>`. La `plantilla`
  de cada video dice de qué negocio es, y de ahí salen sus datos, no del que esté en uso. Los videos hechos
  antes quedan en `mi-negocio`: no se adivina a cuál pertenecían.
- **Lo guardado vive en `<GEEPER_DATA>/memoria/<idNegocio>.json`**, no en `negocios.json`: la web y el
  navegador copian el perfil, y esto no debe salir de la PC por ese camino. Entra en el respaldo diario.
- **Qué sale a la nube.** Los datos, la forma de hablar y lo que diferencia al negocio son para publicarse, así
  que acompañan a los pedidos que ya podían ir a Nemotron (§38), con la casilla «Uso los datos de …» para
  quitarlos. Los textos pegados en «Cómo hablas» y las «Palabras que se escriben así» no salen nunca.
- **Sin sumar** a clips de otra persona ni a videos de un producto de Dimerso con ficha. En una campaña manda
  el negocio que se llama como la marca; si ninguno coincide, no se suma nada.
- **El segundo color** está en el perfil (`colores.secundario`), junto al principal.

## 56. ArtCraft genera con Geeper, no con su nube (2026-12-14)

El dueño pidió ArtCraft a costo cero con Geeper de motor. ArtCraft trae un ajuste propio para hablarle a
un servidor local, así que Geeper atiende su API en esta PC (`src/servicios/artcraft-motor/`).

- **Puerto 12345, dentro de la web de Geeper.** Es el único `http://localhost` que la política de
  contenido de ArtCraft acepta. La puerta vive en el proceso de Next (se abre al arrancar si ArtCraft
  está instalada, y al abrirla desde Media): sin otro proceso que cuidar. Sólo escucha en esta PC y
  revisa Host y Origin. `GEEPER_ARTCRAFT_SIN_PUERTA=1` no la abre al arrancar.
- **Cada pedido es un trabajo «artcraft.generar»** de la cola: respeta el turno de la tarjeta, se ve en
  Trabajos y, si la PC se reinicia, queda «interrumpido» y ArtCraft lo muestra como fallido (no se
  reintenta solo).
- **Los modelos llevan nombres de ArtCraft.** Cada pantalla elige un id fijo de su nube (`nano_banana_pro`,
  `gpt_image_1p5`, `seedance_2p0`, `flux_2_lora_angles`) y el nombre del selector viene dentro del
  programa. Esos ids se atienden con los modelos locales; el motor de verdad se dice donde sí se puede
  (la lista de tareas, el visor: «Modelo: Wan 2.2 rápido · Proveedor: Geeper», las descripciones de
  video y la tarjeta de Media). Los demás modelos de la nube salen apagados.
- **Lo que se toca en el equipo** (`perfil.ts`): `~/Artcraft/settings/env_configs.json` (se guarda el
  anterior como `.antes-de-geeper`), la cookie de sesión local en `~/.cache/ai.artcraft.app/.cookies`
  (sólo se suma), y un texto de la política de contenido en la copia que instaló Geeper, cambiado por
  otro del mismo largo para que deje reproducir videos de `localhost:12345`. El original queda en
  `artcraft.original`; `GEEPER_ARTCRAFT_SIN_PERMISO=1` no lo toca. **Para volver a la nube de ArtCraft:**
  borrar `env_configs.json` (o restaurar el respaldo) y copiar `artcraft.original` sobre `artcraft`.
- **Alternativa descartada por ahora:** un fork de ArtCraft compilado en CI con la política cambiada
  (lo que sugirió la segunda opinión de Nemotron). Es más limpio que cambiar el texto, pero obliga a
  mantener una compilación propia en cada versión.
- **Sólo imágenes, videos y audios** reconocidos por sus bytes se guardan y se sirven, con tipo fijo y
  `nosniff`. Por eso todavía no se guardan proyectos (JSON) ni modelos 3D subidos.
- **No se instala el decodificador de video** por el usuario: pide `sudo`. Media muestra el comando.

**Biblioteca 3D y audio (2026-12-14, después).** La escena 3D lista como «Destacados» los objetos de Sculta y
los modelos de Poly Haven; cada uno se baja la primera vez que se usa y se guarda con un token fijo (md5 de
fuente e id), así que el mismo modelo nunca se baja dos veces. Los GLB que sube la persona se guardan como
los demás medios (se reconocen por sus bytes; se sirven como `model/gltf-binary`, nada ejecutable). Guardar la
escena no se ofrece: ArtCraft la reabre con `cdn-2.fakeyou.com` + la ruta, fijo en el programa. Audio:
«Suno Music» se atiende con ACE-Step y «Seed Audio» con Kokoro; lo demás de su nube se lista apagado.


## 57. ChatGPT con la suscripción de la persona (2026-12-14)

Pedido del dueño: lo mismo que §49, pero con ChatGPT, en todo Geeper y en ShadyAI.

- **Por el Codex CLI oficial de OpenAI** (`src/servicios/chatgpt-texto.ts`), con la sesión que la persona inició
  con «Sign in with ChatGPT» (`codex login`). Geeper no ofrece su propio inicio de sesión ni lee
  `~/.codex/auth.json`. Se quitan `OPENAI_API_KEY` y `CODEX_API_KEY` del entorno: nunca cobra por uso. Sólo
  aparece si `codex login status` dice ChatGPT (con clave de API no se ofrece). `GEEPER_CHATGPT=0` lo apaga.
- **Los modelos salen del catálogo del propio Codex** (`codex debug models`, los visibles), no del código:
  cambian seguido. «ChatGPT: el que Codex usa por defecto» va primero.
- **Para escribir** (todas las tareas de texto que admiten internet y la charla de ShadyAI): `codex exec` con
  `--ignore-user-config` (sin los conectores ni el modelo de la persona), `--ephemeral`, sandbox de sólo
  lectura, sin terminal, navegador, control de pantalla, apps, complementos, memorias ni búsqueda web, desde
  una carpeta temporal vacía. Si falla, sigue la IA local.
- **Asistente de programas:** Codex con sólo el servidor MCP del programa abierto (en `-c mcp_servers…`,
  porque Codex no lee el `mcp.json`) y sin terminal. Las vueltas siguen la misma conversación con
  `codex exec resume <hilo>`.
- **ShadyAI «Cambiar un repo»:** Codex con terminal, escribiendo sólo en la copia aparte y sin red (sandbox
  `workspace-write`): no puede subir nada. No hace commit (el gitdir de la copia queda fuera de lo que puede
  escribir); ShadyAI guarda sus cambios al integrar. A diferencia de Claude Code, Codex no tiene una lista de
  archivos prohibidos: puede *leer* fuera de la copia, así que lo de no leer secretos va en sus instrucciones.
- OpenAI permite usar Codex con la cuenta de ChatGPT de cada persona; si Geeper se distribuye a más gente,
  conviene revisar sus términos.

## 58. «Cuéntanos»: el público ayuda a mejorar Geeper (2026-12-14, `PLAN-OPINIONES.md`, `OPINIONES.md`)

- **El motor llama al relevo, no el navegador.** Sirve igual en el escritorio y en la web, sin CORS, y el
  service worker no estorba. El relevo no manda cabeceras CORS.
- **El relevo es otro proyecto de Vercel** (`geeper-buzon`, carpeta `buzon/`), no una función en
  `geeper.vercel.app`, cuyo `/api` es del motor (`docs/WEB.md` «Seguridad»). `buzon/src/manejar.ts` no
  depende de Vercel: si Geeper pasa a cobrarse (Hobby es sólo para uso no comercial), se muda tal cual.
- **Buzón privado primero.** Lo que escribe la gente nunca llega tal cual al repo público. Publicar una idea
  nueva y aprobarla es del dueño; lo automático sólo clasifica, junta, cuenta y sincroniza estados.
- **El texto del público es dato, nunca instrucción.** El agente que programa lee sólo el issue público
  aprobado. El triaje lo pasa a kev (en la PC) y a `gh` por stdin, nunca en argumentos; el resumen no lo copia.
- **Sin tabla nueva en Prisma:** la cola es `<datos>/opiniones.json` (la cubre el respaldo). Sin dependencias.
- **Sin capturas de pantalla** (pueden mostrar el contenido de la persona). **Conteos de uso apagados** y sin
  hacer hasta el «sí» del dueño.
- Después de la revisión de seguridad: el relevo cuenta por `x-real-ip` y por instalación (en minúsculas);
  «Lo pidieron N» es una orientación y no sube más de 20 por vuelta sin `--sin-tope`; el triaje sólo escribe
  en issues públicos con `idea`, `bug` o `area:*` y se niega a correr si el buzón no es privado.
- 2026-12-15, archivo adjunto y plan (pedido del dueño): se puede subir un archivo de texto con el mensaje; sale
  limpio pero **las rutas del código de Geeper pasan** (un plan sin ellas no sirve; las personales se siguen
  tapando). Un mensaje con archivo nunca se junta solo. El plan de implementación lo escribe el agente en el
  issue público con `buzon.ts publicar`, que se niega a publicar datos del público, frases copiadas o un plan
  incompleto; el dueño lo aprueba junto con la idea y `/opiniones hacer` lo sigue. Sólo texto: PDF y Word
  pedirían una dependencia nueva.

## 59. Pantallas quietas al cargar y con datos difíciles (2026-12-14, skills `fix-layout-shift` y `break-ui`)

- **Cada pantalla recuerda su última respuesta** (`src/lib/recuerdo.ts`, `useSondeo(..., { recordar: true })`):
  en la segunda visita se pinta ya con forma y luego se actualiza. Se guarda en el `localStorage` del navegador
  (tope de 200 000 letras por respuesta); son datos de la propia persona y en su propio equipo. Se usa sólo en
  las pantallas de lectura que vuelven a pedirse sin parar, no en formularios.
- **El aviso «el motor está apagado» se decide antes de pintar** (`SCRIPT_MOTOR` en `src/lib/panel.ts`, mismo
  patrón que el panel plegado): el último estado conocido queda en `localStorage`, y el aviso tiene su lugar desde
  el primer cuadro.
- **Una pantalla espera a todo lo que va arriba de lo que se puede tocar** (portada: «Tu semana» y el aviso del
  estudio; video: el asistente) en vez de pintar por partes. Las piezas se piden a la vez, no una tras otra.
- **Textos y números largos**: `overflow-wrap: break-word` en todo y `min-width: 0` en las celdas de grilla;
  las iniciales salen de grafemas (`inicial()` en `comun.tsx`); los tiempos de 48 h o más se dicen en días.
- **Para volver a medir** (siempre sobre una copia, nunca con `~/geeper-data`): `scripts/ui/saltos.ts` (saltos
  con red lenta, 390 y 1440 px, videos), `scripts/ui/datos-extremos.ts extremo|vacio|uno|mil|demo` y
  `scripts/ui/romper.ts` (busca desbordes a 320, 390 y 1440 px).

## 60. Elegir el modelo de las imágenes y de la voz (2026-12-14)

Pedido del dueño: «más modelos de imágenes y voz para poder elegir, para una plataforma de primera calidad».

- **Todo pasa por Wan2GP**, que ya está instalado: ningún entorno nuevo ni dependencia nueva. Cada modelo baja sus
  pesos la primera vez que se usa (se avisa en la lista).
- **Imágenes** (`src/lib/modelos-imagen.ts`): «Automático» sigue siendo Z-Image Turbo dentro de MPT. Si se elige
  otro modelo, MPT arma el video como siempre y después `repintarEscenas` (`src/servicios/repintar.ts`) vuelve a dibujar
  las escenas de MPT en un solo lote. Sólo pisa una escena si sigue con la imagen de MPT, y si el lote falla quedan
  las de MPT. Las escenas repintadas se marcan con `regenerar.repintada` y siguen contando como «de la fábrica»
  para animar y para la cámara 3D (`src/lib/fabrica.ts`). La misma elección vale para «Imagen nueva» de una escena.
- **Voz** (`src/lib/voces-estudio.ts`): se suma el motor `wan2gp` a `Voz.motor` (cambio de esquema, sólo suma). Hay
  voces de estudio con nombre (ZONOS3) y dos formas de decir el guion con una voz guardada: Chatterbox («más
  expresiva») y Qwen3-TTS («más fiel a la muestra»). La voz se elige al crear el video y se rehace escena por
  escena (ZONOS3 tiene un tope de 60 s), adelantando todas las escenas en un solo lote. Las muestras para escuchar
  se crean bajo pedido (trabajo `voz.muestras`).
- **Excluidos por licencia** (fichas de Hugging Face, 2026-12-14): Qwen Image 2.1 (qwen-research), FLUX 3 Klein,
  FLUX.2 Klein 9B y Dev (no comerciales), Krea 2 (sin licencia clara), IndexTTS 2.5 («other»), OmniVoice (sin
  licencia clara). Qwen3-TTS CustomVoice no tiene voces en español: sólo se usa la versión Base, que clona.

## 61. Instalar la última versión del catálogo firmado y quitar fondos en CPU (2026-12-14)

- **«Instalar» en Media baja la última versión estable del catálogo del ArtCraft Launcher** cuando es más nueva
  que la fijada en `craft-web.ts` y tiene compilación web (`versionParaInstalar`). Se confía en el catálogo sólo
  si su firma Ed25519 cuadra con la clave fijada en `catalogo-launcher.ts`; cada archivo se sigue comprobando con
  el `SHA256SUMS.txt` de su release. Si cambian la clave, el catálogo deja de usarse y vuelven las versiones
  fijadas: hay que poner la nueva clave a mano tras revisarla.
- **Quitar el fondo corre en el procesador, no en la tarjeta**: BiRefNet lite (ONNX, MIT) con onnxruntime de
  CPU tarda 11-15 s por imagen y no compite con la cola de GPU (PC inestable con la tarjeta). Pico de ~7 GB de
  RAM: por eso va en la fila del motor `voz` (uno a la vez) y con `enable_cpu_mem_arena = False`.
- **Carpetas y etiquetas de ArtCraft en un JSON** (`<datos>/_artcraft/organizar.json`), no en Prisma: son de
  ArtCraft, nadie más las lee y así no se toca el esquema.


## 62. Las herramientas de ArtCraft, también dentro de Geeper (2026-12-15)

Ángulos (`/angulos`), Tablero de ideas (`/tablero`), Quitar el fondo (`/fondo`) y Fotos de un video
(`/fotos-de-video`) son páginas propias de Geeper; ya no hace falta abrir ArtCraft para usarlas.

- **Un solo motor y una sola biblioteca.** Usan los mismos trabajos que ArtCraft (`artcraft.generar`,
  `artcraft.fondo`) y guardan en `<datos>/_artcraft/medios`, así que lo hecho en una aparece en la otra. El
  pedido lleva `herramienta` para que cada página muestre sólo lo suyo (`src/servicios/estudio-imagenes.ts`).
- **Ángulos** usa Qwen Edit con una sola imagen. **El tablero** usa Qwen Edit con hasta 3 imágenes, o
  Z-Image sin ninguna; sus notas se suman al pedido como «Ideas». Con Wan2GP instalado, el modelo que falte se
  baja la primera vez.
- **Los tableros** se guardan en `<datos>/_artcraft/tableros.json`, de a un cambio por vez. Si el archivo se
  rompe, se aparta como `.roto-<hora>` en vez de pisarlo.
- **Fotos de un video** saca los cuadros en el navegador (canvas), sin la tarjeta ni el worker, y sólo sube
  las fotos que se guardan.
- Las subidas a `/api/biblioteca` (hasta 40 MB) están en la lista de subidas de `src/proxy.ts`.
- Avnac («Diseñar una portada») sigue abriéndose como programa aparte.

## 63. Sin aviso de «guarda antes» al usar la tarjeta de video; Media con íconos oficiales y a todo el ancho (2026-12-15)

- **El aviso «Esto usa toda la tarjeta de video… guarda antes lo que tengas abierto» y su casilla «Ya guardé lo
  que tenía abierto» se quitaron de todas las pantallas** a pedido del dueño. Ninguna acción espera a que se
  marque nada. `useGuardeAntes` y `AvisoTarjeta` (src/components/comun.tsx) quedan para el texto propio de
  cada acción; `tests/aviso-tarjeta.test.ts` cuida que el aviso no vuelva. Volver atrás: recuperar esa parte de
  `comun.tsx` y sus pruebas del commit anterior a este cambio.
- **Media muestra el ícono oficial de cada app**, como el ArtCraft Launcher: los de la Craft App Suite salen del
  catálogo firmado (`icon_url`, sólo de getartcraft.com, e `icon_sha256`); ArtCraft y Avnac Studio van fijos a
  un commit de su repo. Se bajan una vez, se comprueba la huella y quedan en `<datos>/iconos-apps/`
  (src/lib/iconos-apps.ts). Esto reemplaza la decisión anterior de no usar sus íconos. Los nombres se muestran
  sin «Craft» («Photo», «Anything»).
- **La página usa todo el ancho** (sin la columna de 1.280 px) y las listas de tarjetas y miniaturas se reparten
  solas (`.rejilla-tarjetas`, `.rejilla-miniaturas`, `.rejilla-mini` en globals.css). El panel de la izquierda
  pasa a 14,5 rem, los nombres largos bajan de línea y la página no tiene barra de desplazamiento horizontal.

## 64. Magnitude para los modelos que no caben en la tarjeta (2026-12-15)

**Qué:** [Magnitude](https://github.com/magnitudedev/magnitude) (Apache-2.0) es un motor de IA local que reparte los
modelos MoE grandes entre la tarjeta, la RAM y el SSD: los expertos que no caben se leen del disco en cada palabra,
con prefetch, kernels ajustados a la tarjeta en la primera carga y un borrador para la decodificación especulativa.
Da una API compatible con OpenAI en `127.0.0.1:10100/inference/v1`.

**Decisión:** se suma como un motor más, sin reemplazar a basalt (`src/servicios/magnitude-local.ts`):

- **Modelo elegido** `magnitude:<id>` o `magnitude:auto` (el más capaz que haya) en el selector de cada tarea.
- **Automático:** en una PC sin basalt (la app de escritorio en Windows o Mac) los pedidos largos van al Magnitude de
  la persona si lo tiene abierto o instalado. En la PC del estudio basalt sigue primero: Qwen4 a 160-220 tok/s es
  mucho más rápido que un modelo de 180B leído del SSD, y Geeper pide sobre todo JSON corto.
- Si Geeper abre el servicio, lo cierra al terminar (como basalt y llama.cpp, con el candado de GPU de quien llama).
  Uno que abrió la persona se usa tal cual y no se cierra. `GEEPER_MAGNITUDE=0` lo apaga.

**Por qué no en Windows en la PC del estudio:** el dueño pidió tenerlo donde corre todo (WSL). Los modelos van en el
disco de Linux (`~/ia-modelos`, dentro del NVMe C:), no en `/mnt/c` ni `/mnt/e`, que desde WSL se leen a ~300 MB/s.

**Modelos:** sólo Qwen3.8 Flash Next 180B-A6B (UD-Q4_K_XL, 105 GB, copiado del archivo en F:). GLM-5.3 Flash
(18B activos, 186 GB) y DeepSeek V4.1 Flash (552B, 467 GB, versión 1017 ya reemplazada) leerían demasiado del SSD por
palabra con 16 GB de VRAM y 40 GB de RAM en WSL: siguen archivados.

**Costo:** US$0, nada sale de la PC. La primera carga de cada modelo ajusta los kernels en la tarjeta.

**Medido con la tarjeta (2026-12-15):** primera carga ~5 min; después ~5,5 tok/s con el pedido incluido (Magnitude
estimaba ~14), con respuestas correctas en texto y JSON. Por eso queda para lo que basalt no puede (pedidos enormes o
«lo más capaz»), no para el trabajo de todos los días. Recién abierto, `/inference/v1/models` sale vacío 1-3 min
(sólo lista lo que entra); Geeper espera hasta 5 min y le da 2 min para cerrar.

## 65. Wan2GP v21.31, SageGP, Vidu S3 y las listas de modelos por uso y eficiencia (2026-12-15)

- **Wan2GP pasa a v21.31** (`34499591`, 2026-12-15), no a la v20.10: Ideogram 4.6, Magi 2 y Vidu S3 llegaron en la
  v21. El botón de Sistema dice «Actualizar» cuando el commit instalado no es el fijado (`wan2gpDesactualizado`) y el
  doctor lo avisa. Con un checkout de git, la actualización deshace los parches de Geeper (sólo si el cambio local
  es exactamente un parche; otro cambio la frena), cambia de versión y los vuelve a aplicar. Dependencia nueva:
  `py3langid`.
- **SageGP 1.0.6** (Sage Attention 2.2 con núcleos para RTX 50) se instala en el venv de Wan2GP junto con
  FlashAttention, con la rueda oficial (torch ≥ 2.10, CUDA 13). Si no carga, se desinstala y la instalación sigue.
- **Nuevos:** imágenes Ideogram 4.6 (diseño, letras) y Z-Image NitroFusion2 (2 pasos); Qwen Image 2.1 pasa a la
  versión DWD, más rápida. Presentador «Alta definición 1080p» con Vidu S3 Avatar. «Rehacer la toma» → «Cambiar con
  palabras» con Vidu S3 Editing: edita con una instrucción (la IA local la pasa al inglés) y conserva cada
  movimiento, así que sirve en escenas que siguen a su voz.
- **Magi 2 se ve pero no se puede elegir ni se baja** si el equipo tiene menos de 96 GB de RAM (`cabeEnRam`): sus
  pesos NVFP4 ocupan ~57 GB y WSL tiene 39 GB. Subir la memoria de WSL es decisión del dueño.
- **Todas las listas de modelos van por para qué sirven y, dentro de cada grupo, del más eficiente al menos** (pedido
  del dueño): imágenes (`CATEGORIAS_IMAGEN`), animar (`CATEGORIAS_VIDEO`), presentador (`CATEGORIAS_HABLAR`), voces
  (`CATEGORIAS_VOZ`) y texto (`agruparTexto`: rápidos, capaces, sin censura). Los tiempos son estimados por tamaño de
  modelo, sin medir en la tarjeta; al medirlos, se corrigen en esos catálogos.

## 66. «Configuración» de todo Geeper y «Apps» en el menú (2026-12-15)

**Qué:** el menú tiene «Apps» (arriba, con Inicio y Mis videos: las aplicaciones y las letras que antes eran «Mis
archivos») y «Configuración» (al pie, junto a «Cuéntanos»). Configuración es de todo Geeper, en una página propia con
el formato del ArtCraft Launcher: General (modo avanzado, el botón del asistente, Cuéntanos y tus opiniones),
Inteligencia artificial (qué modelo usa cada cosa, la IA de Geeper y bajar los modelos), y las secciones de las apps
(Apps, Actualizaciones, Apariencia, Almacenamiento, Fuentes y Avanzado). Almacenamiento suma «Liberar espacio» de los
videos. El engranaje de Apps lleva a `/configuracion?seccion=apps`.

**Por qué:** el dueño pidió que la configuración fuera de todo Geeper y que las apps tuvieran su propia entrada. Se
reutilizan las piezas que ya estaban en Sistema (IA, modelos, espacio, opiniones); Sistema sigue siendo la revisión
del equipo. Los ajustes siguen en el mismo lugar (localStorage y la base): nada se migra.

## 67. Los programas instalados se abren dentro de Geeper (2026-12-15)

> La parte técnica (Broadway) la reemplaza la §85: sólo servía para programas GTK.

**Pedido:** ArtCraft, Avnac Studio, Craft Anything, AniCraft y cualquier programa de escritorio que se sume se
abren dentro de Geeper. Otra ventana, sólo si la persona lo elige (Configuración → Apps → «Dónde se abren las
apps», o «Abrir en su propia ventana» en la barra o en el menú ⋯ de la app).

**Decisión:** en Linux, Broadway de GTK 3 (`broadwayd`, del paquete `libgtk-3-bin`): todos estos programas son
GTK (WebKitGTK con Tauri o Wails), así que dibujan su ventana como una página web. `src/lib/ventana-integrada.ts`
arranca un `broadwayd` por programa (pantallas :40–:79, sólo en 127.0.0.1, puerto libre), lanza el programa con
`GDK_BACKEND=broadway` y sin `DISPLAY`/`WAYLAND_DISPLAY`, y `/media/<app>` lo muestra en un marco. Al cerrarse el
programa se apaga su Broadway. El asistente de los programas también lo muestra al lado del chat. No usa la
tarjeta (WebKit dibuja por software). Probado con Avnac Studio 0.4.1.

**Descartado:** xpra o VNC con noVNC (dependencias nuevas y no están en la PC); copiar la interfaz de cada
programa a una página propia (no escala a «cualquiera que se sume»).

**Límites:**
- Windows y macOS no tienen Broadway: ahí se abren en su ventana y la pantalla lo dice.
- Programas que no son GTK (Blender, apps Qt) siguen en su ventana.
- Sólo se ve desde la misma computadora: la vista escucha en 127.0.0.1, así que desde la web, la Mac o el teléfono
  se avisa en vez de mostrarla.
- El programa llena el marco solo: se lanza cuando la página ya se conectó a su Broadway (si arranca antes, GTK no
  sabe el tamaño y queda en 600×600), y la vista mueve el marco 1 px unas veces al abrir para que Broadway le
  pase el tamaño. Conserva su barra de título.
- Si falta `broadwayd`, se abre en su ventana y Apps dice el comando para instalarlo.

## 68. «Actualizar Geeper» desde el repo, con un botón (2026-12-15)

**Pedido:** si se suben cambios, que salga un botón que actualice todo Geeper a lo último del repo.

**Decisión:** en Geeper en vivo (copia de git), `git merge` de la rama remota que sigue la carpeta, no
`pull --rebase` ni `reset`: aquí casi siempre hay commits sin subir, y juntar no reescribe nada. Ante un choque
se deshace (`merge --abort`) y no queda la carpeta a medias. `pnpm install` sólo si cambian las dependencias, y
el reinicio completo sólo si cambia algo que se lee al arrancar, nunca con una tarea corriendo. Detalle en
`docs/EN-VIVO.md`. La app instalada sigue con su actualización propia (electron-updater).

## 69. Uso personal: lo mejor del mercado, también con licencia no comercial (2026-12-15)

Regla del dueño: «nada es de uso comercial en Geeper, todo es para uso propio local y Geeper es open source».
Cambia lo que §60 excluía por licencia.

- **Se ofrecen los modelos de licencia no comercial o propia** con la licencia anotada como «uso personal: …»
  (`MODELOS.md`, columna «¿Comercial?»). `usoComercial()` la cuenta como «no»: el QC avisa y sólo bloquea si un
  proyecto se marca de uso comercial, así que quien use el código abierto para vender queda avisado.
- **Sumados:** imágenes Krea 2 Turbo, FLUX 3 Klein, Qwen Image 2.1 Turbo 7B y FLUX.2 Klein 9B; voz IndexTTS 2.5
  (español e inglés), Fish Audio Drama 3, OmniVoice y MOSS-TTS 1.5; animar con LTX-2.5 destilado NVFP4 (reemplaza
  a LTX-2.3 Q4 en la misma opción `ltx2`); presentador con LongCat Avatar 1.6 (calidad «Más natural»). Todos
  validados con `wgp.py --dry-run`; sin probar con la tarjeta.
- **Bajar todo de una vez** (Sistema → «Modelos de IA», trabajo `modelos.bajar` en la fila nueva `descargas`):
  `py/wan2gp_bajar.py` corre la descarga de `load_models` de Wan2GP con la tarjeta escondida y se detiene antes de
  cargar. Fila propia porque tarda horas y no debe frenar la voz ni los videos.
- **Wan2GP no se actualizó** (sigue en v20, f4cfc125): la copia instalada tiene un cambio local y Geeper le aplica
  parches. Se actualizó después, en §65.
- **MiniMax H3 sigue experimental** (decisión del dueño de 2026-11-21, `plan-comfyui-avatar`).

## 70. Media → Fuentes y Configuración, como el ArtCraft Launcher (2026-12-15)

- **Fuentes** es el catálogo de Google Fonts (fonts.google.com/metadata/fonts, copia de un día en
  `<datos>/letras/catalogo.json`), sólo las familias con letras latinas. «Instalar» baja los TTF de cada peso
  desde fonts.gstatic.com a `<datos>/letras/<slug>/`; desde ahí las usan los videos y las webs
  (`fuentesParaProyecto`), «Tu estilo» y la pantalla (`/api/fuentes/css`). No se copian a las fuentes del
  sistema: Geeper no toca la configuración de Windows ni de macOS.
- La vista previa de las no instaladas pide a Google sólo los caracteres del texto de prueba (`text=`): pesa
  pocos KB y sale con tildes. Se apaga en Configuración → Fuentes.
- **Configuración** (engranaje) guarda sus ajustes en el navegador. Lo que no aplica a Geeper no está: idioma,
  bandeja, iniciar con Windows, canal beta, logos y temas de ArtCraft (marca registrada) y fuentes de letras de
  terceros sin revisar. «Borrar anteriores» deja sólo la versión en uso de cada app.
- **Campana**: versiones nuevas (con «Actualizar»), instalaciones en curso o con error y lo que se acaba de
  hacer. «Instalar las actualizaciones solas» instala de a una y no reintenta sola una que falló.

## 71. Webs: «Diseñar a mano» con GrapesJS (2026-12-15)

- **Se suma, no reemplaza a la §53.** El modo guiado (catálogo + IA que sólo elige y rellena) sigue siendo la
  entrada. «Diseñar a mano» abre un editor de arrastrar y soltar (GrapesJS 0.23.9, BSD-3) para quien quiera
  mover todo a su gusto, como Elementor o Astra. La IA sigue sin escribir código: lo arma la persona.
- **Fuente de verdad:** mientras `web.json` tenga `libre: true`, el sitio sale de `diseno.json` (proyecto
  del editor + HTML y CSS exportados, `src/lib/webs/diseno.ts`). Encima del CSS del diseño va siempre la hoja
  del estilo elegido: letras, colores y movimiento son el kit global y se cambian desde el editor. «Volver al
  modo guiado» guarda el diseño en `disenos-anteriores/` (los últimos 5), fuera de `historial/`.
- **Qué entra de GrapesJS:** sólo el núcleo y `grapesjs-style-bg` (fondos con degradado). Los paneles se montan
  en la interfaz de Geeper, en español con tuteo y con nombres simples. **Telemetría apagada**
  (`telemetry: false`; por defecto manda dominio y versión a GrapesJS).
- **Qué no entra:** el Studio SDK (de pago), `grapesjs-preset-webpage` y los plugins de 2023 en inglés,
  `grapesjs-tailwind` (carga de CDN), formularios (no hay a dónde enviarlos; se usan los botones de contacto),
  código propio y `@grapesjs/webmcp` (experimental; sirve más adelante para que el asistente local edite la
  página con herramientas).
- **Seguridad:** al guardar se quitan `<script>`, atributos `on*` y enlaces `javascript:`; las imágenes se
  suben a `medios/` con nombre limpio (WebP, PNG, JPG, SVG, GIF, hasta 8 MB) y se sirven con `sandbox`.
  `/api/webs/<id>/medios` es una ruta de subida en `src/proxy.ts`.
- El editor necesita pantalla grande: en el teléfono se avisa y se sigue con el modo guiado.
- **Páginas listas** (`src/lib/webs/plantillas.ts`; en pantalla no se dicen «plantillas», que son del video): 8
  páginas completas (servicios, restaurante, producto, belleza, portafolio, evento, lanzamiento, tarjeta de
  enlaces) armadas con los datos del negocio y una recomendada según su tipo y objetivo. No inventan precios,
  opiniones ni horarios: dejan «Escribe aquí…», «Tu precio» o una foto de ejemplo, y «Publica» avisa si quedan.
- **Cuenta regresiva:** pieza con fecha y texto al terminar (`data-cuenta`, `data-fin`); en el lienzo muestra lo
  que falta, al cambiar la fecha deja los números en el HTML y en el sitio la actualiza `web.js` cada segundo.
- **`grapesjs-parser-postcss`** (BSD-3) lee el CSS en el editor: el lector del navegador pierde `background`,
  `border`, `font` o `border-radius` cuando llevan `var(--…)`, que es como el estilo de la web pasa sus colores.
- **«Pídeselo a la IA»** (`src/lib/webs/disenador-ia*.ts`, `POST /api/webs/<id>/ia`, `src/components/disenador-ia.tsx`):
  un chat debajo del lienzo. La IA no escribe la página: recibe el mapa de piezas (con la elegida y cómo se ve) y
  devuelve cambios de una lista cerrada (texto, estilo por pantalla, quitar, mover, duplicar, agregar una pieza
  o HTML simple, reemplazar, enlace, foto del negocio, página lista, estilo de la web). El servidor revisa cada
  uno (piezas que existen, CSS de una lista sin `url()` de fuera, enlaces seguros, HTML sin código y fotos sólo
  del negocio) y el editor los aplica con una foto previa para deshacer el pedido entero. Va por `pedirJson` con
  la tarea `webs` (la IA local por defecto; se puede elegir otra en Configuración), sin esperar la tarjeta.
  Probado con un modelo chico (Nemotron Lightning): se equivoca de forma («oscuro» por «nocturno», la pantalla
  que se ve, el estilo de la web por el fondo de una sección); por eso la respuesta se lee con textos libres,
  se traducen sinónimos, la pantalla vale sólo si el pedido la nombra y el estilo de la web sólo cambia si el
  pedido habla de eso. Si nada se pudo hacer, el chat lo dice en vez de repetir el «Cambié…» del modelo.
- **Dictado por voz en el chat** (`src/components/dictado.tsx`, `POST /api/dictado`, `src/lib/dictado.ts`): el
  micrófono graba en el navegador, se corta solo tras ~2 s de silencio (o al tocarlo; Esc cancela) y el texto
  lo escribe el whisper.cpp que ya usan los subtítulos, en el procesador (modelo `small`, o `medium` si es el
  único; sin cola ni candado de la tarjeta, un dictado a la vez). No se usa el reconocimiento de voz del
  navegador porque manda la voz a servidores de Google y en Electron no funciona. El texto vuelve al campo
  para revisarlo: no se envía solo. Es el mismo en todos los chats (`useDictado` + `BotonDictar` +
  `AvisoDictado`): el asistente, ShadyAI (página, flotante y «Seguir»), programas, «Pídeselo a la IA»,
  «Pedir un cambio» de los juegos y «Cuéntanos». Siempre va junto al botón de enviar y el aviso debajo.

## 72. Modelos de build.nvidia.com: FLUX 3 Klein por internet; Cosmos3 Nano listo pero sin API (2026-12-16)

- **Revisado todo build.nvidia.com** buscando lo mejor para imagen y video. Lo que vale la pena y Geeper no tenía:
  **Cosmos3 Nano** (el modelo de mundo de NVIDIA: texto o imagen a video a 720p) y la API de **FLUX 3 Klein**. El
  resto ya está en Geeper por Wan2GP (FLUX 3 Klein, Qwen Image Edit, Wan 2.2 Animate) o es más viejo que lo que
  hay (FLUX.1, SD 3.5, Qwen Image). LipSync es de acceso privado y Relighting sólo de NVIDIA AI Enterprise.
- **FLUX 3 Klein por internet** queda entre los modelos de imagen («Creativas»), sólo si hay clave de NVIDIA. No usa
  la tarjeta: sirve cuando está ocupada. Probado con la clave el 2026-12-16 (768×1360 en 6 s).
- **Cosmos3 Nano no se ofrece:** su API (`/v1/cosmos/nvidia/cosmos3-nano`) responde 404 con una clave gratis. El
  cliente (`generarCosmos`) y el camino en «Animar esta escena» (`ModeloPlano.nube`) quedan listos: sumarlo es una
  entrada en `CATALOGO_PLANO`. Correrlo en la PC pide 21–35 GB de pesos fuera de Wan2GP: no se hizo.
- **Licencia:** lo generado con la API de prueba de NVIDIA queda «uso personal» (sus términos son de evaluación).


## 73. craft.wiki como conocimiento de los asistentes; LoopCraft y StencilCraft en Media (2026-12-16)

- **Pedido del dueño:** que el asistente y los agentes elijan el programa Craft que conviene y sepan usarlo con lo
  que documenta https://craft.wiki (23 apps + la guía «Connect an AI assistant»).
- **Copia en el repo, no consulta en vivo:** `pnpm craft-wiki` baja las ~300 páginas a `docs/craft-wiki/` (Markdown,
  ~3 MB) y arma `src/lib/craft-wiki-indice.json` (~340 KB: títulos y primera frase de cada sección). Así funciona
  sin internet y en la app de escritorio. Se actualiza a mano (la skill `/novedades` lo recuerda).
- **Licencia:** el texto es CC BY-SA 4.0 y vive en su propia carpeta, con fuente y licencia en cada archivo; no se
  mezcla con el código Apache-2.0. Los nombres y logos de ArtCraft no entran en esa licencia: sólo se copió texto.
- **Quién lo usa:** el chat flotante, sin IA (`/api/asistente/programas`: si no hay botón para lo pedido, sugiere el
  programa y lo abre); «Preguntarle a la IA» (lleva la guía corta de los programas que encajan); «Abrir X con
  asistente» (la guía del programa abierto en sus instrucciones); y los agentes de Claude Code (CLAUDE.md,
  `geeper-experto`).
- **La wiki está en inglés:** la elección une el pedido en español con palabras propias por app (`PALABRAS` en
  `craft-wiki.ts`) y los textos de Media; los títulos de la wiki pesan menos.
- **LoopCraft y StencilCraft** sólo publican compilaciones nocturnas de escritorio: entran con `nocturna: true` y la
  etiqueta fijada; traen un lanzador en vez de `<app>-cli`, así que no tienen «Abrir con asistente» todavía.
  **FontCraft** no publica nada: entra con `compilar: { commit }` y en Linux con Rust «Instalar» baja ese commit y
  lo compila (`compilar-craft.ts`, `nice -n 19`, sin la tarjeta). En esta PC Rust se instaló con rustup y las
  bibliotecas de desarrollo que faltaban se abrieron sin `sudo` en `~/.local/opt/craft-deps` (`apt-get download` +
  `dpkg-deb -x`, con los `.pc` y los `.so` apuntando ahí y al sistema). En Windows y macOS, Media da el enlace al código.

## 74. Un mapa de toda la plataforma para el asistente, sus IAs y los agentes (2026-12-16)

- **Pedido del dueño:** que toda la plataforma tenga un conocimiento básico para recomendar con un enfoque holístico.
- **Una sola fuente:** `src/lib/plataforma-mapa.ts` describe cada sección del menú (qué hace, cuándo conviene, si usa
  la tarjeta, cuánto tarda) y lo que se hace dentro de un video. Va tipado con `destinos.ts`: una sección nueva sin
  su entrada no compila, y una prueba compara los nombres con los del menú. Está en español (la interfaz en inglés
  ve sólo los nombres traducidos).
- **Elegir sin IA:** `conocimiento.ts` (`opcionesPara`) compara a la vez secciones, herramientas del video y apps de
  Media (craft.wiki). En empate gana lo propio de Geeper. Programas (CLI-Anything) entra por su sección: leer su
  catálogo tarda hasta un minuto y no sirve para el chat.
- **Quién lo recibe:** el chat (`/api/asistente/que-usar`, sin IA, lleva a la sección, al video abierto o a la app),
  «Preguntarle a la IA» (`contextoPlataforma`), «Abrir con asistente» y el ayudante de Programas (las otras opciones
  que encajan, para decir «esto se hace mejor en…»), ShadyAI (el mapa en su instrucción de sistema) y los agentes
  (`docs/PLATAFORMA.md`, generado con `pnpm plataforma:mapa`; una prueba avisa si quedó viejo).
- **Fuera, a propósito:** el diseñador de Webs y el director de Escenas 3D. Generan JSON para una sola tarea y el mapa
  sólo les quitaría contexto a la IA local.
- Las apps sin `<app>-cli` (nocturnas y compiladas) salen de Programas: ahí no hay órdenes que correr.

## 75. El asistente hace las cosas por la persona: «manos» con su «sí» (2026-12-16)

**Decisión.** El chat del asistente, además de decir dónde se hace algo, lo hace desde cualquier página: crear un video,
terminarlo, traducirlo, ponerle música nueva, rehacer la voz, publicarlo, sacar clips de un enlace, buscar ideas, crear
una web, una campaña o un juego, e instalar o abrir una app de Media (`src/lib/manos.ts`). Lo que Geeper no hace con un
botón se le pasa ya escrito a quien sí puede: ShadyAI (cambiar Geeper), Programas (una orden en un programa instalado) o
el asistente de una app de Media.

- **Mismas rutas que los botones.** `src/app/api/asistente/manos-servidor.ts` llama por dentro a las rutas de la API de cada sección
  (misma validación, misma cola, mismos errores). No hay funciones propias del chat que se puedan separar de la app.
- **Siempre con el «sí».** El chat muestra los pasos en palabras, pide lo que falte (con opciones cerradas cuando las
  hay) y sólo empieza con «Hacer todo». Publicar pide un segundo «sí» que dice dónde y quién lo verá.
- **Pasos encadenados.** «Crea un video sobre X, tradúcelo al inglés y publícalo en YouTube»: el plan vive fuera de la
  conversación (localStorage) y sigue al cambiar de página; si un paso deja el video trabajando, espera a que termine
  antes del siguiente. «Parar» deja seguir lo que ya empezó (está en «En marcha»). Un paso cortado por una recarga no
  se repite solo.
- **Sin IA primero.** El reconocedor sin IA entiende las órdenes comunes; «Preguntarle a la IA» también puede proponer
  un plan, pero sólo con manos y datos válidos (`pasosDeIa`).
- **Los formularios también.** Lo que en la app es un formulario (avatares, escenas 3D, invitaciones, música y voces
  sueltas, diseñar o copiar una voz, imágenes, quitar fondo, otro ángulo, tableros, estilos, negocios, conectar una red)
  es una mano más: la tarjeta pregunta sólo lo obligatorio que falta y las opciones, y acepta archivos, fechas y horas.
  Los archivos viven en memoria (no en localStorage): tras recargar se eligen otra vez. La IA nunca pone archivos.
- **Fuera por ahora:** borrar cosas desde el chat y elegir entre varias cuentas de la misma red (usa la primera conectada).

**Por qué.** El dueño pidió que el asistente pueda «hacer absolutamente todo» de forma holística. Reusar las rutas
existentes evita duplicar lógica, y el «sí» previo cumple la regla de no usar la tarjeta ni publicar sin permiso.

## 76. Webs: partir de otra web con el replicador de Craft Anything (2026-12-16)

**Qué.** «¿Te gusta otra web? Parte de ella» (ShadyAI → Sites, Webs y la mano `web.desdeOtra` del asistente): se
pega una dirección y Geeper arma una web parecida con los datos del negocio, abierta en «Diseñar a mano».

- **Qué se usa de Craft Anything:** sólo sus pasos «Estudiar» y «Revisar», por su servidor MCP
  (`craft-anything-cli --clean-room --allow-run mcp`, `src/lib/craft-replicador.ts`): `web_site_open` +
  `web_site_capture` (fotos a 1440 y 390 px, colores, letras, espacios, bloques y piezas visibles) y
  `web_pixels_compare` para «¿Cuánto se parece?». Va por MCP porque cada comando suelto del CLI abre y cierra su
  propio navegador. Sin IA ni tarjeta: ~10 s por web.
- **No se usa `rebuild`** (que un agente de código rehaga la web entera): gasta horas de IA o de tarjeta y sale
  un proyecto aparte que Geeper no sabe editar. Para eso sigue Craft Anything en Apps.
- **Navegador:** Craft busca Chrome/Edge/Brave en el PATH. En Linux y macOS se le presta el Chromium de
  Playwright (o el de Hyperframes) con un enlace `google-chrome` en `<herramientas>/craft-anything-escritorio/navegador`.
- **De captura a web (`src/lib/webs/replica.ts`, puro):** la réplica en HTML/CSS (franjas en el mismo orden, con
  sus fondos, espacios, tamaños de letra, columnas, tarjetas y botones; letras cambiadas por las parecidas de
  Geeper; fondo leído de la foto) va a `diseno.json` con `proyecto: {}` y el editor la abre como inicial. Además se
  arma la web guiada parecida (estilo, color principal y secciones) por si vuelve al paso a paso.
- Con «Es mi web» y permiso para copiar la página, `src/servicios/webs/propia.ts` recorre la página pública
  en tres anchos y reconstruye sus elementos con los estilos calculados. Guarda imágenes, fuentes WOFF y
  modelos GLB o glTF completos en el proyecto. El ZIP incluye el visor local cuando hay modelos.
  No se importan scripts, sesiones ni formularios. Las escenas sin modelo disponible quedan como imágenes
  cuando el navegador puede capturarlas. Cada importación crea una copia independiente.
- El recorrido de `src/servicios/webs/sitio.ts` sigue los enlaces públicos del mismo sitio, incluidos los
  menús desplegables. Guarda las páginas internas en `paginas/` y reescribe sus enlaces para el ZIP y
  la vista previa. La portada sigue siendo el diseño editable. Las rutas privadas, las que no se pudieron
  importar y los subdominios se desactivan. Se procesan hasta 250 páginas con tres pestañas a la vez.
- Sites reconoce los pedidos para un producto de la persona (uno de sus repos) y abre un diseño inicial editable con
  lo que dice ese repo (§155, segunda fase). El color hexadecimal, el título, el botón y el correo del pedido ajustan
  el diseño. Las demás descripciones siguen usando el flujo guiado.
- Al copiar solo el estilo se usan los datos del negocio, textos de ejemplo y fotos de muestra.
  Se rechazan las direcciones privadas y locales en ambas modalidades.
- **Esquema:** `web.json` suma `origen` opcional (url, título, propia, fecha); la captura queda en `referencia/`.

**Por qué.** El dueño pidió que Sites y todo lo de webs se apoye en el replicador para poder partir de webs
replicadas. Usar sólo la captura y la comparación da una web editable al instante, gratis y sin la tarjeta.

## 77. Geeper como equipo de marketing: el negocio es el eje y el piloto publica sólo lo aprobado (2026-12-16)

- **El marketing de cada negocio va en su propio archivo** (`<datos>/marketing/<id>.json`), no en `negocios.json`
  ni en la base: así «Mis negocios» y su esquema no cambian, y un archivo roto se aparta (`.roto-<fecha>`) sin
  tocar los demás. Las campañas sólo suman `brief.negocioId`/`productoNegocio`; `productoDimerso` sigue siendo
  el slug que viaja a la consola.
- **El piloto publica él mismo y no la red**, porque sólo YouTube acepta programar: lo aprobado queda en la
  fecha del calendario y el worker lo sube a su hora. Nada se publica sin aprobar en «Aprueba la semana», y
  nada se genera sin «Hazla toda» o «Crear la campaña del mes».
- **No se inventan metas ni datos:** las campañas del mes salen sólo del catálogo del negocio. Farol, Booka y
  Delfín se configuraron desde `paquetes/catalogo.ts` (lo que dicen sus README), con las metas vacías para
  que las ponga el dueño.
- **Web en un botón sólo con Netlify** (plan gratis, llave del dueño en `GEEPER_NETLIFY_TOKEN`). No se suma
  Vercel ni Cloudflare para no tener dos caminos.
- **Pendiente, del dueño:** `results/v1` (que Farol, Booka y Delfín devuelvan ventas o reservas por
  `utm_campaign`/`utm_content`), `requests/v1` (pedidos de clientes desde Farol por la consola) y la pauta pagada.


## 78. Redes con el login oficial y un clic: puente de OAuth sin estado en Vercel (2026-12-16)

**Decisión.** Las cuatro redes se conectan, por defecto, con las apps de Dimerso a través de un puente en
geeper.vercel.app (`PUBLICAR.md` §7b). La app propia en «Apps de las redes» sigue siendo posible y manda.

**Por qué.** Pedirle a cada persona que registre apps en Google Cloud, TikTok y Meta era la barrera más
alta para publicar. Los secretos no pueden ir dentro de la app de escritorio (se extraen), así que el
canje necesita un servidor; una función de Vercel Hobby cuesta US$0 y ya existe el proyecto.

**Cómo, y lo que cuesta revertir.**
- El puente no guarda nada: el code va sellado en un sobre cifrado y atado a una llave que sólo tiene la
  cookie de la PC; rebota sólo a `localhost`/`127.0.0.1`.
- La marca «conectada por el puente» va dentro del refresh token cifrado (`geeper-puente:`), sin cambio
  de esquema. Si se apaga el puente, esas cuentas no pueden refrescar: hay que reconectarlas.
- Cambiar el dominio del puente obliga a cambiar los redirects en las cuatro consolas.
- Google Forms (invitaciones) sigue con su propia app: no es una red de publicar.

**Descartado.** Cifrar los tokens de punta a punta (el puente ya los ve al canjear; no protege nada más)
y PKCE de escritorio en TikTok por el puente (su Login Kit web no lo usa; lo cubren el secreto y la llave).

## 79. ShadyAI dentro de la app instalada y la Mac se actualiza sola, sin firma de pago (2026-12-17)

- **ShadyAI en cualquier PC:** la app instalada trae el servicio empaquetado (`shady.mjs`) y lo enciende con
  su propio Node. Antes lo encendía por WSL desde la carpeta del repo, que sólo existe en la PC de trabajo, y en
  otra PC fallaba siempre. Desde el repo (Geeper en vivo) sigue igual. En Windows, un `.cmd` de npm (Codex,
  Claude Code) se corre leyendo qué `.js` abre (`src/lib/programa-windows.ts`): pasar el pedido de la persona
  por `cmd.exe` no es seguro.
- **Mac:** `escritorio/actualizar-mac.ts` hace lo de Squirrel.Mac a mano (bajar el `.zip`, comprobar sha512,
  cambiar la app al cerrar). La alternativa era pagar el Developer ID (US$99 al año), y no se paga.
- Las tres plataformas leen la misma release `integracion`, que se rehace con cada versión publicada (la que
  después se mezcla a `main`).

## 80. Cambiar código con Nemotron o con un modelo de esta PC (2026-12-17)

- **Codex hace de agente** también para los modelos gratis: lee, edita y corre pruebas dentro de la copia, sin red. No
  hace falta sesión de ChatGPT: usa una carpeta propia sin cuentas (`codex-libre`), así nunca gasta una suscripción.
- Codex sólo habla la API «Responses»; Nemotron, LM Studio, basalt y Magnitude hablan chat/completions. Un **puente** en
  127.0.0.1 traduce (`src/servicios/shady/puente-codigo.ts`), con una clave nueva por vuelta. Se descartó escribir un agente
  propio: habría que rehacer el aislamiento de los comandos.
- Un modelo de esta PC **retiene el candado de la tarjeta toda la vuelta** (cargarlo en cada paso tardaría más que el
  paso). Si el servicio se apaga en medio, la tarea queda interrumpida y la relanza la persona.
- Sólo se ofrecen los capaces (`sirveParaCodigo`): Qwen4, gpt-oss, los de Magnitude; no los muy chicos ni los sin censura.
- Con Nemotron el código sale a NVIDIA: el grupo lo dice en el menú y sólo se usa si la persona lo elige.

## 81. Elegir el modelo que dibuja el retrato del avatar (2026-12-18)

- **El retrato ya no está fijo a Z-Image Turbo.** En «Avatares» se puede elegir un modelo de imagen realista
  (`qwen2512`, `krea2`); sin elegir nada sigue saliendo lo de siempre (Z-Image, 4 tomas en un solo pedido).
  La lista la da `modelosRetrato()` (`src/lib/modelos-imagen.ts`): sólo las realistas y de esta PC.
- **Sin prompt negativo con esos modelos.** Sus perfiles no lo aplican, y el acabado de `ajustesImagen` ya pide
  «no text, no letters, no watermark». En Z-Image sí se manda (Fase 1 del plan hiperreal). Se prueba en
  `tests/avatares.test.ts`.
- **Un pedido por toma.** Esos modelos dibujan una imagen por llamada: salen 4 pedidos con semillas distintas
  (`revisarSemillas` lo exige) y van como lote a `generarImagenesLote`, con su tamaño (928x1664 en 9:16) y sus
  8 pasos. La licencia del modelo queda escrita en `avatar.json` (`licenciaDeRetrato`).
- **El selector se lee en el servidor, no en el formulario** (`src/app/api/avatares/route.ts`): así «Hacer otras 4»
  y cualquier regeneración usan el mismo modelo que dibujó la primera vez, sin estado nuevo en la página. Con una
  foto manda Qwen Edit (conserva la identidad), se elija lo que se elija.

## 82. Validar la instalación de Wan2GP con un dry-run (2026-12-18)

- El regex que leía la salida de `--dry-run` (`src/lib/wan2gp.ts:555`) exigía «task» en singular, y wgp.py imprime
  «1/1 task(s) valid.»: nunca casaba y toda instalación se veía rota («Salió con código 0»). Ahora acepta `task` o
  `task(s)`; sigue exigiendo que coincidan el número de tareas validadas y el total, y que haya al menos una.
- Los ajustes que manda Geeper sí se comprobaron sin GPU, sobre una copia de la base: automático → un pedido Z-Image con
  4 tomas; `qwen2512` → cuatro pedidos de 928x1664 y 8 pasos con semillas distintas. Sólo falta medir con la GPU real.

## 83. La pasada de post-proceso corre sin tomar la GPU (2026-12-18)

- **No pide candado ni gpu-solo** (`correrPostproceso`, `src/lib/wan2gp.ts:740`). Lanczos amplía en CPU y los
  refinadores de cara son unos cuadros; frenar a quien está viendo algo por una pasada de segundos no se paga. Sí
  revisa el disco, como cualquier corrida (`exigirEspacio`).
- **Cómo se elige la ruta del resultado.** Wan2GP anuncia la ruta del video y nunca la de las imágenes, así que el
  orden es: lo que dijo wgp.py (si existe), luego lo que apareció en `out` con la marca de la semilla
  (`seed<semilla>_`) durante esta pasada, y por último el archivo nuevo más reciente. La ancla se toma antes de
  lanzar para no confundir con corridas anteriores.
- **Vía alterna de éxito.** En algunos entornos los hijos escriben en un socket y al padre no le llega el texto
  (ver «Aviso técnico» de `docs/PLAN-HIPERREAL.md`): si salió con código 0, sin señal, y quedó un archivo mejorado,
  se da por bueno. Sin esa vía la pasada fallaría siempre aquí aunque wgp.py hubiera terminado bien.
- **No pasa por `conValoresDelModelo`.** Ese archivo describe la generación (modelo, resolución, pasos) y en una
  pasada de post-proceso no se genera nada: sólo `mode`, `image_mode`, `video_source` y el método elegido.
- **«Mejorar» un avatar ya no pasa por aquí (2026-12-24).** wgp.py consulta la tarjeta al arrancar y sin ella falla,
  aunque Lanczos sea de CPU. Una foto se amplía con ffmpeg (Lanczos y un poco de nitidez) en menos de un segundo.

## 84. Instagram por el inicio de sesión unificado de Meta (2026-12-22)

Al crear la app de Meta de Dimerso, Meta avisó que «la configuración de la API con inicio de sesión con Instagram no
está disponible en las apps más recientes»: sólo da el inicio de sesión unificado (Facebook Login for Business con
`config_id`), que además rechaza `scope`. Se eligió **una sola configuración** con token de **usuario** (no la
plantilla de Instagram, que trae token de sistema, anuncios y mensajes y no trae páginas) y activos Páginas y Cuentas
de Instagram: Facebook e Instagram la comparten. Instagram toma la cuenta unida a cada página y guarda el token de la
página, como Facebook, así que no hay refresco que mantener. Se conservó el Instagram Login para quien cargue una app
propia vieja. Si Meta deja elegir cuentas de Instagram sin página en esa pantalla, no aparecen (PUBLICAR.md §7b).

## 85. Pantalla virtual para abrir cualquier programa dentro de Geeper (2026-12-22)

**Problema:** Broadway (§67) sólo dibuja programas GTK. AniCraft, Craft Anything, FontCraft, LoopCraft y StencilCraft
no lo son y se cerraban al abrir.

**Decisión:** en Linux, cada programa corre en su propia pantalla virtual (`src/lib/pantalla-virtual.ts`): Xvnc
(TigerVNC), Openbox para maximizar la ventana y noVNC para mostrarla en `/media/<app>`. Las piezas salen de los
paquetes de Ubuntu, se bajan una vez a `<herramientas>/pantalla` y no piden `sudo` ni suman dependencias de npm.
Revierte el descarte de VNC de la §67. El puente es propio: escucha sólo en 127.0.0.1 y exige `Host` y `Origin` propios.

**Detalles que importan:**
- La pantalla arranca en 5120×2160 y se ajusta al marco: Avnac Studio fija su tamaño máximo según la pantalla con la
  que arranca, y con una chica no llena el espacio.
- Dibuja por software, sin la tarjeta. Para 3D pesado puede convenir «Abrir en su propia ventana».
- Un programa que se cierra en los primeros 3 segundos se informa como error, no como abierto.
- Windows y macOS siguen abriendo los programas en su ventana.

**NoteCraft** se instala como programa y no como web: la versión web es una demo que pierde las notas al cerrar la pestaña.

## 86. De foto a 3D con ComfyUI y visor propio (2026-12-23)

**Decisión:** «De foto a 3D» (`/foto-a-3d`) y «Un lugar en 3D» (`/lugar-3d`) corren en el ComfyUI que Geeper ya instala,
con pedidos propios en formato de su API (`src/lib/foto3d-grafos.ts`), no con sus plantillas: las plantillas guardan con
nodos que necesitan el editor abierto y bajan además TRELLIS.2 (5 GB), que no hace falta. Un entorno de Python por
modelo se descartó: serían varios GB más por cada uno y otra instalación que mantener.

**Modelos:** Pixal3D para el objeto con colores (~10 GB), Hunyuan3D 2.1 para sólo la forma (~7,4 GB) y MoGe 2 para
lugares (0,7 GB). Se bajan la primera vez que se usa cada modo. Licencias en MODELOS.md: MoGe y Hunyuan3D no son libres
para todo uso comercial.

**Detalles que importan:**
- El lugar es una malla con la profundidad de la foto: detrás de las cosas quedan huecos. No es un «mundo» generado.
- El visor es `<model-viewer>` (Apache-2.0, dependencia nueva junto con `three`), cargado sólo al ver un modelo.
- «Abrir en Blender» crea un `.blend` al lado del modelo una sola vez: así no se pisan los cambios guardados ahí.
- Un GLB subido sólo se acepta si no apunta a archivos o direcciones de afuera.
- Las carpetas de la Biblioteca son las de ArtCraft (`organizar.ts`). En Geeper cada cosa está en una carpeta a la vez.

## 87. Dos capas en vez de un solo `src/lib` (2026-12-23)

**Problema:** `src/lib` tenía el 52 % del código y además dependía de `api/`, así que casi todo colgaba de una sola
carpeta que a su vez dependía de otras.

**Decisión:** lo que habla con IAs, redes, ShadyAI, ArtCraft, juegos y programas, y lo que se apoya en eso, vive en
`src/servicios/` con la misma ruta de antes (`src/servicios/guion.ts` → `src/servicios/guion.ts`). `src/lib` queda como base y
no importa nada de fuera; lo vigila `tests/capas.test.ts`. Si una pieza de `src/lib` necesita algo de `src/servicios`,
esa pieza se muda a `src/servicios`. Sólo se movieron archivos: ninguna función cambió.

**Visor 3D de los mapas de código:** ya no se copia `three.min.js` ni `atlas3d.js` al repo. El servicio de ShadyAI los
entrega desde el Archify instalado (`/archify/<pieza>`), que es el mismo que hace los mapas. Sin Archify no hay mapas,
así que tampoco hace falta el visor.

**Contrato de la consola:** `verificarPedido` es copia exacta del contrato de la consola y una prueba lo exige. Se dividió
en pasos con nombre primero en el repo de la consola (commit c60f111) y después se copió aquí. Cualquier otro cambio
sigue ese orden: el original, su commit y la copia, con el commit nuevo en la cabecera y en `tests/consola-dimerso.test.ts`.

## 87. Versión liviana de un modelo 3D, horneada con el procesador (2026-12-23)

**Decisión:** «Modelos 3D» hace una copia de 2.000, 8.000 o 30.000 caras y pasa a imágenes el relieve, las sombras, los
colores y el brillo del original (`py/blender/liviano.py`, trabajo `modelo3d.liviano`), como el «Low-Poly» de Meshy. Hornea
con Cycles en el **procesador**: un modelo de un millón de caras tardó 42 s, así que no vale la pena ocupar la tarjeta.
«De foto a 3D» la pide sola al terminar, salvo que se desmarque.

**Detalles que importan:**
- Es un trabajo aparte del de la foto: si falla, el modelo original ya quedó guardado.
- No acepta modelos con huesos o animación (se perderían) ni conserva transparencias o partes que brillan solas.
- «Modelo ligero» de Escenas 3D (`modelo_ligero.py`) sigue: arma niveles de detalle para un juego y no hornea.
- La vista de malla llega a la escena de `<model-viewer>` por dentro; al subir la versión fijada, revisarla.
- STL: el lado más largo sale de 100 mm.

## 88. «Tu estilo» dentro de «Mi negocio», y empresas con productos (2026-12-23)

**Problema:** cada negocio ya tenía su estilo, pero se editaba en dos secciones y lo cambiado en una no llegaba a la otra.

**Decisión:** una sola sección, «Mi negocio». La imagen de cada marca (logo, colores, letra, subtítulos, cierre, portada) se
cambia en su paso «Tu imagen». Los estilos que no son de una marca quedan abajo, en «Otros estilos»; `/plantillas` lleva ahí.
Una marca puede ser producto de otra (Farol, de Dimerso): un solo nivel y **sin heredar** logo, colores ni letra.

**Detalles que importan:**
- El estilo sigue en `Plantilla` (los videos lo usan por su slug). Colores, logo y letra van y vuelven entre el estilo y el
  negocio; al cambiar el negocio sólo se reescribe lo que cambió, así no se pierden la frase final ni la música ajustadas.
- De quién es cada producto se guarda también en `empresas.json`: una versión anterior de la app comparte la carpeta y borra
  de `negocios.json` los campos que no conoce.
- A la IA le llega sólo el nombre de la empresa o de los productos, nunca los datos de otra marca.
- El logo de un negocio vive en `marcas-web/`; antes el video lo descartaba y el editor no dejaba guardar.

## 89. Identidades: varias marcas con la misma, cada una con lo suyo

- **La identidad** son los colores, la letra, el diseño de portadas, el color de la imagen y el aspecto de las webs.
  **De la marca** son siempre el nombre, el logo, los datos, lo que ofrece, la frase final, la voz y la música.
- Cada marca usa la suya, la de otra marca o una aparte (`negocio.identidad`; sin él, la suya). Un solo nivel: quien
  usa la de otra no presta la suya. Se guarda también en `identidades.json`, como `empresas.json`, porque las versiones
  de antes borran lo que no conocen.
- **Se copia, no se consulta:** `repartirIdentidades` lleva los colores y la letra a los datos y al estilo de cada
  marca que la comparte. Así videos, webs, anuncios e invitaciones siguen leyendo de donde siempre. Al dejar de
  compartir, la copia queda como punto de partida.
- **La página de la marca** (`memoria.pagina`): si tiene una propia, si vive dentro de la de la empresa o si no tiene,
  y cómo se ve (fondos, letras, botones, portada). La web nueva sale con ese aspecto (`estilo.marca`, copiado al
  crearla) y se puede cambiar por uno de los tres de fábrica. Se parece, no la copia pieza por pieza: para eso está
  «Partir de otra web». Sin página que leer, se usa la de quien presta la identidad y, si no, los colores de sus videos.
- A la IA se le dice si la marca tiene página, para que no invente una dirección.

## 90. nanolize (NVIDIA): código mínimo y tamaño medido, sin reescribir solo (2026-12-23)

**Decisión:** de `NVlabs/nanolize` (Apache-2.0) se usan tres cosas:
- **Las reglas de código mínimo** (`nano-coding`), resumidas en `NANO` (`src/servicios/shady/texto.ts`): van en cada tarea
  de ShadyAI, con Claude Code o con Codex. El agente de los juegos recibe una versión de una línea.
- **El contador de tokens:** `archify-mapa` llama a `nano-tokens` con cada mapa. «Mapas de código» muestra el tamaño, cuánto
  cambió desde hace una semana y los archivos más grandes. «Simplificar el código» prepara el pedido; la persona lo empieza.
- **La comparación de videos** para comprobar que un cambio de código no altera el render: `nanolize product-compare a.mp4 b.mp4`
  (idénticos) o `product-measure` (diferencia que no se ve). Salen con 0 si pasan y con 1 si no.

**Lo que no se usa:**
- La reescritura completa de un repo (`/nanolize`): Geeper tiene unos 2,4 millones de tokens de código, sin contar pruebas, y cada
  corrida lanza agentes durante horas. Sólo a pedido del dueño y en un repo chico.
- El plugin y su MCP: sumarían instrucciones a cada sesión para algo que casi nunca se usa.
- `nano-code2video` para los videos de Geeper: el formato sigue siendo `geeper.json` con Hyperframes. Sirve para piezas sueltas.

Todo eso vive en la PC (`skills-nano`, con su timer diario). Sin la herramienta, Geeper funciona igual y no muestra el tamaño.

## 91. Terminar un PR desde el tablero de mejoras (2026-12-23)

**Decisión:** un PR abierto de cualquier producto se termina desde el tablero con dos «sí» de la persona: aprobar el plan
e integrar. El flujo vive en `scripts/shady/prs.ts` y usa las tareas de ShadyAI (copia aparte, cuentas, reanudación).

- **Plan:** la IA revisa el PR sin poder cambiar nada (Opus). Si no falta nada, pasa directo a «Integrar».
- **Cambios:** con el plan aprobado, la IA (Sonnet) trabaja en la copia, con lo nuevo de la rama de destino ya traído.
  Al terminar, ShadyAI sube a la rama del PR, nunca forzando. La IA no puede subir ni usar `gh`.
- **Integrar:** ShadyAI lo saca de borrador, espera las pruebas y hace el merge con `--match-head-commit`: si el PR cambió
  después de la revisión, se frena. Si el servicio se apaga, al volver sigue esperando.
- **Pruebas:** las cuatro obligatorias de Farol se exigen aquí, porque el plan de GitHub no las hace cumplir, y sólo valen con
  éxito (en un borrador salen «saltadas»). Una migración sin aplicar en producción deja el merge esperando. En los demás
  repos deben pasar todas; si no corrió ninguna, la persona decide.
- **Sólo desde la PC** (`SOLO_PC`): no se puede aprobar ni integrar desde Geeper en la web.

No lanza versiones. En Booka, un merge a `main` puede publicar en producción por su propio workflow: la pantalla lo avisa.

## 92. La web de una marca se arma con su página real (2026-12-23)

**Decisión:** al crear una web para una marca que ya tiene página, Geeper abre esa página (navegador en la PC, sin IA ni nube) y
arma la web con sus secciones, textos, precios e imágenes, en su mismo orden y con su identidad.

- **Lectura** en `src/lib/contenido-web.ts`; **qué forma tiene cada bloque** en `src/lib/webs/contenido.ts` (puro, con pruebas).
  Tipos nuevos: paso a paso, muestra con imagen, todo lo que incluye y precios.
- **Nada inventado:** sale lo que dice la página. Si no se puede leer, la web se crea con los textos de partida.
- **Marca sin página propia** (Booka): portada con su parte de la página de la empresa; el resto, textos de partida.
- **No es una copia:** no trae el movimiento ni las piezas interactivas. Para calcar una página está «Partir de otra web».
- **Borrar** una web la pasa a `papelera/`, como los videos.

## 93. Cada cosa es de una marca, y las marcas pueden tener clientes (2026-12-24)

**Decisión:** Geeper muestra y crea lo de la marca elegida en «Trabajando con». Debajo de una empresa o de un producto puede
haber **clientes**: negocios aparte a los que se les hace el marketing, no productos que se venden.

- **Alcance** (`alcance` en `src/lib/negocios.ts`): una marca ve lo suyo; una empresa, también lo de sus productos. Lo de los
  clientes no se suma nunca, y sus datos no van en los pedidos a la IA de la marca que los atiende, ni al revés.
- **De quién es cada cosa:** al crearla se anota la marca en uso en `<datos>/pertenencias.jsonl` (manda la última línea). Los
  videos y las campañas ya la guardaban en la base.
- **Lo de antes no se toca:** se deduce por el nombre de la marca o el estilo; si no se puede, sale en «Sin marca» y desde la
  Biblioteca se dice de quién es.
- **Clientes** en `clientes.json`, aparte de `negocios.json`: las versiones viejas descartan los campos que no conocen.
- **Lo que sigue siendo de todos:** la fila de la tarjeta, las publicaciones que fallaron, las cuentas sin marca, y los
  selectores para elegir una imagen o un avatar.

## 94. Las reglas de interfaz se comprueban solas (2026-12-24, skills de Emil Kowalski)

**Decisión:** lo que se puede comprobar sin IA no depende de que alguien se acuerde de correr una skill.

- **En las pruebas:** `tests/movimiento.test.ts` falla con `transition: all`, `ease-in`, `scale(0)`, `100vh` sin alternativa
  o animar medidas y posiciones. Las excepciones van con nombre y motivo en la misma prueba.
- **En lo que Geeper crea:** las webs y las invitaciones usan la misma curva de entrada, y las webs sólo se levantan con ratón.
- **En ShadyAI:** toda tarea lleva `INTERFAZ` (`src/servicios/shady/texto.ts`), en cualquier repo y con cualquier modelo.
- **Lo que pide criterio** (si algo debe animarse, si se siente bien) sigue en las skills: `/ask-emil` dice cuál.

## 95. Webs que no parecen hechas por IA (2026-12-24, Taste Skill de Leonxlnx)

**Decisión:** de `Leonxlnx/taste-skill` (MIT) se usan sus reglas, llevadas al español y a lo que Geeper ya hace. Su código no entra.

- **Webs nuevas:** sin brillo de fondo ni puntito sobre el título; la ciudad va en la frase de la portada; los tres puntos de
  partida salen como lista y no como tres tarjetas; el botón del menú es corto y cabe en una fila en el teléfono. El CSS nuevo
  también llega a las webs guiadas que ya existían cuando se vuelven a armar; sus textos no cambian.
- **«Antes de publicar»** avisa de portadas largas, botones de más de cuatro palabras y frases hechas
  (`src/lib/webs/claridad.ts`). Son avisos: no frenan la descarga.
- **La IA del diseñador** y **ShadyAI** (`DISENO` en `texto.ts`) reciben las mismas reglas en cada pedido.
- **Para revisar una página:** `mirar-web <index.html>` (herramienta de la PC, sin tarjeta) saca capturas de 1440 a 320 px y lista defectos.

**Lo que no se usa:** su kit completo (122 MB, con un hook que corre al final de cada turno), sus fotos y fuentes, y sus
generadores de portadas: sólo entienden inglés y alemán y arman HTML que el editor de Geeper no sabe abrir. El estilo «Cálido»
(crema con letra de revista) también es de los que señala la skill; no se cambió.

## 96. «Esta PC» trabaja con cualquier modelo (2026-12-24)

**Decisión:** en ShadyAI, «Esta PC» ya no exige Claude. ChatGPT, Nemotron y los modelos locales trabajan con Codex, con red y
escribiendo sólo en `CARPETAS_PC` (`src/servicios/shady/pc.ts`): donde se instala y se configura, y `~/dev`.

- **Fuera quedan** las claves (`~/.ssh`, `~/.config`), `~/Geeper`, los datos de ShadyAI, `~/.claude` y el sistema: Codex no
  pregunta, así que el límite es fijo. Si un programa se configura en `~/.config`, le da el comando al dueño. Leer sí puede.
- **No se da la carpeta entera:** con un enlace dentro (`~/.aws`, que pone Docker en WSL) Codex no arranca.
- Claude Code sigue igual, con sus permisos en automático.

## 97. El tablero mueve los PR: arrastrar es aprobar (2026-12-24)

**Decisión:** el dueño pide con un botón, prueba todo con otro e integra todo con otro, y puede mover un PR a mano. Las columnas
son los pasos de §91 (`src/servicios/shady/flujo-prs.ts`) y todo entra en una sola fila (`scripts/shady/lote-prs.ts`).

- **Arrastrar** un PR a la columna siguiente aprueba ese paso: a «Plan listo», lo revisa; a «En trabajo», lo revisa, hace lo que
  falta y lo sube a su rama; de «Listo» a «Integrando», lo integra. No se puede saltar a integrar algo que no está listo.
  Cada tarjeta tiene también un botón con el paso siguiente (teléfono y teclado).
- **«Probar y terminar todo»** e **«Integrar todo»** hacen lo mismo con los PR que se ven con los filtros, con una confirmación.
  No repiten lo que ya está listo ni lo que no conviene integrar.
- **Volver atrás:** entre pedir la integración y el merge pasa siempre la espera de las pruebas (`GRACIA`, 1,5 min): ahí se cancela.
- **Si al integrar uno choca o falla una prueba,** la IA lo arregla y vuelve a «Listo»: nada nuevo entra sin otro «sí».
- **Sin pruebas en GitHub** (Delfín): entran con lo revisado en la PC; la confirmación lo dice.
- **Se detiene solo** tras tres fallos seguidos o con menos de 20 GB libres. Si ShadyAI se apaga, sigue donde iba.
- **Del más nuevo al más viejo:** si un PR ya trae lo de otro anterior, GitHub cierra ese otro.
- La rama `integracion/*` de Geeper sólo se sube al integrar (§98): cada subida ahí publica una versión.
- **Cuántos van a la vez lo elige la persona** (1 a 8, de fábrica 1; 2026-12-24), también con la fila en marcha. En un mismo producto se
  integra siempre de a uno, y con menos de 4 GB de memoria libre no se abre otro. Para actualizar ShadyAI a mitad de una fila, el
  tablero la pausa, espera la versión nueva y la sigue.
- **Cerrar funciona aunque ShadyAI corra una versión anterior** (2026-12-24): con una fila larga no queda libre para actualizarse en horas. Geeper
  cierra el PR en GitHub y le pide que lo deje de seguir (`cerrar-pr.ts`, la misma pieza que usa el servicio), sin detener lo que trabaja.
- **El uso de cada modelo lo cuenta Geeper** (2026-12-24, «Cuentas»): NVIDIA y los modelos de esta PC no lo informan. Se anotan modelo, tokens y hora
  en `uso-modelos/<mes>.jsonl` de la configuración, nunca el pedido ni la respuesta; las tareas de ShadyAI se suman de sus propios archivos.

## 98. Los PR se terminan enteros desde Geeper, y el calendario junta código y video (2026-12-24)

**Decisión:** el plan de un PR no le deja pasos al dueño. Lo que falte lo hace la IA al aprobarse; lo que no conviene se cierra.

- **PR de la rama de versiones de Geeper** (`publicaAlSubir`): los cambios, junto con lo ya guardado en esa rama en la PC, esperan en la
  copia aparte (`porSubir`). Se suben con «Integrar», que avisa que publica una versión, pasada la espera de 1,5 min en que se puede
  cancelar. Esa subida lleva `GEEPER_RELEASE=1`: es la autorización que pide `docs/EN-VIVO.md`. Ya integrado, se trae a la carpeta en vivo.
- **Cerrar:** un PR con plan «NO CONVIENE INTEGRAR» se cierra en GitHub con su botón o con «Integrar todo», que dice cuáles. La rama
  queda en GitHub, así que se puede volver a abrir.
- **La descripción del PR** la corrige la IA (`<descripcion-pr>`); la cambia ShadyAI.
- **Tareas programadas** es el calendario de todo (`src/servicios/shady/calendario.ts`): tareas y PR de ShadyAI, trabajos de video,
  campañas y publicaciones, y las tareas programadas. Usa las rutas de cada parte; no guarda nada propio. Lo que falló hace más de
  siete días ya no pide atención. Aprobar una publicación sigue en «Aprueba la semana», donde se ve el video.

## 99. Receta «super hot» para OnlyFans escrita como prompts del código (2026-12-19)

- Se añadió la sección 2.9 de `docs/PLAN-HIPERREAL.md`: paso a paso con los prompts listos (retrato base, kit de
  poses en tres niveles, imagen a video hablada y sin voz, post-proceso en CPU y cumplimiento por plataforma).
- **Nivel sugerente, no explícito.** «Tasteful and elegant» y «subtle»: lo explícito funciona mejor en imagen que en
  video, y con movimiento la piel tiende a romperse. Es la misma línea acordada en la sesión del 2026-12-18 (2.7).
- **Los prompts son los del código.** Cada pieza de la receta sale de `promptRetrato` (`src/lib/avatares.ts:143`) y `promptPose` (`src/lib/actuar.ts:94`),
  `PROMPT_HABLAR` (`src/lib/presentador.ts:104`) y `correrPostproceso` (`src/lib/wan2gp.ts:740`): lo que se pega en la
  receta es lo que genera la aplicación, así las pruebas los cubren.
- **El post-proceso lleva el refiner al 60–70 %.** Más fuerte cambia la cara; si la identidad deriva, se baja a 40 % o
  se quita. La pasada corre en CPU sin candado (decisión 83).

## 101. «Arreglar todo» en la revisión del video (2026-12-24)

- **Un botón corrige lo que se puede corregir solo** (`src/lib/arreglar-todo.ts`, ruta `proyectos/<id>/arreglar`), en una sola versión que se
  deshace de una vez, y vuelve a crear el video. Lo que pide criterio (derechos, imagen borrosa, texto tapado) se queda en la lista.
- **Cámara lenta no es imagen congelada.** Los clips de Cámara 3D repiten cerca del 24 % de sus cuadros porque se mueven despacio. La regla
  «duplicados» mide ahora el material (`repetidosMedidos`) y sólo falla si el video repite más que él; un congelado de 1 s bloquea igual.
- **Palabras dudosas sin escuchar:** sólo con la voz de Geeper, que dice el guion tal cual, y si la palabra de antes y la de después tienen
  buen tiempo. En grabaciones y clips las sigue escuchando la persona.
- **Música más corta que el video:** se repite, así que puede empezar en su primer cuarto para caer en los cortes. Antes no se movía nunca.
- **Subtítulos rápidos:** los acorta la IA elegida para ganchos; se aceptan sólo si caben y conservan las cifras. Sin IA, quedan para la persona.

## 100. Una escena de acción se filma, no se narra (2026-12-24)

**Decisión:** «Nuevo → Una escena de acción» (`src/servicios/accion.ts`, trabajo `accion.crear`) es un camino aparte de «Desde un tema».

- **Por qué:** al pedir «un gato saltando de un techo a una piscina», «Desde un tema» escribió un anuncio de la marca y «Rápido» movió la
  cámara sobre fotos, con un gato distinto en cada una. Animar esas fotos no lo arreglaba: ninguna mostraba el salto.
- **Cómo (cambiado 2026-12-25):** la IA reparte la acción en 1 a 3 tomas de 5 s y cada una empieza en su propio cuadro, nítido y ya en
  movimiento. El primero lo dibuja el modelo de imagen y los demás Qwen Edit a partir de ése (mismo sujeto y lugar). Wan 2.2 I2V 14B los anima;
  si falla, esa toma sale con el 5B.
- **Por qué no se encadenan las tomas:** antes cada una seguía desde el último cuadro de la anterior. En los videos reales ese cuadro era la
  salpicadura o el gato en el aire: la toma siguiente salió deforme, y en un caso «salpicó» sobre el piso. Ahora hay un corte entre tomas.
- **Sin cámara lenta ni tirones:** perfil de 8 pasos y 3 fases de Wan2GP (el primer tramo sin acelerador), 544×960 en vez de 480×832, e
  interpolación ×4 antes de pasar a 30 cuadros por segundo (de 32 a 30 se perdía un cuadro cada 16).
- **«Nuevo video» y el asistente lo eligen solos** si el texto cuenta algo que se ve pasar (`sugerirVideo`); se puede cambiar a narrado.
- **Sin marca, voz ni sonido.** Cada toma es una escena del proyecto: se puede rehacer sola en el editor.
- **Al volver a intentar** no se repite lo que ya está en `build/accion/`.
- Sin medir con la tarjeta: el tiempo que se muestra es una estimación. «Desde un tema» sigue en «Rápido», que ahora dice que son fotos.

## 102. «Diagnóstico» y lo que se aprovechó de ocho kits (2026-12-24)

**Decisión:** los ocho kits que bajó el dueño (`01-kit-…` a `08-kit-…`) dan ideas, no código: el segundo prohíbe publicarlo y este repo es
público. Todo se escribió de nuevo, sin sus textos, sonidos ni letras.

- **Una sola sección en vez de cinco** (`/diagnostico`): se pega un enlace y se sabe solo si es web, tienda, canal o perfil. Las reglas están en
  `src/lib/diagnostico/` y leer la página o el canal, en `src/servicios/diagnostico.ts`. Sin tarjeta, sin cuenta y sin IA, salvo «Dame ideas».
- **Lo que no se pudo comprobar no puntúa:** su peso se reparte. Se empieza por la primera área floja del camino, no por la peor.
- **Un video se compara con lo normal de su canal** (mediana de los de 28 días a 18 meses). Los más viejos van aparte, sin comparar.
- **La curva de YouTube es lo más visto, no la retención:** se dice que es aproximada.
- **Hashtags:** YouTube los ignora con más de 60, según su ayuda oficial. El kit decía 15.
- **Instagram, TikTok y Facebook no se leen:** la persona copia lo que dice su perfil.
- **La IA no puede agregar cifras** que no estén en lo leído, ni «reescribir» un texto que no existe (`filtrarIdeas`).
- **WhatsApp:** no se integró el robot (usa una conexión no oficial que puede costar el número, y pide un servidor siempre encendido y una IA de
  pago). En su lugar, «Respuestas listas para WhatsApp» en Marketing, para la app gratis WhatsApp Business.
- **Tomas repetidas:** «Quitar muletillas» quita también frases de 4 a 6 palabras dichas dos veces seguidas. No se aceptan palabras sueltas en
  medio, como hacía el kit: cortaría «la mejor forma de ganar, la mejor forma de crecer».
- **Webs «Con profundidad»:** sólo CSS (`animation-timeline: view()`); sin soporte o con movimiento reducido, no cambia nada.

## 103. El catálogo se trae de la página, y reverse-api-engineer queda como herramienta de desarrollo (2026-12-24)

**Decisión:** de reverse-api-engineer (kalil0321, MIT) Geeper toma la idea, no el código: una web pide sus datos en JSON, y ahí están
completos. «Marketing → Qué vende → Sacar catálogo de una web» (`src/lib/productos-web.ts`) junta lo que se ve, lo que la página declara para
buscadores y esas respuestas.

- **Sin IA, sin tarjeta y sin dependencia nueva:** usa el lector de páginas que ya había (`abrirPagina`), con su guardia contra la red local.
- **No inventa:** un producto entra si su nombre se lee en la página o ella lo declara como `Product`; el precio se copia como se ve (algunas
  tiendas mandan centavos). Si no se ve ni trae moneda, queda vacío. Nada se guarda hasta que la persona elige.
- **La tienda entera sólo si se pide** («Leer toda la tienda»): Shopify y WooCommerce publican su catálogo en JSON, con SKU y variantes; en las
  demás se sigue «Siguiente». Tope: 2000 productos (lo que Farol acepta por archivo), 40 páginas o 150 s, y se avisa si no alcanzó.
- **A Farol y Booka se pasa por Excel, no por API:** sus importadores ya muestran qué se crea y qué se actualiza antes de guardar, y Geeper no
  necesita llaves de producción. `src/lib/catalogo-web.ts` usa sus columnas; si allá cambian, cambian aquí.
- **Los precios van en colones:** con otra moneda se pide el cambio, y sin él la celda queda vacía. El CABYS lo pone la persona: Farol no crea
  productos sin él y Geeper no lo adivina. Tampoco se mandan existencias ni fotos (esos importadores no traen fotos).
- **Booka:** productos y servicios entran por «Importar datos»; su CSV de Productos sólo cambia existencias.
- **La herramienta completa no va dentro de Geeper:** escribe programas con un modelo que gasta cuota de Claude y corre lo que escribe. En la PC
  del dueño sí está, para desarrollo (skill `reverse-api-engineer`, timer `skills-rae`).

## 104. Workflows elige la receta, y una receta sólo se ofrece si puede funcionar (2026-12-24)

**Decisión:** Workflows empieza por «¿Qué quieres hacer?» (`src/lib/workflows-objetivos.ts`): cada objetivo tiene su receta fija, elegida por lo
que pesa, lo que cabe en 16 GB y la licencia, y un formulario con lo mínimo. La galería completa queda abajo.

**Actualización (2026-12-24, más tarde):** elegir un objetivo ya no abre la receta: filtra la galería (`?para=<objetivo>`) y ordena de la que más
conviene a la que menos (`compararRecetas`). Manda que funcione aquí; después, las elegidas a mano, las que no piden permisos, las descargadas, las
de un solo archivo y las más usadas. «Recomendados» son las que caben (`CABE`, 24 GB de modelos), ya no las de menos de 10 GB. Todas las recetas usan
el mismo formulario corto, que ya no corre con la foto ni el texto de ejemplo del autor. Un pedido de hasta 25 palabras que crea desde cero, sin foto,
se completa con luz y encuadre al traducirlo; el registro guarda el texto que se usó.

- **Piezas de la comunidad:** el catálogo oficial declara mal lo que usan algunas recetas (la de FILM no pedía el paquete de FILM). Manda
  `src/lib/complementos-recetas.json`, sacado de los nodos de cada receta. Si una pieza no está en la lista revisada, la receta queda
  bloqueada antes de descargar nada. El permiso con un clic y la versión fija siguen igual (`nodos-comfy.ts`).
- **Archivos:** no se pide el de una variante apagada, y al subir una foto se enciende el nodo que la carga (Wan 2.2 5B la ignoraba).
- **Idioma:** lo escrito pasa al inglés con la IA local antes de arrancar ComfyUI. La letra, lo que se dice en voz alta y las recetas de texto
  no se traducen. Si la IA falla, va como se escribió.
- **Semilla nueva en cada pedido:** «Crear otra» da otro resultado. A cambio, repetir un pedido no repite la imagen exacta.
- **Descargas:** siguen donde se cortaron, hasta cinco intentos, y se dan por cortadas tras un minuto sin recibir nada.
- **«Tardó»** cuenta desde que ComfyUI está listo, sin la descarga ni la espera de la tarjeta.

**Al actualizar ComfyUI o sus plantillas:** revisar que los ids de `workflows-objetivos.ts` sigan en el catálogo (un objetivo sin receta desaparece
de la pantalla) y que `complementos-recetas.json` siga valiendo. Las 270 recetas sin código de la comunidad se convirtieron bien con
ComfyUI 0.46.0 en modo procesador; ninguna se generó con la tarjeta.

## 105. ComfyUI trabaja con memoria RAM de sobra (2026-12-24)

**Problema:** «Pasar una foto a 3D» fallaba con «fetch failed». `earlyoom` cierra el programa más grande cuando queda menos del 10 % de la RAM,
y cerraba ComfyUI a mitad del cálculo. La app y Geeper en vivo no tienen `gpu-solo`, así que la IA de MoneyPrinterTurbo (unos 10 GB) seguía
encendida, aunque el registro decía que se pausaba.

**Decisión:** `arrancarComfyui` pausa esos contenedores con `liberar-mpt.ts` cuando no hay `gpu-solo`, y vuelven unos 3 minutos después de
terminar. Los efectos de sonido hacen lo mismo. El editor de ComfyUI abierto a mano no pausa nada.

- **`--cache-ram` al 30 % de la RAM en Linux** (entre 4 y 12 GB): de fábrica, ComfyUI empieza a soltar modelos con 2 o 3 GB libres, cuando
  `earlyoom` ya lo cerró. A cambio, puede releer un modelo del disco.
- **Si aun así se cierra,** el mensaje dice que faltó memoria RAM y qué hacer. No se reintenta solo.

## 106. Las pantallas largas van por secciones (2026-12-24)

**Decisión (pedido del dueño):** una pantalla que no entra en una vista se parte en pestañas en vez de crecer hacia abajo. Se usa `Secciones`, de
`src/components/ventanas.tsx`, la misma pieza del editor del video; las listas largas usan `usePaginado`, del mismo archivo.

- **Todo queda montado:** cambiar de sección no borra lo escrito ni un archivo elegido.
- **La sección queda en la dirección** (`#invitacion-foto`): al recargar se vuelve a ella. Un enlace a un id de adentro (`/sistema#wan2gp`) abre su sección.
- **Un punto naranja** marca la sección donde falta algo o hay algo en marcha.
- **Medida:** 1440×900 en la PC y 390×844 en el teléfono.
- **Lo que en la PC cabe y en el teléfono no** va con `PartesAngosta` (mismo archivo): en la PC se ve todo junto y por debajo de 1024 px, de a una
  parte. `usePaginado` acepta `[enLaPC, enElTeléfono]`. Las pestañas del teléfono van en una sola línea que se corre con el dedo.
- **Ocultar un `.boton`, `.segmentado` o `.campo`:** con `!` (`max-sm:hidden!`). Están fuera de las capas de CSS y le ganan a la clase sola.

## 107. Los ajustes de una voz de estudio van dentro de su nombre (2026-12-24)

- **Formato:** `zonos3:Ximena_es_F_1~a1r-1` (`src/lib/ajustes-voz.ts`): una letra por control y de -2 a 2 pasos. Así la muestra, la caché,
  el plan de audio y el video llevan los ajustes sin campos nuevos. No cambies las letras: hay voces guardadas y videos que las usan.
- **Rangos cortos a propósito:** cada paso suma poco respecto del tope de ZONOS3. Tono, carácter y edad cambian el timbre y además piden la
  sala limpia (`room=2`). Los valores salen de la ayuda del modelo; falta afinarlos de oído.
- **Una voz ajustada y guardada** lleva `estudio` en su `voz.json`: en «Música y voz» se dice con ZONOS3 y esos ajustes. Al elegirla desde
  «Tus voces» en un video o un avatar, se clona su muestra como las demás.

## 108. Los videos nuevos llevan acento latino; los de antes no cambian (2026-12-24)

- **`voz.acento: "latino"`** en `geeper.json` lo ponen los creadores de videos nuevos. Sin ese campo, todo suena como antes: rehacer una escena
  de un video viejo no mezcla acentos.
- **MoneyPrinterTurbo pronuncia como en España** y no deja elegirlo. Al importar, el guion se dice otra vez con el Kokoro de aquí
  (`sintetizarAsset`, procesador). Si falla, queda la voz de MPT y el video no lleva el campo.
- **Ritmo:** el del estilo, sin el 5 % más lento de «Música y voz». Sólo cambia en las voces rápidas en español.

## 109. ShadyAI en el panel hace cosas en Geeper, con una sola barra abajo (2026-12-24)

- **Una barra, la de la página de ShadyAI** (`Compositor`), fija abajo en «Asistente» y en «ShadyAI». La tarea abierta
  dibuja la suya en ese mismo lugar (`lugarBarra` de `DetalleTarea`). Se ve una sola conversación; las demás están en
  «Historial», que es el mismo de la página: las charlas del panel ahora también se guardan ahí.
- **«Hacer en Geeper» es el modo de entrada** y usa las manos del asistente (`src/lib/manos.ts`). Primero reconoce el
  pedido sin IA; si no puede, manda la lista de manos con el mensaje (`guiaManos`) y lee el bloque «plan» de la
  respuesta (`leerPlanIa`), así sirve con cualquier modelo. Nada empieza sin el «sí» de la persona.
- **«Cambiar Geeper»** es la tarea de código de antes, en una copia aparte.
- Para que ShadyAI sepa hacer algo más, se suma una mano: el panel, el asistente y la IA la toman solos.
- **Una tarea que dejó un plan se ejecuta**, no se integra: en el panel, «Ejecutar en Geeper» se lo pasa al modelo
  elegido para hacer cosas (o Claude o ChatGPT si hay sesión), que lo vuelve pasos. «Integrar» queda sólo si cambió código.
- **La página abierta va siempre en el pedido**, sin casilla (en Inicio no se manda): así «esto» se entiende sin otro control.

## 110. Dibujos de línea que responden al cursor (2026-12-24, Hairline de lucasmarkes)

**Decisión:** `@lucasmarkes/hairline` (MIT, sin dependencias, versión fija) dibuja las secciones vacías de Geeper y la portada
de las webs sin foto. Es SVG: no usa la tarjeta ni internet.

- **En Geeper** (`src/components/dibujo.tsx`): Trabajos, Webs, Invitaciones, Juegos, Estadísticas y «No encontramos esa página».
  Se carga aparte, con los colores del tema, y los lectores de pantalla lo saltan. Avatares no lleva: ningún objeto lo dice.
- **En las webs nuevas** (`src/lib/webs/dibujos.ts`): si la portada no trae foto, sale con uno según el negocio. Restaurantes y
  belleza no: lo que necesitan es su foto. Se cambia o se quita en la tarjeta «Portada». Las webs que ya existían no cambian.
- **Cada web lleva sólo el suyo** (~18 KB) en `web.js`, con su licencia. Los archivos de `public/dibujos/` se hacen con
  `pnpm dibujos:web` al subir la versión; `tests/webs-dibujos.test.ts` avisa si quedaron viejos.
- **En «Diseñar a mano»** el lienzo no corre código: se ve su lugar marcado, y el dibujo en la vista previa y al publicar.

**Lo que no se usa:** los videos (Hyperframes dibuja cuadro por cuadro y estas figuras van con el reloj del navegador) ni las
pantallas de trabajo diario. Para dibujar una figura propia están las skills `hairline-create` y `hairline-adopt` (`skills-hairline`).

## 111. De Astryx, el sistema de diseño de Meta, se usan las reglas y no los componentes (2026-12-24)

**Decisión:** `meta/astryx` (MIT) no entra como dependencia. Geeper, Farol, Booka y Rumbo ya tienen su interfaz, está en beta y su propia guía
dice que una app que no lo usa se quede con la suya. Entran las reglas que Meta comprueba solas y que aquí fallaban.

- **Enter no manda mientras se compone una letra** (tilde con tecla muerta, dictado, japonés): `componiendo` en `src/lib/teclado.ts`, en todo
  campo que use Enter. Antes sólo lo miraban dos.
- **La letra llega a 4,5:1 en los dos modos.** En claro no llegaban el verde, los tonos 400 de rojo, rosa, ámbar y esmeralda ni los enlaces
  en azul de acción; se corrigió en `tema-claro.css`, sin tocar las pantallas.
- **`tests/legible.test.ts`** mide los colores de letra que se usan de verdad y busca un Enter sin cuidar. En ShadyAI van en `INTERFAZ`.
- **Para una app nueva de React o para consultar un componente:** comando `astryx` y su skill (`skills-astryx`, timer diario).

**Lo que queda a decidir:** el blanco sobre el azul de los botones da 3,65:1 en oscuro y 4,02:1 en claro. Es el azul de `DESIGN.md`: no se cambió.

**Lo que no se usa:** su motor de paletas (las marcas y las webs ya corrigen el contraste con `colores-marca.ts`), sus temas y sus plantillas
en «Webs», que son de React y el editor no sabe abrir.

## 112. Webs «Con vida» y piezas con movimiento (2026-12-24, ideas de React Bits)

**Decisión:** de `DavidHDev/react-bits` se toman ideas, no código. Su licencia (MIT + Commons Clause) deja usar los componentes dentro de un
producto, pero no redistribuirlos, ni en paquete ni portados; este repo es público y arma webs para otras personas.

- **«Con vida»** es el movimiento de las webs nuevas: el título entra palabra por palabra, las listas en cascada y las preguntas se abren suave.
  Las que ya existían siguen con el suyo; se cambia en «Movimiento al bajar». Todo es CSS; las palabras se separan al armar la página.
- **«Con movimiento»** en «Diseñar a mano» (`src/lib/webs/efectos.ts`): cinta de palabras, título que cambia, números que suben, fotos que se
  deslizan, tarjetas que se apilan y portada con puntos. «Pídeselo a la IA» también las usa. Cada página lleva sólo el código de las suyas.
- **Límites:** nada de WebGL ni bibliotecas nuevas. La cinta tiene pausa, las palabras paran en la última y los puntos no gastan en reposo. Con
  «Ninguno», sin JavaScript o con movimiento reducido, todo queda quieto y a la vista (`tests/webs-efectos.test.ts`).
- **En otros repos con React** sí se instalan los componentes: comando `bits` de la PC, que ShadyAI también puede usar. En Geeper se niega.

## 113. Doce estilos de web y el revisor de Hallmark (2026-12-24, Hallmark de Together AI)

**Decisión:** de `Nutlope/hallmark` (MIT) se usan sus materiales y sus reglas. Su código no entra en Geeper.

- **Nueve estilos nuevos** (`src/lib/webs/catalogo.ts`): Huerta, Velada, Bosque, Galería, Agua, Vitrina, Cancha, Fruta y Consulta.
  Salen de sus temas garden, spore, hedgerow, studio, refract, terrazzo, sport, squeeze y dose. Cada uno trae colores, letras
  y `rasgos` (esquinas, sombras, bordes). Un estilo es un material: no decide qué secciones hay.
- **El estilo se elige solo** con `temasPara`: pesa lo que dice el nombre y la descripción del negocio, después su rubro, y entre
  empatados reparte por el nombre, para que dos negocios iguales no salgan iguales. En «Elige un estilo» van los tres mejores
  primero. «Cálido» sigue disponible, pero ya no se recomienda: crema con letra de revista es lo típico de una web hecha por IA.
- **Todas las webs guiadas** (también las viejas, al volver a armarse): la portada sin foto llena la primera pantalla, el pie se
  reparte a lo ancho, nada se sale de lado y un color de marca casi igual al fondo se ajusta para que el botón se vea.
- **«Antes de publicar»** pide confirmar las cifras que parecen prueba («más de 500 clientes»). Es un aviso, no frena.
- **Catorce familias de letra** más en `public/fuentes` (872 KB, OFL). `tests/webs-temas.test.ts` exige contraste AA, letra local y
  nombre en los dos idiomas a cada estilo.
- **Para revisar una página:** `mirar-web` corre también su revisor (`sloplint`) en el navegador, sin tarjeta.

**Lo que no se usa:** generar bocetos (pide la API de pago de Together), sus fotos de Wikimedia (la web lleva las del negocio) y
sus reglas que chocan con la identidad de cada producto. El revisor marca la sección «Objeto que gira» por tener dos piezas fijas
arriba: es a propósito, y ahora deja libre el alto del menú.

## 114. Las carpetas se abren con rustyfiles si está instalado (2026-12-24, gelenmedya/rustyfiles)

**Decisión:** todo lo que abre una carpeta en Geeper pasa por `src/lib/explorador.ts`: usa rustyfiles (MIT, sin telemetría) si está y, si no
o si no arranca, el explorador del sistema. No hay ajuste que cambiar: al desinstalarlo se vuelve al de siempre.

- **«Mis creaciones de Geeper»** (`src/servicios/mi-carpeta.ts`): copias de lo terminado en `<marca>/<tipo>/<fecha y nombre>`, sacadas de la
  Biblioteca. Son copias y no los originales: Geeper lee sus archivos por ruta y mover uno rompería el proyecto. Las hace el worker cada 2 min.
  Lo que la persona borra, mueve o cambia se respeta. Con menos de 10 GB libres deja de copiar y avisa. **Nunca dentro de OneDrive**: puede haber
  datos de clientes; si Documentos se sube a la nube, va en la carpeta personal.
- **Un botón hace todo:** «Instalar y dejar todo listo» en Inicio (hasta que se usa o se dice «Ahora no») o en Configuración → General.
- **Cómo se instala** (`src/lib/instalar-explorador.ts`): instalador oficial de la última versión, comprobado con la
  huella SHA-256 que publica GitHub. Windows (también desde WSL), Mac y Linux.
- **Instalado desde Geeper, queda de predeterminado** (2026-12-29, lo pidió el dueño; antes no se tocaba). En Mac, solo: «Mostrar en Finder»
  de cualquier app pasa a rustyfiles. Abrir carpetas también se pide, pero macOS 27 lo rechaza para cualquier app y siguen en Finder.
  En Windows, Geeper abre rustyfiles al terminar y su primera ventana lo pregunta: un «Sí». **Geeper no escribe esas claves del registro**:
  rustyfiles dejó de hacerlo sin preguntar porque Defender lo tomaba por un troyano, y le pasaría a Geeper.
  En Linux, solo: queda como el programa que abre las carpetas (`xdg-mime`), sin administrador y sólo para esa persona. Se abre su AppImage en
  `~/.local/share/rustyfiles-app` para no depender de FUSE. rustyfiles en Linux es beta.
- **Sólo donde abre:** en macOS anterior al 26 no se ofrece, y en Linux se mira con `ldd` que no falte ninguna biblioteca. Si falta, se dice cuál y no se cambia nada: un explorador
  predeterminado que no abre deja a la persona sin poder ver sus carpetas.
- **La prueba real** es `scripts/escritorio/probar-explorador.ts`; cambia el explorador del equipo, así que sólo corre en GitHub.
- **Para deshacerlo**, en los ajustes de rustyfiles y antes de borrarlo.
- **El instalador todavía no lleva firma** y Defender puede marcarlo (issue 1200 de su repo). Si lo bloquea, Geeper lo dice y no lo esquiva.
- **Para sumar algo que abra carpetas:** `abrirCarpeta(dir)` o `mostrarArchivo(archivo)`, nunca `explorer.exe`, `open` o `xdg-open` a mano.

## 115. Sin emojis ni brillos: la IA los quita sola y la persona, con un toque (2026-12-24, unslop de Damir Sokolovsky)

**Decisión:** de `heydamir/unslop` (CC BY 4.0) se usan sus señales, escritas de nuevo y con su crédito. Su código no entra en Geeper.

- **Lo que escribe la IA del diseñador de webs** sale sin emojis, «!!», brillos de neón ni degradados morados (`src/lib/webs/limpieza.ts`),
  salvo que la persona los pida o su página ya use emojis.
- **Lo que escribió la persona no se toca solo:** en «Publica», una tarjeta muestra cada texto antes y después, y «Arreglar» los limpia
  todos. Se puede deshacer. En una copia de su propia web no se propone; una diseñada a mano sólo lleva el aviso.
- **En la interfaz de Geeper** van los iconos de `iconos-secciones.tsx`, nunca un emoji. `tests/aspecto-ia.test.ts` lo exige en las pantallas
  y en los textos de los dos idiomas.
- **En todos los repos de la PC:** la skill `unslop` se pone al día sola (`skills-unslop`, timer diario) y `revisar-ui` avisa de estas señales
  al escribir código, sin gastar IA.

**Lo que no se usa:** su video del antes y después ni las imágenes generadas para la portada: se hacen sólo si se piden.

## 116. Un Wan2GP colgado se cierra solo, pero no se relanza (2026-12-24)

- **Límite:** 30 minutos sin señales (`GEEPER_WAN2GP_SIN_SENALES_MIN` lo cambia). Son señales la salida del proceso, que crezca `ckpts/` y, en
  Linux, que el proceso lea o escriba en el disco (así no se corta la carga lenta de un modelo). El uso de CPU no cuenta: un proceso colgado
  en CUDA también lo gasta.
- **La espera de la tarjeta no cuenta**, tampoco dentro de `gpu-solo`: se sabe por el aviso de `gpu-lock` y por el PID que anota en `.gpu.lock.owner`.
- **El trabajo queda «fallido»** con `Wan2gpColgado`. Los flujos que prueban otro camino cuando algo falla (voz escena por escena, modelo más liviano,
  la escena siguiente) dejan pasar ese error: sólo la persona relanza un trabajo de tarjeta.

## 117. Seguridad de los repos: señales sin IA y arreglo comprobado (2026-12-24, método de ARTEX)

[ARTEX](https://github.com/BaaRai/ARTEX) es un agente que hace pruebas de intrusión solo. Se tomó su método, no su código: es AGPL-3.0 (Geeper es
Apache-2.0) y está hecho para atacar sistemas en línea.

- **ShadyAI → «Seguridad»** muestra, por repo, claves guardadas en git, dependencias con fallos conocidos y código riesgoso. Lo corre
  `revisar-seguridad` en Linux con gitleaks, osv-scanner y opengrep: sin IA, sin tarjeta y sin conexión (la base de avisos se baja entera antes).
- **Se revisa solo** una vez al día, al integrar un cambio, y a la hora si hay commits nuevos (`src/servicios/shady/seguridad.ts`, `tocaRevisar`).
- **Son señales, no fallos.** El pedido de arreglo exige comprobar tres cosas antes de tocar algo: que se llega ahí, que el dato lo controla
  alguien sin permiso y que ganaría algo. Lo que no pasa se descarta citando la línea.
- **Nada desaparece solo.** Si una herramienta falla, lo suyo queda como estaba y se avisa. Lo que la persona deja así vuelve si aparece algo nuevo.
- **Nunca se guarda el valor de una clave.** Una que sólo está en la historia de git no se manda a la IA: la tiene que cambiar la persona.
- **Reglas de código:** sólo las de seguridad con confianza media o alta. Con todas, este repo daba 5.912 avisos; así da unos 30. Son de
  `semgrep-rules`, de uso interno: no se copian al repo ni se empaquetan.
- **Arreglado de paso:** el descifrado de las cuentas de redes exige la etiqueta completa de 16 bytes, y las acciones de terceros que publican los
  instaladores van fijas a un commit.

**Lo que no se usa:** la plataforma (Docker con acceso al sistema, PostgreSQL y mucho gasto de IA), los escáneres contra sitios en línea ni sus guías
de ataque. Los PR de copias ajenas y el texto de fuera ya estaban frenados y delimitados en el tablero (§91).

## 118. Textos que no suenan a IA y publicación para LinkedIn (2026-12-25, linkedin-agent-skill de Jake Schincariol)

**Decisión:** de [linkedin-agent-skill](https://github.com/Jakeschincariol/linkedin-agent-skill) (MIT) se usa el método, reescrito en español y
dentro de lo que Geeper ya tenía. Sus once skills y sus dos scripts de Python no entran.

- **Lo que escribe la IA para publicar** (títulos, descripciones, ganchos y mensajes a clientes) sale sin caracteres invisibles y con comas en vez de
  rayas (`src/lib/texto-natural.ts`), y el pedido lleva `REGLA_NATURAL`. Los emojis unidos y las banderas se respetan: el original los rompe.
- **Lo que escribió la persona no se toca solo.** Antes de publicar se avisa de caracteres invisibles (con «Limpiar el texto»), frases hechas y, en
  Facebook, de pedir «me gusta» o etiquetas. Ninguno impide publicar.
- **Ganchos:** diez de sus 21 formas (`src/lib/marketing/ganchos.ts`), cada una con lo que la arruina. Quedaron fuera las que piden vivencias que el
  video quizá no cuenta: llevarían a la IA a inventarlas.
- **«Texto para LinkedIn»** en Publicar: tres comienzos para elegir, el resto para corregir y el enlace aparte, para el primer comentario. Avisa de
  las cifras que no están en el video ni en los datos del negocio.
- **Diagnóstico** de un perfil de LinkedIn: titular y las dos primeras líneas del «Acerca de».
- **Asistente y ShadyAI:** guías para LinkedIn, responder comentarios y sacar varias publicaciones de un video.

**Lo que no se usa:** la nota de «qué tan humano» es un texto: son reglas pensadas para el inglés y no predicen lo que dice un detector. Tampoco se
publica en LinkedIn ni se leen sus comentarios: automatizar una cuenta personal va contra sus condiciones. El carrusel en PDF y el calendario
semanal no se sumaron: el primero no es video y el segundo ya está en Anuncios.

## 119. Lo que queda a la vista al publicar (2026-12-25, idea de BLA)

**Decisión:** de [BLA](https://github.com/qybaihe/bla) (MIT) se usa sólo la idea de mirar lo que se publica, escrita de nuevo en `revisar-seguridad`.
BLA ofusca programas para que una IA gaste de más al leerlos; aquí no se ofusca nada.

- **Qué busca:** mapas de código con el código original, claves privadas que llegan al navegador y archivos privados (`.env`, llaves, bases de datos)
  en `public/` o en un paquete. Sale en ShadyAI → Seguridad, en todos los repos.
- **Dos miradas.** En el código, siempre (`exposicion:…`). En el build de producción, sólo si hay uno en esta PC (`build:…`): el de Farol, Booka y
  Delfín lo hace Vercel, así que la pantalla dice cuándo no hubo build. Si el build se borra, lo hallado se conserva.
- **Lo que es público a propósito no avisa:** la clave «anon» de Supabase, las de Google para el navegador y los mapas de `.next/server`.
- **En una app instalable se mira el paquete final** y no `.next*/standalone`: ese paso intermedio trae `.env.local`, y el empaquetador lo deja fuera.
- **El `tipo` sigue siendo «codigo»:** la app instalada lee el mismo archivo con el esquema de antes, y un tipo nuevo le vaciaría la pantalla.

**Lo que no se usa:** la ofuscación. El código de Geeper es público y la parte valiosa de los otros productos corre en el servidor. Además agranda
los archivos y vuelve ilegibles los errores. Tendría sentido en un programa cerrado que se entregue a clientes.

## 120. «Video de modelo»: un clic, tres trabajos encadenados (2026-12-25)

**Decisión:** `/video-modelo` (`src/servicios/video-modelo.ts`) usa las piezas que ya había: avatares, Qwen Edit, las tomas de «Una escena de
acción», `musica.generar` y `render.entregar`. No hay un camino nuevo para la tarjeta.

- **Tres trabajos en la cola:** `modelo.crear` (avatar, fotos, elección y tomas), la música y el video final. Si uno se corta queda
  «interrumpido» y se relanza ese; `modelo.crear` no repite lo que ya está en `build/modelo/`.
- **«Las mejores» son las de cara más clara** (YuNet, en CPU). No revisa manos ni cuerpo; una foto mala con buena cara puede pasar.
- **Cada foto es una toma de 5 s sin cortes** con Wan 2.2 I2V 14B. Entre una toma y otra sí hay un corte: parten de fotos distintas.
- **Temas y rasgos en listas cerradas, sin texto libre:** la persona siempre es adulta, inventada y va vestida.
- **Elegir a la persona es opcional:** los retratos son una propuesta de «Avatares» (`avatar.proponer`). El elegido se copia a
  `build/modelo/retrato.png` al pedir el video, y sólo vale si salió de los mismos rasgos, tema y estilo.
- Sin medir con la tarjeta: el tiempo que se muestra es una estimación.

## 121. «One-shot»: una imagen y un clip continuo del largo que se pida (2026-12-26)

**Decisión:** `/one-shot` (`src/servicios/one-shot.ts`) usa las piezas de «Una escena de acción»: `filmarToma`, `guardarAccion`,
`musica.generar` y `render.entregar`. Un trabajo (`oneshot.crear`) hace la imagen y el clip; con música, siguen la canción y el video final.

- **Más de 5 s con SVI 2 Pro** (LoRA con licencia MIT sobre Wan 2.2 I2V 14B, ya incluido en Wan2GP): la segunda pasada sigue desde el
  movimiento de la primera en la misma corrida. Seguir desde el último cuadro perdería la velocidad y se notaría un tirón. Baja 2,5 GB la primera vez.
- **`duracion` acepta de 5 s a 60 min.** Hasta 60 s es una corrida (13 pasadas, a unos 6 min cada una, sin medir). Lo que pasa de ahí va por tramos
  parejos de hasta 60 s, porque los cuadros esperan en la memoria: 10 min son 10 tramos y unas 14 horas. Cada tramo sigue desde los 17 últimos
  cuadros sin interpolar del anterior (`video_source`), con la imagen del principio de guía (`image_refs`). Los tramos terminados
  quedan en `build/one-shot/toma-<n>.mp4` y no se repiten. Con tantas pasadas la imagen puede irse alejando de la inicial.
- **«10 segundos» son 9,75 s** (157 cuadros): es lo que entra en dos pasadas. Un cuadro más pediría una tercera.
- **La imagen sale con FLUX 3** si está en el equipo y no se eligió otro modelo para los videos. Su licencia no permite uso comercial: queda
  anotada en la toma, y en un proyecto comercial el control de calidad la bloquea.
- **Sin modelo de reserva:** si Wan 2.2 14B no puede, el trabajo falla y lo dice; el 5B no llega a 10 s.
- Sin medir con la tarjeta: ni el tiempo ni cómo queda la unión de las dos pasadas. `wgp.py --dry-run` acepta los ajustes.

## 122. Las mismas personas en «Avatares», «Video de modelo» y «One-shot» (2026-12-26)

**Decisión:** «Avatares» es la única lista de personas. Las otras dos páginas eligen de ahí (`ElegirPersona`, `?avatar=`), y la tarjeta de
cada avatar pregunta qué video se quiere con él. No hay otra biblioteca ni datos nuevos guardados.

- **En «Video de modelo» sólo posa quien se creó ahí y no tiene retoques con texto libre** (`personaDe`; «Ampliar» sí vale). Se reconoce porque
  su descripción es exactamente una de las que arman las listas cerradas. De los demás no se sabe si son adultos e inventados, y ahí hay temas
  como «Sexy y moda». Si se cambian esos textos en inglés, los avatares anteriores dejan de reconocerse.
- **En «One-shot» sale cualquiera que no venga de una foto:** no se pone a una persona real en escenas de texto libre.
- **La imagen con un avatar sale con Qwen Edit** desde su retrato, no con el modelo de imagen elegido. La licencia del retrato queda en la toma.
- **El retrato se copia al pedir el video:** retocar o borrar el avatar después no cambia lo que está en la fila.
- **La misma opción elegida dos veces no repite el avatar.**

## 123. El avatar en 3D con esqueleto y movimientos (2026-12-26)

**Decisión:** «Hacer en 3D», en la tarjeta de cada avatar, son tres pasos en un solo trabajo (`avatar.3d`, `src/servicios/avatar3d.ts`):
su foto de cuerpo entero con Qwen Edit, la foto a 3D en detalle alto (§86) y el esqueleto con Blender (`py/blender/avatar_vivo.py`).

- **El cuerpo se dibuja con los brazos y las piernas separados y con ropa ceñida.** Con los brazos pegados o una falda larga no se
  distingue dónde empieza cada parte y el esqueleto deforma la ropa.
- **El esqueleto es propio y no usa la tarjeta:** 19 huesos puestos según la forma del cuerpo. No se sumó otro modelo de IA para eso.
  Si no distingue los brazos o las piernas, deja fuera los movimientos que los necesitan; si no reconoce a una persona, lo dice.
- **Seis movimientos dentro del mismo archivo:** quieto, saludar, hablar, caminar, bailar y celebrar. Salen también en FBX.
- **Límite conocido:** la boca, los ojos y los dedos no se mueven por separado; para que hable de verdad está el avatar en video.
- **«Volver a intentar» no repite la tarjeta:** lo hecho de cada pedido se anota en `avatares/<id>/3d/`. «Hacerlo otra vez» empieza de cero.
- **No se ofrece la «versión liviana»:** perdería los huesos.

## 124. Mosaico, vidrio, malla de color y relieve (2026-12-27)

**Decisión:** los cuatro estilos que más se nombran al pedir un diseño («bento grid», «glassmorphism», «gradient mesh» y «neumorphism»)
entran como dos estilos de web y una forma de acomodar los puntos. La interfaz de Geeper no cambia: sigue mandando `DESIGN.md`.

- **«Cristal»** es vidrio sobre malla. Las manchas y el fondo salen del color del negocio (`src/lib/webs/malla.ts`) y se oscurecen hasta que el
  texto llega a 4,5:1, también dentro de una tarjeta. Sólo el menú desenfoca lo que pasa por detrás; en las tarjetas no se nota y gasta.
- **«Relieve»** es neumorphism con lo que le falta: los botones llevan color o borde, porque sólo con sombra no se distinguen.
- **«Mosaico»** es otra versión de «Beneficios», sirve en todos los estilos y es una columna en el teléfono. Sale sola cuando la marca
  trae cuatro cosas o más en su catálogo.
- **Automático:** `temasPara` los recomienda por lo que hace el negocio, y «Pídeselo a la IA» los entiende por su nombre de diseño.
- **Por su nombre, sin depender de la IA** (`src/lib/webs/estilos-nombrados.ts`): el estilo y el mosaico se aplican aunque el modelo no los
  devuelva, y si el pedido es sólo el nombre no se llama a ninguno. Una copia fiel de otra web conserva su diseño, y el chat lo dice.
- **En los demás repos:** skill propia `estilos-visuales` (`~/.claude/fuentes-propias/`), que ShadyAI también ve. Booka, Delfín y Rumbo
  conservan su identidad y sólo toman el mosaico, en una pantalla cada uno. Farol no cambia: su guía prohíbe vidrio y degradados.

## 125. Skills en reposo, y qué se tomó de las 30 skills de moda (2026-12-27)

**Decisión:** no se instala ninguna de las que faltaban. Claude Code recibe en cada conversación la descripción de todas las skills
instaladas; en esta PC eran 185 y unos 13.400 tokens, y en 530 sesiones se usaron 14 veces. Sumar más empeora justo eso.

- **Reposo** (`src/servicios/shady/reposo.ts`, ShadyAI → Plugins → «Peso de tus skills»): los paquetes de Blender, consola, bolsa y negocio
  van sólo con su nombre (`skillOverrides: "name-only"` en `~/.claude/settings.json`). Se siguen usando solos o con «/». Baja a unos 7.900.
- **Una de cada paquete conserva su descripción** (`entrada`), para que el pedido llegue al paquete correcto.
- **No mueve archivos ni pisa lo ajustado a mano**, y si el archivo de ajustes no se entiende, no lo escribe.
- **Lo nuevo entra en reposo solo** (`mantenerReposo`): si la mayoría de un paquete ya lo está, sus skills nuevas también, al abrir Plugins.
- **Sólo cuenta para Claude Code.** Codex no tiene este ajuste. Las skills de plugins tampoco lo admiten.

| Ya estaban, o su función ya está cubierta | Con qué |
|---|---|
| Matt Pocock, Taste, Archify, Humanizer, HyperFrames, REA, Anthropic Skills, OpenMontage, ECC (curada) | Instaladas |
| Ponytail, Karpathy | `nano-coding` |
| Superpowers, Agent Skills, gstack, GSD, BMAD | Skills de Matt, `verification-loop`, `revision-seguridad` |
| Graphify, Understand Anything, Diagram Design | `archify-mapa` y `archify` |
| Claude-Mem | La memoria propia de Claude Code |
| Caveman, Headroom | `ahorro.ts` y `compactar.ts`; Headroom además se pone en medio de todo lo que se envía a la IA |
| UI UX Pro Max, Impeccable | `design-taste-frontend`, `hallmark`, `unslop`, `revisar-ui`, `mirar-web` |
| PPT Master | Skill `pptx` |
| Marketing Skills | Marketing por negocio, `founder-*`, `seo` |

**Quedan fuera:** Agent Reach (`docs/PLAN-REPOS.md`) y Last 30 Days, que para leer X pide las cookies del navegador; Career Ops (buscar
empleo) e I Have ADHD (estilo de respuesta), porque no aportan a estos productos.

**Ideas tomadas, reescritas aquí:**

- **De Impeccable** (Apache-2.0): cinco reglas en `revisar-ui`, para todos los repos (letra de 10 px o menos, rebote, texto justificado,
  letras pegadas y `:hover` que empuja). Se midieron antes en los cinco productos para que no hagan ruido. En Geeper nada mide menos de
  11 px y lo cuida `tests/legible.test.ts`.
- **De Marketing Skills** (MIT): antes de publicar una web, avisa si la portada no tiene botón, si vende y no dice cuánto cuesta, o si nadie
  responde las dudas (`decidirse` en `src/lib/webs/revisar.ts`). Son sugerencias; en una web diseñada a mano no se adivina.
- **De Last 30 Days,** nada: «No sé de qué hablar» y el radar de clips ya miran lo reciente de YouTube sin cuenta ni cookies.

## 126. Qwen4 con un adaptador para programar (2026-12-27)

**Decisión:** «Juegos → Mejor resultado» abre Qwen4 35B con el adaptador «Fable 5 Coding», y ShadyAI ofrece «Qwen4 35B Coding» para cambiar
repos y conversar. En el resto de Geeper no aparece: ahí las tareas son de escribir.

- **Por qué:** en 276 tareas de agente medidas por un usuario (discusión 6 del repo en Hugging Face), acertó 261–266 contra 251–254 del Qwen4
  normal, un 6 % más lento. Es una medición ajena, en inglés y a 8 bits; el autor avisa que no se espere mucho. Aquí no se midió.
- **Sólo el adaptador, no el modelo entero:** 100 MB sobre el GGUF que ya está. Los de 14 a 40 GB de su autor no abren sin la tabla n-gram aparte.
- **La conversión es propia** (`~/dev/video-tools/modelos/adaptadores/convertir-qwen4-fable.py`): el GGUF de Qwen4 une dos capas y el conversor de
  llama.cpp no une dos adaptadores. Comparada en siete capas con el modelo ya fusionado del autor: escala 1,000 y 0,02 % de diferencia.
- **En el «Automático» de ShadyAI va detrás de basalt y sólo para código.** basalt es más rápido y se usa sin el adaptador; el orden lo sigue
  moviendo lo que rinde cada uno (`rendimiento.ts`), que cada tanto prueba al menos conocido. Al cambiar un repo se elige a mano.
- **Los GGUF de Qwen4 van en el disco de Linux:** desde `/mnt/e` se leen a ~70 MB/s (6 min sólo en cargar). Los copia y comprueba
  `~/dev/video-tools/modelos/adaptadores/copiar-qwen4-a-linux.sh`; los de E: siguen para LM Studio.
- **Los demás proyectos:** `ask_local` con `codigo: true` (MCP `local`) o `llama servidor codigo`.
- `GEEPER_ADAPTADOR_CODIGO=0` lo apaga. Sin el archivo, todo funciona como antes.

## 127. Grabar la pantalla, y qué se tomó de nueve programas abiertos (2026-12-27)

**Decisión:** «Grabar la pantalla» (`/grabar`, `src/components/grabador.tsx`) graba con el navegador y lleva lo grabado a un video de
demostración o a «Clips». El mismo grabador está dentro de «Nuevo video → Desde mi página». Sin dependencias nuevas; es una idea de Cap,
no su código.

- **En la app de escritorio se abre en el navegador.** La carcasa niega a propósito el micrófono y la captura (SEG-07) y eso no cambia.
  Además, desde WSL sólo vería las ventanas de Linux; el navegador de Windows ve toda la pantalla.
- **Sin cámara en una esquina.** Habría que dibujar cada cuadro en la página, y el navegador frena las pestañas que no se ven: justo lo
  que pasa mientras se muestra otra ventana.
- **La duración se anota al recibirla** (`anotarDuracion`): el navegador no la escribe y sin ella «Clips» leía 0 s. Se copia sin recodificar.
- **Tope de una hora:** lo grabado espera en la memoria de la pestaña hasta que la persona elige qué hacer.

De los otros ocho no se instala ninguno:

| Programa | Por qué |
|---|---|
| Open Generative AI | Lo local ya está (§35); el resto pasa por un servicio de pago |
| VoiceStudio | Geeper ya clona, diseña y traduce voces; es AGPL y sus voces de fábrica no permiten uso comercial |
| OpenSEO | Sus datos salen de DataForSEO, de pago. La revisión gratis de buscadores va en «Diagnóstico» |
| OpenWhispr | El dictado ya está en los chats (whisper en el procesador). Dictar en cualquier programa es una app aparte |
| AppFlowy, OpenProject | Notas, tablero y PR ya están en NoteCraft y ShadyAI; serían otro servidor que mantener |
| Cal.diy | Booka ya tiene márgenes entre citas, lista de espera, calendario y reprogramar; el proyecto no se recomienda para producción |
| Chatwoot | Delfín ya junta WhatsApp, Messenger e Instagram y se pausa cuando contesta una persona |

## 128. Cuatro movimientos con nombre: fundido, elemento compartido, magnificación y desenfoque (2026-12-27)

**Decisión:** viven en un solo archivo (`src/app/movimiento.css`) sobre lo que toda la app ya usa (`role="tabpanel"`, `.segmentado`, `#contenido`),
así que una pantalla nueva los tiene sin hacer nada. Sin bibliotecas: `<ViewTransition>` de React no hizo falta.

- **Fundido** (0,16 s) al cambiar de pestaña, de página o de captura. Se anima sólo lo que entra: un fundido entre páginas con la API del navegador
  dibuja una copia por encima del panel y del encabezado, y se nota al bajar.
- **Elemento compartido:** la pastilla de `.segmentado` se desliza con anclas de CSS. Anima `left` y `width`, excepción anotada en
  `tests/movimiento.test.ts`. El retrato de un avatar crece hasta su ventana y vuelve (`src/components/crecer.ts`).
- **Magnificación:** sólo los iconos del panel cerrado, con ratón. En el resto de Geeper estorba.
- **Desenfoque:** sólo en textos cortos que cambian (`.enfoca`), nunca en una pantalla entera.
- **En las webs que crea Geeper** hay cuatro piezas nuevas en «Con movimiento», y «Pídeselo a la IA» las entiende por su nombre técnico. Las fotos
  de las galerías listas se agrandan al tocarlas y el título de «Con vida» entra enfocándose.
- **En los demás repos:** skill propia `movimientos-clave` (`~/.claude/fuentes-propias/`). Farol, Booka y Rumbo llevan el fundido, la marca
  que se desliza (una copia que viaja sólo con `transform` y respeta el color de cada pantalla) y el desenfoque en textos cortos; Farol y Booka, los
  iconos que crecen en la barra contraída; Farol, la foto que crece en la galería. En dinero y fiscal la
  marca queda quieta.

## 129. Menú, llamado, pie y 404 que se eligen solos, y ocho galerías como referencia (2026-12-27)

**Decisión:** de las ocho galerías que ya cita `docs/PLAN-WEBS.md` se toma qué versiones existen y cuándo conviene cada una. Los diseños son
propios: no se guardan capturas ni se recorren esos sitios en lote (motionsites, unsection y 60fps lo prohíben).

- **Fallo corregido:** en el teléfono, el menú de partida escondía los enlaces y no había cómo llegar a ellos. Ahora todos se abren con un botón, se
  cierran con Escape y lo de atrás queda inactivo. Las webs ya creadas lo reciben al cambiarlas o descargarlas; las diseñadas a mano, no.
- **Versiones nuevas** (`src/lib/webs/variantes.ts`): menú flotante y con el nombre al centro (tres enlaces como mucho), llamado con todas las formas de
  escribir, y pie con el nombre gigante. Su tamaño se calcula por el ancho de cada letra, sin JavaScript.
- **Automático:** `varianteInicial` elige con los datos del negocio: el llamado con contactos sólo si hay dos o más, y el nombre gigante sólo si es corto. El mismo
  negocio recibe siempre lo mismo; «Otra versión» lo cambia.
- **`404.html`** en cada web, con su estilo y sus letras adentro del archivo, porque puede salir en cualquier carpeta. No va en las copiadas de otra web:
  desentonaría.
- **Cinco partes nuevas**, dos versiones cada una salvo «lugar»: opiniones, equipo, fotos, con quién trabajas, y dónde estás y horario. La dirección agrega sola la
  última (enlace a Google Maps, sin incrustar nada de fuera) y «mostrar mi trabajo» agrega la de fotos. Lo que nadie escribió queda como pendiente: no se inventan
  opiniones ni personas, y una parte vacía no se publica.
- **Fotos desde la pantalla:** portada, equipo, logos y galería. El navegador las achica a 1600 px antes de subirlas, y eso les quita el lugar donde se tomaron.
- **Portada «Luz»** (la primera opción en un lanzamiento) y **franja de aviso** sobre el menú. El tono de la luz se calcula para que la letra pase 4,5:1 con cualquier color de marca.
- **Fuera:** los prompts de motionsites y el MCP de 60fps, que son de pago; ventanas emergentes y boletín, que estorban o piden un servidor.
- **En los demás repos:** skill propia `referencias-ui` (`~/.claude/fuentes-propias/`): qué versión elegir, dónde mirar y qué no puede faltar.

## 130. Páginas vigiladas, turnos de voz y clips en lote (2026-12-27, ideas de seis repos)

El dueño pidió aprovechar Pipecat, Firecrawl, OpenShorts, Uptime Kuma, Invoice Ninja y n8n. Ninguno se instala: cada uno es un servicio
aparte que ocuparía memoria todo el día, y lo que faltaba cabía en código propio sin dependencias.

| Repo (licencia) | Qué se tomó | Dónde |
|---|---|---|
| Uptime Kuma (MIT) | Reintentar antes de avisar, avisar sólo al cambiar de estado y mirar el certificado | `src/lib/vigia.ts`, `vigia-disco.ts`; Sistema → «En línea» |
| Pipecat (BSD-2) | Confirmar la voz, no cerrar una frase a medias y callarse si la persona habla encima | `src/lib/turno-voz.ts`; dictado y voz de ShadyAI |
| OpenShorts (MIT) | Varios clips por video en vez de uno | `clips-de-una-vez.tsx`; Clips, paso 2 |
| | La frase del principio de cada clip, opcional. Se escriben todas antes de crear los clips: la IA no espera si la tarjeta está ocupada. Su acercamiento automático no se copió: la plantilla ya da un golpe de zoom en cada corte | `clips-de-una-vez.tsx` |
| Firecrawl (AGPL-3.0) | Sólo la idea de leer más de una página del sitio. Su código no se copia: la licencia obligaría a la de Geeper | `paginasUtiles` en `negocio-desde-link.ts` |
| n8n (Sustainable Use) | Nada: Programadas, el piloto y Workflows ya hacen ese trabajo, y «Programas» lo maneja si alguien lo instala | — |
| Invoice Ninja (Elastic) | Nada: la facturación vive en Farol y Booka, con las reglas de Costa Rica | — |

- **La vigilancia va encendida** con las páginas de «Mi negocio»: una petición cada 5 minutos, sin bajar el contenido. A la tercera falla
  seguida avisa en la campana. Si ninguna abre, primero comprueba que la PC tenga internet. Pedir entrada (401, 403) cuenta como en línea.
- **Sólo vigila mientras Geeper está abierto.** Vigilar con la PC apagada pide un servicio en la nube.
- **El umbral de voz sale del ruido del lugar** (lo más bajo que se oyó en 3 s), no de un número fijo: con un ventilador no se daba cuenta
  de que la persona había callado. Para interrumpir hay que hablar bastante más fuerte que la voz de Geeper en los parlantes.
- **El lote de clips no inventa ganchos**: pedirlos a la IA usa la tarjeta; se agregan después en el editor.

## 131. Que te encuentren Google y la IA, y clientes posibles (2026-12-27, ideas de claude-seo, geo-seo-claude y Sellbird)

**Decisión:** de cinco colecciones de marketing se suma lo que Geeper no tenía, dentro de «Diagnóstico». Ninguna se instala.

- **Google y los asistentes** (`src/lib/diagnostico/buscadores.ts`, método de claude-seo y geo-seo-claude, MIT): siete revisiones nuevas, sin IA. Las dos
  colecciones se contradicen y se sigue a claude-seo, que cita la documentación de cada empresa: quien decide si apareces es OAI-SearchBot,
  Claude-SearchBot y PerplexityBot. Bloquear GPTBot, ClaudeBot o Google-Extended no resta: sólo sirven para entrenar.
- **No se pide `llms.txt` ni se pone nota de «qué tan citable»:** Google dice que lo primero no influye y lo segundo es una regla sin comprobar.
- **Las webs que crea Geeper** dicen qué negocio son (nombre, descripción, ciudad y enlace) y llevan título y texto para compartir. El teléfono y el
  correo no van en esos datos, como ya estaba decidido. Sin mapa del sitio: al armarla no se sabe en qué dirección quedará.
- **Cada semana, solo:** el worker revisa la página de cada negocio si nadie la miró en siete días, una a la vez y sin trabajos en marcha. Avisa en la
  campana sólo si algo que estaba bien ahora está mal. Se apaga en la misma pantalla. «En línea» mira si la página abre; esto, si está bien.
- **Clientes posibles** (`src/lib/clientes.ts`): la idea es de Sellbird (AGPL-3.0: ningún código). Busca en OpenStreetMap, gratis y sin cuenta; al mapa van el
  lugar y el tipo de negocio, nada de la persona. Sin cadenas. «Sin página en el mapa» no es «sin página», y el mensaje lo dice así.
- **Geeper no le escribe a nadie:** abre WhatsApp con el texto y la persona lo manda. No se busca el nombre ni el correo de quien decide, no hay
  secuencias ni seguimiento solo. A quien se descarta no se le vuelve a proponer.
- **Lo que no se sumó:** de claude-ads 3.0 (diagnóstico de cuentas con pauta), porque no hay cuentas pagadas de las que leer; de LinkedIn, porque §118 ya
  cubre lo mismo; posiciones, enlaces entrantes y volumen de búsqueda, porque piden servicios de pago.
- **Para los demás proyectos:** `pnpm diagnostico <enlace…>` hace la misma revisión desde la terminal.
- **Lo que no es una falta** (se vio al revisar Farol, Dimerso, Delfín y Rumbo): un caso contado en su propia página vale como opinión, una página de
  precios como precio y «Acerca de» como quién está detrás. La puerta de una aplicación (pide contraseña) no se juzga como página de ventas: sólo se le
  pide que diga qué es.

## 132. El ensayo de una escena de acción (2026-12-27, idea de cpp-motion-guide)

**Decisión:** «Una escena de acción» puede verse antes con formas simples («Ver un ensayo»), y lo que se ve es lo que se filma.

- **Por qué:** cada toma cuesta unos 6 minutos de tarjeta, y hasta verla no se sabía si la cámara y los cortes funcionaban.
- **Un solo plan:** la IA que reparte las tomas escribe también la maqueta, el recorrido y la cámara (`src/lib/ensayo.ts`). La cámara va en
  opciones cerradas y de ahí sale la frase para la imagen y el video (`fraseCamara`). Con ensayo, el trabajo usa ese plan y no lo piensa otra vez.
- **Lo dibuja el procesador en el navegador** (`src/lib/ensayo-dibujo.ts`), portado de cpp-motion-guide (Chase AI, MIT). Su motor en C++ pediría un
  compilador en cada PC. No usa WebGL ni dependencias.
- **La IA se equivoca con las coordenadas y se corrige sola:** un dato malo no descarta el resto, se pone el techo que falta debajo del sujeto, se
  aparta lo que lo tapa y dos tomas seguidas no repiten encuadre. Si una toma cambia de lado en pantalla, se pide el plan una vez más.
- **Hasta tres en movimiento:** el sujeto (naranja) y dos más (violeta), por si uno persigue o compite. Nunca tapan al sujeto ni se esconden detrás,
  y de lejos la cámara los incluye. Si la figura que elige la IA contradice su propia descripción, manda la descripción (`figuraDe`).
- **Límites:** no hay salpicaduras ni gestos.
- **«Copiar el movimiento de esta cámara» (en prueba, apagado de fábrica):** Wan recibe, además de la frase, un video guía (`src/lib/guia-camara.ts`,
  `py/guia_camara.py`). No es la maqueta, que copiaría las cajas: es la foto real de la toma movida según su profundidad con la cámara del ensayo, y el
  sujeto libre. Usa «Time to Move» de Wan2GP con el Wan 2.2 I2V ya instalado; VACE pedía bajar unos 37 GB. La guía manda en 2 de 8 pasos. Se hace
  con el procesador y, si la foto no da para eso, la toma se filma como siempre. Sin medir con la tarjeta: hasta comparar, no se prende sola.
- **Mientras se filma**, la página del proyecto muestra el ensayo, también si se pidió desde el chat.
- **En los demás repos:** comando y skill `ensayo-camara` (el motor en C++, sólo por procesador); los pone al día `skills-ensayo`.

## 133. Atajos a la vista y documentación al día, y qué se tomó de otros cinco repos (2026-12-27)

**Decisión:** al terminar una tarea, ShadyAI avisa si la IA saltó o borró pruebas, calló errores o apagó reglas. Y antes de usar una librería,
Claude Code puede leer la documentación de la versión que el repo tiene instalada. No se suman skills ni servicios (§125).

- **Atajos** (`src/servicios/shady/atajos.ts`, `shady-atajos.tsx`): se leen del diff, sin IA. Lo que sólo se movió no cuenta, y con el diff recortado
  no se afirma que se borraron pruebas. No impide integrar: a veces hay un buen motivo. «Pídele que lo arregle» manda el pedido armado.
- **Documentación** (`~/.local/bin/docs-al-dia`, con Context7): gratis y sin cuenta. Toma la versión de `node_modules` y el repo que declara el paquete.
  Sólo salen el nombre, la versión y la pregunta; rechaza preguntas largas o con forma de clave o correo. Codex trabaja sin red y no la usa.

| Repo | Qué se hizo | Por qué |
|---|---|---|
| Agent Skills (Addy Osmani) | La idea de no bajar la vara, hecha comprobación | Sus 26 skills repiten las que hay |
| Context7 | `docs-al-dia` | No había nada que lo hiciera |
| Graphify | `quien-usa` | Solo no alcanza: no vio 45 de 147 archivos que nombran la función, y varios eran usos reales (`await import`). Por eso los usos directos salen de `git grep` y del grafo sólo lo que se afecta de rebote |
| 21st | Fuera | Buscar pide cuenta, y gratis son dos copias al día. Ya están `astryx` y `bits` |
| Strix | Fuera | Pide Docker y mandar el código a un modelo; ataca una app encendida. Ya está `revisar-seguridad` |

- **Tablas sin RLS:** se probó buscarlas en las migraciones de Farol y Booka y no se agregó. Daba 183 avisos y en Farol esas tablas se cierran por
  falta de permisos (`docs/database/TENANT_ISOLATION.md` de ese repo).

## 134. Skills revisadas antes de obedecerlas (2026-12-27, SkillSpector de NVIDIA)

**Decisión:** ShadyAI → Seguridad suma «Skills de tus agentes». Casi todas las skills de esta PC se actualizan solas desde repos ajenos, y nadie
miraba si una traía algo malo. [SkillSpector](https://github.com/NVIDIA/SkillSpector) (Apache-2.0) corre sin IA y con la base de avisos ya bajada.

- **Sólo avisa de lo nuevo.** Tal cual, SkillSpector daba 18 skills de 170 como «no instalar», y ninguna de las señales graves resultó
  un problema al leerlas: eran guías que nombran el peligro para evitarlo. `~/.local/bin/revisar-skills` guarda lo ya mirado.
- **Una señal se reconoce por la línea que marca**, no por su número ni por las de al lado: editar otro párrafo no la repite.
- **Cada hora, sólo las que cambiaron.** Lo que no se pudo revisar se dice y nunca cuenta como sano. Nada se quita solo.
- **Llega después de actualizarse la skill**, no antes: avisa, no impide. Tampoco lee archivos de más de 200 KB ni entiende lo que hace el código.
- **Antes de instalar una ajena:** `revisar-skills <carpeta o https://…>`.

**De la misma lista:** claude-mem no se instala (engancha cada acción, gasta un modelo en resumirla y trae telemetría encendida); la idea de buscar en
sesiones pasadas quedó en el comando `recordar`, sin IA. Ponytail y Agent Reach siguen fuera (§125). FreeLLMAPI ya estaba: `freellmapi-al-dia`
lo actualiza con respaldo y vuelta atrás.

## 135. Las cinco skills «imprescindibles» de GitHub (2026-12-27: frontend-design, playwright, hyperframes, skill-creator, cloudflare)

**Decisión:** no se instala ninguna nueva. Cuatro ya estaban o estaban cubiertas; de cada una se tomó sólo lo que faltaba.

- **frontend-design (Anthropic):** la cubren `design-taste-frontend` y `hallmark`. `revisar-ui` suma tres señales suyas: etiqueta en mayúsculas
  con letras separadas, flecha «→» pegada al texto de un botón o enlace, y crema con terracota.
- **playwright (`playwright-cli`, Microsoft):** estaba sin actualizador. `skills-playwright` (timer diario) pone el comando y su skill desde el
  mismo paquete y vuelve a la versión anterior si la nueva no abre una página de prueba. No deja que Playwright borre los Chromium de otros.
- **skill-creator (Anthropic):** ya viene con Claude. Su validador halló una skill con el encabezado mal escrito, que Codex ignora: se corrigió, y
  Sistema → «Skills de los agentes» ahora avisa de ese fallo.
- **cloudflare:** son 25 skills para programar sobre su nube, que aquí no se usa. Lo único nuestro es Turnstile (Booka) y el túnel de Rumbo.
  Cuando Farol abra el alta con Turnstile (`ALTA-PUBLICA.md`), conviene leer `turnstile-spin` de `cloudflare/skills`.
- **hyperframes:** pasa de 0.9.27 a **0.10.79** (`HYPERFRAMES_VERSION`), con sus seis skills del mismo tag. Comparadas con dos proyectos ya hechos, por CPU:
  - Video entero de 42 s: audio idéntico muestra por muestra; imagen con SSIM 0,979 (mínimo 0,921). La diferencia es el remuestreo del zoom, de
    alrededor de 0,1 px y con la misma nitidez; no crece a lo largo del video ni se ve.
  - Otro de 40 s: `check` sin errores en las dos (la nueva suma avisos `duplicate_media_discovery_risk`, que no frenan), y el reproductor de «En vivo»
    da la misma duración, los mismos saltos y la misma imagen. No se probó dentro de la pantalla de Geeper ni con la tarjeta.
  - Cambia la huella de los renders y de los tiempos por palabra: cada proyecto se vuelve a calcular una vez. Para volver atrás, `git revert` del commit
    y `pnpm install`.

## 136. Seis repos de video de moda: qué ya estaba y qué se sumó (2026-12-27)

**Decisión:** HyperFrames, Whisper y yt-dlp ya son parte de Geeper. De los otros tres se tomó el método, no el código.

| Repo | Qué se hizo |
|---|---|
| yt-dlp | Se pone al día solo (`src/lib/ytdlp-al-dia.ts`): cada semana y, si un enlace falla por algo que arregla una versión nueva, en ese momento y se reintenta una vez. Si la nueva no arranca, vuelve la anterior. Tenía dos meses de atraso |
| video-use | «Medir el archivo terminado»: el QC avisa de pantalla en negro (≥ 0,3 s) y de partes mudas (≥ 2 s), sin bloquear. En 7 videos ya hechos no dio falsas alarmas y encontró uno con 3 s mudos al final |
| claude-video | «Primero los subtítulos que ya trae el video»: al buscar momentos se puntúa todo el material por lo que se dice y por las risas anotadas (`src/lib/habla-fuente.ts`), sin transcribirlo. Whisper sigue afinando los bordes |
| ffmpeg-skill | Herramienta de los agentes en todos los repos, no de la app: Geeper ya hace lo mismo por su cuenta |
| HyperFrames | Se subió de 0.9.27 a 0.10.79 después de comparar un video entero: ver §135. Publica varias versiones por día y algunas corrigen cuadros negros de la anterior: se cambia sólo con prueba |
| Whisper | Sin cambios: el repo de OpenAI no publica desde junio de 2025 y whisper.cpp con `medium` da los mejores tiempos medidos (`MODELOS.md`) |

- **Fuera de la app:** `skills-video` (timer diario) mantiene `ffmpeg-skill` y `mirar-video`, que le da a cualquier agente los fotogramas y el texto de un video con el
  Whisper de esta PC. No se usan Gemini, Groq ni OpenAI, que esos repos proponen por defecto.
- **No se instaló video-use:** pide ElevenLabs, que es de pago, y su trabajo lo cubren la skill `geeper` y las dos de arriba.
- **Los fundidos en los cortes no cambian:** ya son de 15 ms.
- **«Segunda mirada» también ve el video:** hasta seis imágenes de la revisión del último video, si es de la versión actual. Sólo las recibe la IA de esta
  PC («Automático» u Ollama); con un modelo de internet o de llama.cpp van únicamente las palabras, y la pantalla lo dice. Si el modelo no puede con ellas,
  se repite sin imágenes.
- **«Arreglar todo» corrige un final mudo** poniendo una canción libre acorde al tema (`musicaQueFalta`), como en los videos nuevos. No lo hace si ya hay
  música, si es un clip de una grabación o si el estilo va sin música: ahí decide la persona.

## 137. La IA ve y usa los programas, y «terminado» pide pruebas (2026-12-27, ideas de NOCA de NVIDIA)

**Qué es NOCA** (github.com/NVIDIA/NOCA, Apache-2.0, revisado en `0807956`): un agente de investigación que maneja escritorios enteros desde
una máquina virtual y un contenedor aparte. No se instala: pide otra máquina encendida y Geeper ya tiene una pantalla propia por programa (§85).
Se tomaron sus reglas; el código es propio y no suma dependencias.

**Decisión 1: el asistente de los programas ve la pantalla y usa el ratón y el teclado** (`src/lib/pantalla-control.ts`, `src/lib/pantalla-rfb.ts`).
Antes sólo servían los programas con canal de control. Ahora también LoopCraft, StencilCraft, FontCraft y NoteCraft, y los demás pueden
comprobar a la vista lo que hicieron. Si hay canal de control, se prefiere: es exacto y gasta menos.

- **Cada tanda va atada a la captura que la IA vio.** Si donde va a tocar ya cambió algo, no lo hace y vuelve a mirar.
- **Lo delicado espera el «sí»**, con esas acciones exactas. Lo marca la IA, y además Geeper lo reconoce solo (`riesgoDe`, §152): por lo que dice el paso
  (borrar, sobrescribir, descartar, enviar, publicar, pagar) y por las teclas (cerrar un documento, Supr sin escribir encima). Límite: si la IA describe
  mal un clic y también declara mal su efecto (§152), no se nota. Alt+F4 y Ctrl+Q están bloqueados siempre.
- **Si la persona toca el programa, la IA suelta el control** y sigue cuando pasan tres segundos sin tocarlo.
- **Tope de 80 tandas por pedido.** Fuera de un pedido, las herramientas no hacen nada. Sólo escuchan en 127.0.0.1 y con clave.
- **La captura se pide por franjas:** TigerVNC corta la conexión si junta más de 32 MB sin enviar, y la pantalla inicial pesa 44.
- **Un programa que ya estaba abierto no se cierra** para ponerle el asistente: se usa mirándolo, y no se pierde lo que tenía sin guardar.
- **ArtCraft, Avnac y Craft Anything** también, mirando su pantalla. Fuera quedan los programas abiertos en su propia ventana: ahí Geeper no ve nada.
- **Con un modelo de esta PC que ve imágenes** (Qwen4, Gemma 4), Codex hace de agente por el puente de ShadyAI y nada sale de la computadora. El modelo
  recibe las dos últimas capturas y ocupa la tarjeta sólo durante el pedido. Nemotron no se ofrece: mandaría capturas de lo que la persona tiene abierto.
- **Su conversación va en el panel de ShadyAI, no en una columna propia** (2026-12-28). La app ocupa el resto de la pantalla (`chat-programa.tsx`) y dibuja
  su chat en el panel (`panel-app.ts`), que se abre solo y al salir vuelve a como estaba. «En la app / En Geeper» elige dónde se hace lo pedido.
- **Un cierre sin explicación** se vio una vez. No fue el reloj: con saltos de −5 s a +27 h, Xvnc siguió vivo y su temporizador sonó a su hora. Desde ahora
  el registro dice si se cerró primero el programa o su pantalla.

**Decisión 2: en ShadyAI, «terminado» se comprueba sin IA** (`src/servicios/shady/evidencia.ts`), en todos los repos y en «Esta PC». El agente cierra con
una línea por cada cosa pedida y el comando que la prueba; ShadyAI mira si ese comando corrió, después del último cambio, sin error y sin
una tubería que esconda el fallo. No impide integrar: lo muestra antes de decidir.

- **Lo que falta se pide con un botón** («Pídele que lo compruebe»). Un cambio hecho con un comando (`sed -i`, un parche, un formateador) cuenta como cambio;
  uno hecho desde otro programa no se ve.

**Se descartó:** su planificador con varios agentes (Claude Code y Codex ya planifican), su registro en SQLite (los pasos ya quedan en el chat) y su
bloqueo de escritura con Landlock (Codex ya trae el suyo).

## 138. Avisar cuando la persona está en otra ventana, y no dormirse a mitad de un trabajo (2026-12-27, ideas de Veylit)

[Veylit](https://github.com/code-savan/veylit) (MIT) es una «isla dinámica» para Mac, en Swift. No se instala ni se copia código: se tomaron sus reglas.

**Qué faltaba.** El recuadro de tareas y la campana sólo sirven mirando Geeper. En otra ventana no había forma de saber que un video terminó, y si la PC
se suspendía sola el trabajo quedaba «interrumpido».

- **En otra ventana** (`src/components/avisar-afuera.tsx`, reglas puras en `src/lib/avisar-afuera.ts`): el título dice «43 % · …» y, al terminar, sale un
  aviso del sistema que lleva al resultado. Cada noticia una vez y al final: los pasos de un video, o una tanda de tareas iguales, cuentan como una. Un
  fallo se dice enseguida; lo que la persona detuvo, no.
- **Se calla** si la persona usa otra ventana de Geeper o graba la pantalla (`navigator.locks`, que el navegador suelta solo si la ventana se cierra).
- **El permiso se pide con algo en marcha**, desde el recuadro, y no al abrir Geeper. Se cambia en Configuración → General. La app de escritorio ya lo
  concede a sus páginas (`PERMISOS_GEEPER`). En el teléfono no hay aviso: Android y iPhone no dejan darlo desde una página.
- **La PC no se suspende sola con un trabajo en marcha** (`worker/despierta.ts`): la pantalla sí se apaga, y suspenderla a mano sigue funcionando. En WSL se le
  pide a Windows. Si el motor muere, el pedido se suelta solo. `GEEPER_DESPIERTA=0` lo apaga.

**Se descartó:** mandar un video al teléfono con un QR (en WSL la red de la casa no llega a Geeper sin abrir un puerto de Windows, y eso lo decide el
dueño), la isla siempre a la vista (el recuadro ya cumple y la barra de arriba es del encabezado), las mascotas y el historial de lo copiado.

## 139. Código repetido, funciones enredadas y pruebas que no avisan (2026-12-28, ideas de ub-mode de Robert C. Martin)

[ub-mode](https://github.com/unclebob/ub-mode) (MIT) es una skill de reglas que se apoya en tres herramientas del mismo autor (0BSD): `dryer`, `crapper` y
`mutator`. La skill no se instala: casi todo ya estaba (§90 y las reglas de Superpowers) y manda subir a la rama principal al terminar. Se usan
las herramientas, desde un comando propio que sirve en cualquier repo: `calidad-codigo` (`~/.local/bin`, sin IA, sin tarjeta y sin conexión).

- **`calidad-codigo`** mide todo el repo con cada `archify-mapa`. En Geeper se ve en ShadyAI → Mapas de código → «Código repetido»; «Juntar lo repetido»
  deja preparado el pedido, no lo empieza.
- **`--cambios`** dice qué copió o enredó un cambio. En Claude Code sale solo tras cada commit (nunca lo bloquea) y ShadyAI lo pide en `NANO`.
- **`--pruebas <archivo>`** cambia el archivo a propósito, de a un detalle, y dice qué cambios no notó ninguna prueba. Sólo a pedido: tarda minutos.

**Qué se hizo distinto y por qué**
- **La comparación es propia.** `dryer` compara todas las funciones con todas y no terminaba en un minuto en Geeper, Farol ni Booka. Con un índice da los mismos pares
  (comprobado contra el original) en 3 a 15 segundos.
- **Las pruebas con código alterado corren en una caja** (`bwrap`): copia del repo, sin red, sin `~/geeper-data`, claves, Docker ni tarjeta. Un «borra
  si…» invertido no puede tocar datos reales. Antes de medir se rompe el archivo entero: si las pruebas pasan igual, no lo cargan y se avisa.
- **No se mide el CRAP completo** (complejidad con cobertura): Geeper y Rumbo no tienen medidor de cobertura, y `crapper` lo instala con npm dentro de
  un `node_modules` de pnpm. Queda la complejidad, y se avisa sólo de lo que un cambio empeora: exigir menos de 10 en todo marcaría 1.235 funciones.
- **`tree-sitter-language-pack` va fijo en 1.x:** la 2 quitó una función que las tres usan.

**Se descartó:** `uml-viewer` (pide Clojure y Java, abre un agente de Grok sin permisos y no tiene licencia; Archify ya da los mapas), el registro de cada
acción y los topes obligatorios.

## 140. Geeper en el teléfono, con PhoneBox (2026-12-28)

Sistema → «Teléfono» convierte un iPhone o un Android en el panel de Geeper: se ve si está creando algo, llegan los avisos y se contesta lo que
necesita permiso. Usa [PhoneBox](https://github.com/ersinkoc/phonebox) (MIT, gratis, sin nube) en Windows. El teléfono no instala nada: abre
el panel en su navegador, por el Wi-Fi. Código en `src/servicios/telefono.ts`.

- **Un botón:** baja la versión fijada de PhoneBox (0.13.5), comprueba su huella antes de abrirla, la instala sin preguntas y la configura. Al subir de versión se
  cambian `VERSION` y `SHA256` juntos y se repite la prueba con un teléfono. El instalador no está firmado: por eso la huella va en el código.
- **Se conserva lo que la persona ya tenía en PhoneBox:** Geeper sólo prende la red local, el panel en el navegador y las preguntas, y suma una página.
- **Lo que se pregunta:** los permisos del asistente que usa programas y «¿Lo integro?» de ShadyAI. Vale la primera respuesta, en la PC o en el teléfono. Sin
  respuesta, o con una que no es ninguno de los dos botones, no se hace nada.
- **Las preguntas van como las de Claude Code** (`/api/hooks/claude/permission`): es la única tarjeta con respuesta que PhoneBox muestra en un navegador.
  Por eso arriba dice «Claude Code».
- **Los avisos llevan `wake`:** de 00:30 a 07:30 PhoneBox muestra sólo un reloj y, sin eso, el aviso no se ve.

- **«Dejarlo fijo» usa Tailscale** (gratis): certificado válido, sin advertencia, también fuera de casa y sin depender de la IP. Se publica en el 443,
  porque el QR de PhoneBox pone los nombres sin puerto; si Tailscale ya publica otra cosa ahí, no se toca. Pide una vez permiso en la cuenta del dueño y el teléfono necesita la app de Tailscale.

**Límites:** el panel tiene que estar abierto en el teléfono (un navegador no recibe avisos cerrado), el primer ingreso muestra la advertencia del certificado
propio y el teléfono conectado también puede usar los controles de la PC. Sólo Windows. **Se descartó** la app de iPhone de PhoneBox (hay que
compilarla en una Mac) y CarPlay (pide un chip o un certificado de Apple).

## 141. Lo que la persona corrige una vez queda como regla para todos los agentes (2026-12-28, ideas de aprende-skill)

[aprende-skill](https://github.com/soyenriquerocha/aprende-skill) (MIT) es una skill que revisa la conversación y guarda lo aprendido con el «sí» de la persona.
No se instala; se usan sus ideas desde un comando propio, `aprende` (`~/.local/bin`, sin IA y sin conexión), que sirve en cualquier repo. En Geeper se
ve en ShadyAI → «Lo aprendido».

- **De ahí salen:** una regla equivocada cuesta más que repetir una corrección, cada regla lleva su motivo y la señal de cuándo aplica, nada se borra (se
  retira) y las viejas se repasan. Aquí, a los tres meses sin confirmarla.
- **Vale enseguida sólo lo que dijo la persona:** el comando busca la frase citada en sus mensajes de los últimos dos días en ese repo, sin contar
  lo pegado. Lo que deduce una IA y lo que vale para todos los repos espera el «sí». En las copias de ShadyAI todo espera: un PR ajeno puede traer texto que
  parezca una orden.
- **Cómo llega a cada agente:** Claude Code, por ganchos; Codex y los modelos de esta PC, en el pedido que arma ShadyAI. Los agentes de ShadyAI proponen con
  una línea «Aprendido:» al cerrar.
- **La señal se usa de verdad:** si aparece en un comando, una ruta o un error, la regla se da en ese momento y una vez por sesión. Las demás van al empezar.

**Qué se hizo distinto y por qué**
- **Quién decide si algo es una regla:** el modelo que está en la conversación. En 1.613 mensajes reales, buscar frases («siempre», «no…») marcaba 82 y casi todos eran
  pedidos. El filtro que quedó sólo despierta la pregunta, y casi nunca.
- **No se anota cada error ni cada archivo editado tres veces:** de 857 comandos con error, los que se repetían eran sobre todo ruido.
- **Un solo almacén**, no una copia en `CLAUDE.md`, `AGENTS.md` y la memoria: así corregir o retirar una regla vale para todos.

**Se descartó:** su aviso al cerrar cada sesión, el alias `/learn`, el espejo `.aprende/` dentro del repo y crear skills a medio llenar.

## 142. Publicar a buena hora en las cuatro redes, y qué se usó de Zernio (2026-12-28)

[Zernio](https://github.com/zernio-dev) vende una API para publicar en redes. Se revisaron sus 14 repos públicos.

**Se usa**
- `social-media-benchmarks` (CC BY 4.0, con cita): las horas en que rinde más cada red y lo normal de interacción y de ritmo. Están copiadas como tabla en el código:
  Geeper no llama a Zernio. Son promedios de sus clientes, así que lo propio de la cuenta pesa en cuanto hay 8 videos medidos.
- `social-media-api-best-practices` (sin licencia, sólo la idea): el error 2207051 de Instagram y los píxeles que mira el Diagnóstico.
- `ad-conversion-tracking` (MIT): skill para todos los repos de la PC, con `skills-conversiones`, sin las partes que llevan a su servicio.

**Se descartó**
- Su API, SDK, CLI, MCP, plugin, `latewiz`, `unified-inbox`, `zernflow` y `ads-dashboard`: necesitan su servicio de pago, y Geeper ya publica directo en las redes.
- `is-bleeding`: publica en una página abierta el informe de cada sitio que revisa. El Diagnóstico avisa en local si hay píxeles de anuncios sin aviso de permiso a la vista.
- `madison` (Apache-2.0): sus reglas para leer pruebas de anuncios ya están en `src/lib/anuncios/lectura.ts`.

**Decisiones**
- Donde la red no programa, espera Geeper y no se busca un servicio en la nube: cuesta US$0 a cambio de tener la PC encendida.
- Con más de 6 h de atraso no se publica solo: una promoción vencida hace más daño que un aviso. Es el mismo margen de «Aprueba la semana».

## 143. «Qué funciona»: aprender de otras cuentas sin tener videos propios (2026-12-28, ideas de matriz-viralidad)

[matriz-viralidad](https://github.com/soyenriquerocha/matriz-viralidad) (MIT, © 2026 Enrique Rocha, commit `559ee4d`) son agentes que analizan cuentas con Apify y
Gemini, los dos de pago. Se usa el método y ningún archivo: `src/lib/referentes.ts` (puro), `src/servicios/referentes.ts` y `/que-funciona`, una pestaña de Redes.

**Qué hace.** Cada marca sigue hasta 8 cuentas. El worker las lee cada semana, sin IA, tarjeta ni bajar videos, y dice qué comienzos, duraciones y pedidos
destacan, cuáles ya usan todos y cuáles evitar. Eso entra en los pedidos a la IA de esa marca (`contextoNegocio`): sólo la forma, nunca un título ajeno.

**Decisiones**
- **Un video «destaca» si tuvo 1,5 veces la mediana de su cuenta**, y una forma se recomienda por la proporción que destaca frente a lo normal (intervalo de Wilson), con 5
  videos o más de 2 cuentas o más. La mediana del grupo, que usa el original, no encontró nada en 196 videos reales.
- **Sin dato no es cero**, y los videos de menos de 7 días no cuentan. Si nada marca una diferencia, la pantalla lo dice.
- **El comienzo sale del título.** YouTube traduce los títulos al idioma en que se pide la página; los originales vienen en el RSS del canal (15 últimos), y con ellos
  se elige entre la página en inglés y la española. En un canal de otro idioma pueden salir traducidos.
- **YouTube Shorts se lee de la página pública:** yt-dlp 2026.12.12 devuelve los Shorts sin vistas. Vale también para «Mira qué le funciona a otros».
- **Sin promesas:** comprobar un comienzo dice a qué se parece; no da probabilidades ni vistas. Avisa si repite 5 palabras seguidas de otro video.

**Se descartó:** Apify, Gemini, sus agentes y su plugin; deducir la emoción (no se puede sin IA) y la hora de publicación (§142). Medir el acierto de lo
recomendado queda para cuando haya videos publicados.

Los demás proyectos usan el comando `que-funciona` y la skill del mismo nombre, que corren este mismo código.

## 144. «Qué pregunta la gente»: temas con lo que se busca, se pregunta y se ve (2026-12-28, ideas de last30days)

[last30days](https://github.com/mvanhorn/last30days-skill) (MIT, v5.1.2) investiga un tema en redes y foros de los últimos 30 días. Se usa la idea, sin su código:
`src/lib/conversacion.ts` (puro), `src/servicios/conversacion.ts` y la tercera parte de Diagnóstico (`/diagnostico?ver=hablan`).

**Qué hace.** Con un tema de una o dos palabras trae lo que sugiere el buscador de Google, las dudas de los comentarios de YouTube y los videos con más vistas al
día. Cada cosa abre «Crear video». Los temas seguidos se miran solos cada semana desde el worker, y hay aviso si aparece una búsqueda nueva. La IA sólo entra al
pulsar «Dame ideas», y cada idea tiene que decir qué búsqueda o pregunta contesta.

**Decisiones**
- **Por tema, no por cuenta:** lo que destaca en otras cuentas es «Qué funciona» (§143).
- **Sale de la PC sólo el tema**, sin cuenta ni sesión. Si una fuente no responde, la pantalla lo dice y se conserva lo demás.
- **«Nueva» se compara con todo lo visto antes**, no con la última lista: las sugerencias cambian de orden cada día.
- **La fecha de un comentario se muestra con mes y año:** YouTube la da aproximada.
- **Un tema largo trae poco.** En la prueba real, «barbería» dio 7 preguntas y «pasteles por encargo», 1.

**Se descartó**
- Reddit (contesta 403 y no se salta el bloqueo), X, TikTok e Instagram (piden cuenta, cookies o un servicio de pago), Google Noticias (su RSS es de uso personal),
  GDELT (vacío o lento) y Bluesky (casi todo publicidad en español).
- Su plugin y su asistente: leen las cookies del navegador, ofrecen servicios de pago y bajan un programa ya compilado.

Los demás proyectos usan el comando `ultimos-30` y su skill: el motor original con Hacker News, GitHub, YouTube y Polymarket, dentro de una caja que no ve claves,
sesiones ni los discos.

## 145. Más claves a la vista y dependencias sin versión fija (2026-12-28, ideas de cyber-neo)

[cyber-neo](https://github.com/soyenriquerocha/cyber-neo) (MIT, © 2026 Enrique Rocha) es una skill de revisión de seguridad. De sus 81 patrones de claves, se probó con
gitleaks cuáles faltaban de verdad. Se suman a §117, sin pantalla nueva: salen en ShadyAI → Seguridad.

- **13 reglas propias** en `~/.local/lib/revisar-seguridad.gitleaks.toml`, sumadas a las de gitleaks: direcciones de base con contraseña, Discord, secretos de webhooks,
  Firebase, Azure y contraseñas literales, más Supabase, Resend, OpenRouter, NVIDIA, Groq y Vercel, que cyber-neo tampoco trae. Valen para el código, la historia de git,
  lo que se publica y el aviso al commitear.
- **Una contraseña literal sola no es «urgente»** (acierta por la forma del texto). No cuentan esta PC, los dominios de ejemplo, el relleno ni los datos de demostración.
- **«Dependencias sin versión fija»** (`sin-lock`): un `package.json` sin lockfile en su carpeta ni más arriba. Sin él, osv-scanner no revisa nada y no lo decía.
- **`revisar-seguridad --probar-claves`** comprueba cada regla con una clave inventada. Una versión nueva de gitleaks que no pase no reemplaza a la que hay.

**Se descartó** su escáner (se salta toda línea con `${` o `todo`), su informe y sus agentes: repiten lo que ya hay y gastan IA.

## 146. Tu grabación, editada sola (2026-12-28, ideas de Video Editor Architect)

[Video Editor Architect](https://github.com/soyenriquerocha/video-editor-architect) (Enrique Rocha, MIT, commit `ac8e7d8`) edita videos de alguien
hablando con Remotion y un agente de IA. A Geeper le faltaba justo eso: sacaba clips de algo largo y narraba ideas, pero no editaba una grabación propia.
Se trajeron las reglas, no el programa.

**Qué hace** (`/nuevo?modo=grabacion`, «Editarla sola» en Grabar la pantalla y `editar-grabacion <video>` en la terminal): importa la grabación entera
como versión 1 y guarda encima la «Edición automática». Todo en procesador, sin IA que invente nada. Código: `src/lib/director.ts` (puro) y
`src/servicios/grabacion.ts` (trabajo `grabacion.editar`).

- **Tomas repetidas** (`src/lib/tomas.ts`): se cortan solas únicamente si quitarlas no pierde nada (la siguiente frase la repite entera, o quedó a medias).
  Lo parecido pero distinto («el primer plan cuesta diez… el segundo cuesta veinte») se ofrece en el asistente y lo decide la persona. Vale para todo video
  con voz grabada, también los clips.
- **Una pausa donde suena algo** casi tan fuerte como la voz no se corta: puede ser algo que whisper no entendió. El asistente dice dónde escuchar.
- **Frases en grande** (`src/lib/destacados.ts`): cifras, preguntas, nombres y «la clave es…», tal como se dijeron. Sólo en español.
- **Ritmo** (`src/lib/ritmo-grabacion.ts`): tres opciones o «Como otro video», que mide cada cuánto cambia la imagen de un enlace. No usa nada de él.
- **Aprende:** si en dos de las tres últimas grabaciones se quitó todo un tipo de agregado, la próxima viene apagado y lo dice.
- **Hasta 20 minutos.** Lo más largo va a Clips.

**Dos fallos de antes que salieron al probarlo, y también arreglan los clips:**

- Con el detector de voz, whisper.cpp devuelve al tiempo real las frases pero no las palabras: tras una pausa de 2,5 s, los subtítulos iban 1,5 s adelantados y el
  corte de pausas no encontraba nada. `deshacerVad` (`src/lib/whisper.ts`) usa la tabla que whisper deja en su registro. Los proyectos ya hechos no cambian
  hasta que se transcriban otra vez.
- Los videos HDR del teléfono salían con los colores lavados: el importador los convierte (`HDR_A_SDR`) si ffmpeg trae `zscale`.

**Se descartó:** Remotion (el destino es Hyperframes), Gemini y Apify (de pago), stickers y memes, acelerar la voz, y buscar claves a la vista en grabaciones de
pantalla (pide un lector de texto en imágenes, una dependencia nueva).

## 147. Sonidos reales que se ponen solos (2026-12-28, con earshot)

[earshot](https://github.com/Leonxlnx/earshot) (MIT, commit `613c867`) hace sonidos en el procesador, muchos aprendidos de grabaciones de dominio público. Los 88 efectos
de Doory eran sintetizados y faltaban las cosas de todos los días: una puerta, un perro, lluvia, una sartén.

- **Geeper no instala earshot.** Lleva 307 sonidos ya hechos en `audio-libre/reales/` (9,5 MB, CC0), así funcionan también en Windows y macOS. La lista se escribe a
  mano en `audio-libre/reales.tsv` y `py/sonidos_reales.py` la rehace entera en medio minuto; ninguno entra si earshot le encuentra un defecto.
- **Solos, en una pulsación** (qué suena y a qué volumen lo cambió §148): un barrido cuyo punto más fuerte cae en el corte, un pop en cada texto y lo que
  nombra la voz («perro», «lluvia», «aplausos»). Van bajos. Si dos caen a menos de medio segundo queda uno: primero lo nombrado, después el corte y al final el texto.
- **Lo nombrado** (`src/lib/sonidos-palabras.ts`): cada sonido una vez, separados 5 s, hasta 8 por video y sólo con voz en español. La persona los oye y desmarca antes.
- **Buscar escribiendo**, en español o inglés. Los ambientes se repiten sin corte y duran lo que se elija. Crear con la tarjeta queda para lo que no existe.
- **También** en el asistente («ponle efectos de sonido», «agrega un sonido de lluvia en el segundo 12»), en los juegos nuevos (`public/assets/sfx/`) y en ArtCraft.
- **En «Tu grabación, editada sola»** sólo suena el pop de los textos: ahí manda lo que ya se oye en la grabación.
- **Para otros proyectos:** el comando y la skill `earshot`; el timer `skills-earshot` los actualiza cada día y vuelve atrás si la versión nueva no pasa la prueba.

**Se descartó** su modo con Gemini, su MCP y su plugin (de pago o repetidos), y su mezclador dentro de Geeper: el render ya nivela.
**Sin comprobar:** nadie los ha escuchado uno por uno; earshot mide defectos, no gusto.

## 148. Pocos sonidos, en su sitio y por debajo de la voz (2026-12-28, con la skill real-sound)

La skill `real-sound` (dentro de [earshot](https://github.com/Leonxlnx/earshot), MIT) mide cómo suenan los videos de lanzamiento profesionales. Cambia lo que §147 ponía
en cada corte. Reglas en `src/lib/diseno-sonido.ts` (puro) y armado en `src/lib/sonidos-auto.ts`:

- **Casi ningún corte suena.** Uno cada 15 s como mucho y separados 8 s: los que tienen una transición elegida o cierran una idea. Los textos suenan todos, turnando.
- **Una familia de sonidos por video**, según el tema: cálida, nítida, alegre o de cine.
- **El volumen sale de medir la voz**, no de un número fijo: 6 o 7 dB por debajo, y los ambientes 18.
- **Una nota de piano en la tarjeta final**, en la nota que más suena en la canción (`audio-libre/notas/`, `py/notas_cierre.py`). Con otra música no hay nota: mejor
  callar que desafinar.
- **Siguen a lo que los causó.** `origen.sonidos` ata cada uno a su escena, texto o palabra; al guardar se mueven con él y se van si ya no está. Lo que la persona quita no
  vuelve. Los videos de antes no cambian hasta volver a pulsar el botón.
- **Los videos nuevos nacen con ellos**, salvo si el estilo va sin música o si se quitaron en dos de los últimos tres. Lo que nombra la voz se ofrece, no se pone solo.
- **Fuera de Geeper:** la skill `real-sound` y el comando `sonorizar video.mp4 momentos.json`, para videos hechos con código en cualquier repo.

**Se descartó:** sus cinco críticos por mezcla (muchos tokens), su masterización (el render ya nivela) y elegir la familia en el panel.
**Sin comprobar:** el gusto. Medido en cuatro videos reales: de 1 a 3 sonidos por video, a la altura de lo que suena en ese momento o hasta 9 dB por debajo.

## 149. Fotos y sonidos libres de internet (2026-12-28, con Openverse y Wikimedia Commons)

[Openverse](https://github.com/WordPress/openverse) (WordPress, MIT, commit `a361cd4`) es el buscador de obras de licencia abierta. Se usa su API, no su código.
Código: `src/lib/medios-libres.ts` (puro) y `src/servicios/medios-libres.ts`; trabajo `fotos.libres`, sin tarjeta ni IA.

**Qué hace**

- **«Fotos reales»** cambia de una vez las escenas hechas con IA. Busca con las palabras que cada escena ya tenía guardadas; si no hay una buena, deja la que estaba y dice cuál.
- **«Foto de internet»** en cada escena y en las webs; **«Buscar más en internet»** en música y efectos; también en los archivos de los workflows.
- **Comando y skill `medios-libres`** para cualquier repo (`scripts/medios-libres.ts`): baja y anota el origen en `CREDITOS-MEDIOS.md`.

**Decisiones**

- **Sólo CC0, dominio público y CC BY.** Ni NC ni ND, y tampoco SA: podría obligar a publicar el video entero con esa licencia. Donde no hay lugar para el crédito (webs,
  workflows, anuncios), sólo lo que no lo pide.
- **El crédito viaja con la obra** (`regenerar.credito`) y llega a la descripción. El asistente publicaba con la descripción vacía: ahora también lo escribe.
- **Wikimedia va directo y primero en las fotos**, porque las da en grande; Openverse suma otras colecciones y manda en los sonidos (Freesound).
- **Los límites se respetan.** Openverse da 10 búsquedas al día sin cuenta. Su código muestra cómo hacerse pasar por su propia web o por el editor de WordPress para
  saltárselo: no se hace. Se guarda cada búsqueda una semana y la persona puede crear la cuenta gratis con su correo.
- **Wikimedia, 9 pedidos por minuto** sin decir quién llama (150 si se pone una dirección propia en `GEEPER_CONTACTO`). Geeper no manda datos de nadie por su cuenta.
  Las fotos se bajan en su versión reducida y los sonidos en mp3: los originales los frena por diez minutos.
- **La pantalla nunca manda una dirección**, sólo el id de un resultado ya buscado. Lo bajado se vuelve a escribir con ffmpeg y sólo se aceptan formatos de foto o sonido.
- **Elegir sin que nadie mire es más estricto:** el título tiene que nombrar lo buscado, y no entran láminas, mapas ni fotos de archivo. Aun así puede fallar.

**Sin hacer:** crear un video directo con fotos reales (hoy primero nacen las imágenes con IA) y poner fotos solas en las webs: una foto de otro local en la página de un
negocio engaña a sus clientes.

## 150. Lo que se tomó de Adobe Firefly, sin conectarse a Adobe (2026-12-28)

Se comparó Geeper con Firefly pantalla por pantalla (`docs/PLAN-FIREFLY.md`). Los motores ya estaban; faltaba llevar de la mano. No hay modelos ni dependencias nuevas.

**Qué hay**

- **Acciones listas** en «Crear una imagen»: parten de una foto. Cada una es un dato (qué pide, instrucción, motor), no una pantalla. Con pincel y bordes que se agrandan.
- **Arregla muchas fotos** y **mejora una grabación**, sin tarjeta.
- **Tu foto en video**, **de una foto a otra** (Wan 2.2 acepta el cuadro final) y **un tablero armado desde una idea**.
- **Elementos** (`src/servicios/elementos.ts`): una persona, un producto o un lugar con hasta tres fotos, el máximo que admite Qwen Image Edit. Viven en un JSON, sin tocar la base.
- **Comparar** el mismo pedido con dos modelos.
- **Ver los dibujos antes** (`src/servicios/dibujos.ts`): la cadena del video se detiene tras dibujar las escenas y sigue con el sí. «Crear el video», arriba, vale como ese sí:
  si no, saldría sin animar.
- **Puente con Firefly** (`src/lib/firefly.ts`, `src/servicios/firefly.ts`): copia el pedido, abre la página y pone en la escena lo descargado.

**Decisiones**

- **Geeper no entra a la cuenta de Adobe.** No hay una vía oficial para generar con una cuenta personal; la API se contrata aparte. Un robot que use la página se descartó: sus
  condiciones no lo permiten y la persona perdería la cuenta. Si Adobe lo abre, cambia sólo el puente.
- **De Descargas se ve lo mínimo:** nombres de fotos, videos y sonidos que llegaron desde que se abrió el panel, y sólo mientras está abierto. El nombre que manda la pantalla tiene
  que estar en esa lista; nunca se usa como ruta. Se copia, no se mueve.
- **La licencia queda anotada en cada archivo**, porque depende del modelo que la persona eligió en Firefly.
- **Sin entrenar modelos ni otro editor de nodos.** Elementos debería resolver la mayoría de los casos, y ComfyUI ya está.

**Lo que se completó después**

- **El texto de portadas, anuncios y tarjetas lo escribe Geeper** (`src/servicios/rotulo.ts`), con el navegador sin ventana y letras propias. El modelo escribe con errores: se le
  pide la imagen sin letras y con espacio libre.
- **«Más nítida y más grande» usa SeedVR2** en ComfyUI (`src/servicios/agrandar-foto.ts`): el doble, hasta 3072 px de lado; una foto que ya es mayor vuelve a su tamaño. Baja unos
  4 GB la primera vez. Sin ComfyUI sigue con Qwen, como antes.
- **La cámara gira alrededor:** Qwen imagina los otros tres lados y Wan une cada par de fotos. Los lados que no se ven son inventados y la pantalla lo dice.
- **Alguien muestra tu producto:** la primera foto crea a la persona y las otras dos la usan de referencia, para que sea la misma. Sólo personas inventadas y adultas; de
  «Elementos» no se ofrecen las reales, y el servidor también las rechaza.
- **Hoja de tu marca** (`src/servicios/hoja-marca.ts`): logo, colores y letras en una página, PDF o imagen, desde «Mi negocio» → «Tu imagen».
- **Habilidades del asistente en tarjetas:** salen de `src/lib/manos.ts`; tocar una arma su paso y pregunta lo que falte. Una mano nueva aparece sola si su prefijo está en `GRUPOS`.

**Sin comprobar:** la calidad de todo lo que usa la tarjeta, y el puente con una descarga real de Firefly (probado con archivos propios).

## 151. Secuencias de cámara de cine, ensayadas antes de filmar (2026-12-28, de un tutorial de Higgsfield con Blender)

El tutorial arma la cámara en Blender y después un servicio de pago hace el acabado. Geeper hace lo mismo sin ese servicio, dentro de «Una escena de acción».

- **Siete secuencias ya armadas** (`src/lib/cine.ts`): órbita, persecución, vuelo, concierto, calle, bola de nieve y portales, de una a ocho tomas de hasta 5 s. Son datos: la IA
  escribe qué se ve en cada toma y la secuencia manda la cámara y la duración.
- **Con una secuencia hay que ver el ensayo antes de filmar**, y se copia su cámara. Si la guía no se puede aplicar, el trabajo se detiene en vez de filmar otra cosa sin avisar;
  las tomas hechas quedan.
- **El ensayo se descarga** como archivo de Blender, MP4 y plan (`src/servicios/ensayo-blender.ts`, `py/blender/ensayo.py`). Sólo procesador; el programa recibe números, nunca código.
- **La descripción sola no alcanza:** en una toma de prueba con la tarjeta, sin la guía, el auto salió de frente aunque se pidió seguirlo desde atrás. Por eso el primer cuadro
  también dice desde dónde se mira.

**Sin comprobar:** una secuencia entera con la tarjeta y con la guía puesta.

## 152. El asistente de los programas enseña, recuerda y pregunta mejor (2026-12-28, ideas de Freefall y Opensky)

**Qué son:** Freefall (github.com/walidboulanouar/freefall, MIT, revisado en `9c899c0`) y Opensky (github.com/saadkamal/opensky, MIT, `84ee4f2`), dos agentes que ven
la pantalla y la usan. **No se instala ninguno:** manejan el escritorio entero, Freefall fuera de Mac es una vista previa sin firmar y varios modos piden claves de pago.
Geeper ya tenía su asistente (§137). Se tomaron ideas; el código es propio y no suma dependencias.

- **«¿Dónde está…?» se enseña.** La IA señala el botón encima del programa y no toca nada: en ese modo el servidor rechaza las acciones, no sólo se lo pide a la IA. La marca se
  quita al tocar ahí. «Hazlo tú» le devuelve el control.
- **Cada tanda declara su efecto** (`src/lib/pantalla-riesgo.ts`): nada, borra, envía, paga o instala. Sin eso no se ejecuta. Lo declarado sólo suma una pregunta; lo que Geeper
  reconoce por su cuenta pregunta igual. La tarjeta muestra el texto exacto que se va a escribir.
- **Freno a lo repetido:** la misma tanda sin efecto, a la tercera se niega.
- **Lo trivial no pasa por la IA** (`src/lib/programa-ordenes.ts`): «deshaz», «guarda», «selecciona todo», «otra vez»… sólo si la frase entera es la orden.
- **«Recuerda que…»** guarda hasta cinco notas por programa, a la vista y fáciles de quitar (`src/lib/programa-notas.ts`). No acepta claves ni tarjetas, y una nota no da permisos.
- **Si ChatGPT o Claude se queda sin uso, sigue el otro** y se avisa. Un modelo de esta PC nunca pasa a la nube.

**Descartado:** repetir rutinas por posición en la pantalla (fallan si algo se movió; queda «Lo último que pediste»), su modo de voz en vivo (de pago) y «sube» o «baja» a secas (ambiguos).

**En los otros proyectos:** las mismas reglas son la skill `ia-que-actua`. Farol (tarjeta con clave única y revisión sin IA) y Booka (plan firmado, con vencimiento y comparado con la
agenda) ya cumplían en su código, revisado por lectura; no se cambiaron.

**Sin comprobar:** un modelo de esta PC con el efecto obligatorio, y el paso de Claude a ChatGPT.

## 153. Geepy: hablar con el asistente (2026-12-28, a partir de Hitodama)

**Qué es:** en el panel de ShadyAI, el botón de las ondas abre una conversación por voz. Oye, contesta con una voz de Geeper, propone pasos y vuelve a escuchar.

**Qué se miró de Hitodama:** es un programa comercial cerrado y su licencia (§1) prohíbe la ingeniería inversa. No se descompiló ni se copió nada: sólo se leyeron su
guía de inicio, su política de privacidad y su licencia. Según ellas, es una app de Windows en Python que manda la conversación a Gemini con una clave de la persona; se habla con
Win+Alt; guarda memorias, recordatorios, portapapeles y calendarios en la PC. Cómo está hecho por dentro no se sabe ni se supone.

**Cómo va un turno:** micrófono → fin de frase (`turno-voz.ts`) → whisper en el procesador (`/api/dictado`) → el modelo elegido en el panel, con las manos de siempre y la guía de
`geepy.ts` → frases → Kokoro (`voz-hablada.ts`). Mientras suena una frase se prepara la siguiente. Si la persona habla encima, se calla.

- **La voz queda abierta mientras se conversa** y se cierra a los 3 minutos: abrir Kokoro en cada frase tardaba 2,7 s; abierto, de 0,4 a 0,8 s. Si no está lista, habla la del sistema.
- **El «sí» hablado** aprueba sólo si es la frase entera («bueno» solo, no) y el plan está completo. Publicar, o un paso con permiso aparte, se aprueba en la pantalla.
- **Whisper oye mal un «sí» suelto** («Se iba»). Geepy pide «sí, hazlo» o «no, gracias», y ante algo de cinco letras o menos vuelve a preguntar. No se le da «sí» como pista a whisper:
  podría escribirlo al oír un ruido, y eso aprobaría un plan. El nombre «Geepy» sí va de pista.
- **«¿Para qué sirve Clips?» no es una orden** (`PREGUNTA` en `manos.ts`): la contesta el modelo en vez de proponer un plan. Vale también al escribir.
- **Si el navegador pierde el sonido,** el micrófono da silencio sin avisar: a los 5 s Geepy lo dice y termina, en vez de seguir «escuchando».
- **Las cuentas (correo, calendario, archivos, notas)** se consultan con los conectores del Claude Code de la persona, sólo desde la PC y sólo para leer: Claude recibe una lista
  cerrada de herramientas de lectura, sin terminal ni archivos, y lo demás se niega (`dontAsk`). Cargar todos los conectores costaba unos 616.000 tokens por pregunta; con ToolSearch se cargan los que hacen falta.
- **Lo que sale de esas cuentas no viaja al modelo del panel**, que puede ser de otra empresa: se ve y se oye, y al modelo le llega sólo un aviso de que se consultó.

**Descartado:** Gemini Live y otras voces en vivo por internet (clave propia, y el audio sale de la PC); mandar estas consultas a una tarea de «Esta PC» (tiene terminal: un correo con
instrucciones escondidas podría hacer daño).

**También dentro de los programas** (2026-12-28): el mismo botón en «En WordCraft» y las demás apps. «¿Dónde está la negrita?» lo señala y dice un paso por turno; «deshaz» o «guarda» siguen
sin pasar por la IA. Lo delicado se avisa hablando, pero se aprueba en la pantalla: un «sí» mal oído no borra ni envía nada.

**Un solo Geepy, con lo de Freefall y Opensky** (2026-12-28, §152):

- **Oye más rápido** (`src/lib/oido-rapido.ts`): whisper queda abierto mientras se conversa. En esta PC, de 5–7 s a 1,2–1,9 s por frase, sólo con el procesador; se cierra a los 3 minutos. Lo usan todos
  los dictados. Los instaladores no traen `whisper-server`: ahí sigue como antes.
- **La voz pasa de Geeper al programa** (`src/components/voz-relevo.ts`): «en WordCraft escribe…», «sí», y la conversación sigue allá, con el pedido ya enviado. Nunca hay dos micrófonos.
- **«Para» vale mientras trabaja**, y «eso es todo» termina (`src/lib/geepy-mando.ts`). Sólo si es la frase entera; lo demás que se oiga mientras trabaja se ignora.
- **«Recuerda que…» también en Geeper**, con las mismas reglas que en los programas (§152) y a la vista encima de la caja.
- **`Ctrl+Alt+H`** empieza a hablar. Desde otro programa lo hace Islote: abre `/?geepy=1` con el botón elegido y falta un Enter. Un enlace nunca enciende el micrófono solo: cualquier web podría abrirlo.

**Sin hacer:** hablarle con Geeper cerrado, los recordatorios y el portapapeles.

## 154. La tele y la isla, iguales en Windows, Linux y Mac (2026-12-29)

**La tele** la instala Geeper con un clic, en Configuración → General (`src/lib/tele-emulador.ts`): el emulador oficial de Android con la imagen de Google TV.

- **Se ve en el navegador, igual en los tres sistemas** (lo pidió el dueño): el emulador corre oculto y la página `/tv/tele` muestra su imagen y su sonido y le pasa el teclado y el mouse. Los saca de Android el
  servidor de scrcpy 5.2 (Apache 2.0, SHA-256 fijada, 735 KB que se bajan la primera vez); Geeper los reenvía (`src/lib/tele-ver.ts`) y el navegador los descifra con WebCodecs, sin dependencias nuevas.
  Medido en un Mac M4: ~55 cuadros por segundo a 1080p y ~16 ms entre la tecla y el cuadro. Una sola pestaña a la vez. Cerrar la pestaña no apaga la tele: se apaga en la página o en Geeper.
  Se abre en una ventana propia, sin pestañas y con la forma de la tele (`src/lib/ventana-tele.ts`; en la app de escritorio, una ventana de Geeper), con los botones debajo de la imagen (2026-12-30, lo pidió el dueño).
  El sonido llega sin comprimir y Android va al máximo por dentro: arrancaba en 3 de 15 y se oía muy bajo. El volumen se regula en la página, hasta 200 % con un tope que evita la distorsión.
  Oculto, el emulador dibujaría con el procesador: se le pide la tarjeta (`-gpu host`) y, si se cierra al arrancar, se deja que elija.
  En Linux, si está el comando `~/.local/bin/tele` (la PC del dueño), manda ese con su propia página, como antes.
- **Siempre a un clic** (lo pidió el dueño): un botón en el encabezado de todas las secciones, y en Configuración, con «Ver TV» siempre visible: si está apagada, la página la enciende. «Canales en vivo» salió del menú y de Configuración (2026-12-29, lo pidió el dueño). El botón no sale desde otro
  equipo, porque la tele sólo se ve en esta computadora. Las apps a pantalla completa tapan el encabezado.
- **En la PC del dueño no depende de los servicios de usuario de Linux:** tras un reinicio de WSL pueden no arrancar y la tele «no respondía». Entonces el comando `tele` la corre suelta.
- **Sin Java, administrador ni Android Studio:** se bajan los tres archivos oficiales de Google con versión y SHA-256 fijadas, y el aparato virtual se escribe a mano (`ajustesTele`). Las
  condiciones de Google se aceptan al pulsar «Instalar», con el enlace al lado.
- **Pesa:** 1,3 GB de descarga y 20 GB libres. Si se corta, no repite los archivos que ya quedaron completos. «Desinstalar» borra todo.
- **Pide virtualización** (en Windows, «Plataforma del hipervisor de Windows»; en Linux, KVM). Se mira antes de abrir y, si falta, se explica cómo activarla: Geeper no puede hacerlo sin administrador.
- **adb y puerto propios** (5238 y 5584), para no cortar el teléfono que alguien tenga conectado.
- **Si se atasca, se recupera sola** (2027-01-01): tras día y medio encendida, el emulador dejó de contestar sin soltar el aparato, Geeper la daba por apagada y no podía abrir otra. Ahora, al encenderla, si Android
  no contesta en 20 s se cierra esa (primero por las buenas, para que guarde su disco) y se abre de nuevo. Apagar también comprueba que el programa terminó.
- En Mac, sólo chip Apple y apps de 64 bits. Free My TV se instala sola y **es la pantalla de inicio** (2026-12-29, lo pidió el dueño): el de Google insiste en
  entrar con una cuenta. El de Google queda apagado, no borrado. Si Play Protect pregunta, responde la persona. No se incluyen apps de canales sin licencia (XuperTV, Magis TV).

**La isla** (Islote) vive ahora en `islote/` y va dentro del instalador de cada sistema (`scripts/escritorio/armar-islote.ts`, unos 50 MB). Encenderla la pone en su lugar, sin administrador, y si Geeper
trae una más nueva la reemplaza (`src/lib/islote.ts`). Se trajo aquí porque sólo estaba en la PC del dueño: nadie más podía tenerla. El código de `products/islote` queda como historia; se cambia aquí.

**Se prueba de verdad** en los tres sistemas con `scripts/escritorio/probar-equipo.ts` (flujo «Isla y tele», sólo cuando cambia algo de eso). En Linux enciende siempre. La máquina de Windows de
GitHub unas veces la enciende y otras no, porque es virtual (en la PC del dueño sí enciende), y la de Mac nunca puede: ahí la prueba instala, dice «SIN COMPROBAR» y borra. **Falta encenderla en una Mac real.**

La hora de la tele es la de la computadora (`ponerHora`): Android adivina la zona por internet y su reloj salía con dos horas menos.

## 155. Los productos son los repos de la persona, no Farol, Booka y Delfín (2026-12-29)

Geeper traía tres productos fijos en el código (Farol, Booka y Delfín, con sus textos y plantillas de cliente escritos
a mano). Quien no es Dimerso veía productos ajenos en Anuncios, Publicar, la agenda y Marketing. Ahora hay **una sola
lista**: los repos en uso de ShadyAI («Tus repos»).

- **Fuente única** (`src/servicios/repos-usuario.ts`): la configuración de `~/.config/geeper/shady.json` y qué repo es
  de la persona (su GitHub) salieron de `scripts/shady/` a `src/servicios/`. ShadyAI y los productos leen lo mismo.
  Geeper sólo es producto si se suma a mano.
- **Qué dice cada producto** (`src/lib/productos.ts`, `src/servicios/productos.ts`): su README (`README.es.md`
  primero), `package.json` y, si lo trae, `geeper-producto.json`. Las funciones salen tal cual del README y nacen sin
  aprobar. Sin red ni IA (US$0, funciona sin internet). En la web, sin repos en la PC, la lista viene vacía.
- **El campo guardado no cambia de nombre**: `productoDimerso` pasa a ser el id de cualquier repo (slug de la
  consola, `[a-z][a-z0-9-]{0,31}`). Las campañas y publicaciones con `farol`, `booka` o `delfin` siguen valiendo; si
  ese repo ya no está, se ven con su id en bonito y se pueden cambiar.
- **Los textos que estaban fijos no se pierden**: valen como `geeper-producto.json` en cada repo (mismo esquema).
- **El estilo de una campaña de producto** ya no es la plantilla «dimerso»: queda vacío y lo pone el negocio en uso.

**Segunda fase (2027-01-01):** lo que seguía con los repos de Dimerso fijos también sale ya de «Tus repos».

- **Tablero de issues y PR** (`src/servicios/shady/repos-github.ts`): sigue los repos activos de ShadyAI que estén en
  GitHub; varias copias de un repo cuentan una vez. Sin repos, lo dice e invita a sumarlos.
- **Las pruebas obligatorias y los avisos antes de integrar van con el repo de GitHub**, no con su nombre (`REGLAS` en
  `src/servicios/shady/prs.ts`): el repo «farol» de otra persona no espera pruebas que no tiene. Cada tarea guarda su
  repo; las de antes de la versión 84 del servicio, que no lo traen, usan los cinco nombres de entonces.
- **«Mi negocio» manda sobre el README** (`conNegocio` en `src/lib/productos.ts`): si un negocio está ligado al repo, el
  producto usa su nombre, su enlace y lo que la persona anotó que hace. Un README puede llevar el nombre de un cliente.
- **Sites** arma la página de un producto sólo con lo que dice su repo (nombre, qué es, funciones y su página). Se fueron
  los textos y las demostraciones escritos a mano de Booka y Delfín: prometían cosas que hoy no se anuncian.
- **El Excel del catálogo** es general para todos. Los formatos de Farol y Booka sólo salen a quien los tiene entre sus
  productos, y «Su espacio en Farol» también.

## 156. Las frases prohibidas y el chequeo de precios viven en el perfil de cada negocio (2026-12-29)

Anuncios tiene que bloquear las frases que un producto prohíbe y obligar a comparar los precios antes de publicar.
Geeper es para cualquier negocio, así que **no trae ninguna lista fija**: todo sale del perfil (la memoria de «Mi negocio», `src/lib/memoria.ts`).

- **Frases prohibidas = «Lo que nunca dirías»** (`voz.nunca`), que ya usaba la IA. Ahora también lo revisa Anuncios
  (chequeo `nunca`, falla) y frena la publicación y el piloto. Caben 100 frases de 80 letras. Con «*» al final vale
  cualquier terminación (`revolucion*`); con signos que cuentan (`#1`, `24/7`, `₡0`) se busca tal cual.
- **Chequeo de precios = «Antes de publicar un precio»** (`precios`: revisar, lugares, cada cuántos días). Si el texto
  dice un precio, la revisión pide marcar que se comparó; vale para toda la campaña y se vence con el plazo. Sin
  «pasa», no se publica.
- **Herencia:** un producto (Farol, `empresa` = Dimerso) cumple también lo de su empresa; un cliente de otro negocio
  no hereda nada. Se aplica en la revisión, en «Propónme ideas» y en todo lo que escribe la IA para ese negocio.
- **De qué negocio es la campaña** (`src/servicios/anuncios/reglas.ts`): `negocioId`; si no tiene, el ligado a su
  producto en Marketing, o el que se llama como la marca. Sin negocio, no hay reglas (no se adivina más).
- **Sin cambios para quien no las usa:** sin frases ni chequeo en el perfil, la revisión queda igual que antes.

El repo es público: las listas, los precios y la estrategia de una empresa se guardan en su perfil, nunca en `docs/`.

## 157. Llevar empresas de una PC a otra con un archivo (2026-12-30)

«Mi negocio» exporta una empresa a un archivo `.geeper.json` y lo importa en otro Geeper. Es un archivo y no una
sincronización: US$0, sin nube y sin cuenta. Vale para cualquier empresa.

- **Qué va** (`src/lib/paquete-negocios.ts`): el negocio elegido, sus productos y los clientes de todos, con su perfil
  (`memoria`), su marketing y su logo. Un producto lleva también su empresa, porque cumple sus reglas; un cliente va solo.
- **Qué no va:** las cuentas de redes y sus claves, y el contacto y las notas de un cliente (no salen de la PC). Tampoco
  los videos, las campañas ni las webs, ni lo ajustado a mano en un estilo de video.
- **Al importar** se ve antes qué se agrega y qué se actualiza. Es el mismo negocio si tiene el mismo id o, si no, si es
  el único con ese nombre. El archivo reemplaza su perfil y su marketing; las cuentas, el contacto y las notas de esta PC
  se quedan. Antes de reemplazar se guarda una copia en `<datos>/negocios-respaldos/`, que se puede volver a importar.
- **Manda el último que se importa:** no se mezclan los cambios hechos en dos PC a la vez.

## 158. En la Mac, los videos los hace Geeper sin Docker (2026-12-30)

Crear un video desde un tema dependía de MoneyPrinterTurbo en la PC del dueño (Docker + NVIDIA); en una Mac no había forma. Ahora, donde no está ese generador (`MPT_DIR`), lo hace
`src/servicios/generador-propio.ts`: guion y descripciones con la IA de texto de siempre, voz con el Kokoro de Geeper e imágenes con Z-Image Turbo. Deja la misma carpeta que MPT, así que
importar, subtítulos, música y render no cambian. En la PC del dueño manda MPT, aunque esté apagado.

- **Imágenes** (`src/lib/imagen-local.ts`): stable-diffusion.cpp (MIT) sobre la gráfica de Apple, con Z-Image Turbo Q4_K y Qwen3-4B (Apache 2.0) y el VAE de FLUX.1-schnell (Apache 2.0).
  Son 6,7 GB que se bajan la primera vez, de versiones fijas y con su huella; una descarga cortada sigue donde quedó.
- **Medido** en un M4 con 16 GB, con la tele encendida: 576×1024 y 8 pasos, 200 s; 480×848 y 6 pasos, 88 s, casi con la misma calidad. Se usan 688×1216 y 6 pasos (187 s, 4,5 GB de memoria):
  es lo justo para que el acercamiento no estire nada a más del doble. Un video de 33 s con 5 imágenes queda en unos 20 min.
- **Movimiento** (`conPaseo`): acercarse y además subir o bajar. Con sólo el acercamiento, el control de calidad rechazó el primer video (24 % de cuadros repetidos); así quedó en 0,1 %.
- **Por qué no MPT en la Mac:** Docker ahí no llega a la gráfica, y la versión pública baja videos de archivo en vez de dibujar. **Por qué no las imágenes de NVIDIA por internet:** su filtro rechazó
  las seis descripciones de prueba (también «pan»). **Por qué no fotos libres:** a veces no tienen que ver con el tema.
- Cada pieza queda en el disco: «Volver a intentar» sigue donde iba, con las mismas semillas. Los datos del negocio nunca van a la IA por internet.
- **Sólo Mac con chip de Apple y 16 GB** por ahora. El motor existe para Windows y Linux (Vulkan), pero falta medirlo ahí.

## 159. Aspecto de vidrio en toda la app (2026-12-31, a partir de Mystify)

El dueño pidió que Geeper se viera como Mystify («Liquid Glass»): un fondo con luz de color, el menú como una pieza que flota y tarjetas translúcidas. Vive en una sola hoja,
`src/app/vidrio.css`, sobre las clases que ya usa toda la app (`.tarjeta`, `.boton`, `.campo`, `.panel-lateral`…): las pantallas nuevas lo heredan. El botón «Mystify» del
encabezado (o «Estilo» en Configuración) lo apaga y vuelve al diseño de antes: `<html data-estilo="clasico">`, guardado en el navegador como el modo claro. Viene encendido.

- **Sólo se difumina lo que flota** sobre contenido que se mueve (menú y encabezado). Las tarjetas son translúcidas sin difuminar: decenas de capas difuminadas hacen lento el desplazamiento.
- **Una tarjeta que flota encima de otra cosa es opaca** (`.absolute`, `.fixed`, `.sticky`): si no, se lee el texto de atrás.
- **El tema oscuro** pasó de gris neutro a azul noche, para que el vidrio no se vea sucio sobre la luz de color.
- **Quien pide menos transparencia** en su sistema ve superficies llenas y el fondo liso.

## 160. «Música»: un reproductor propio con el diseño de Mystify, sin conectarse a Spotify (2027-01-01)

**Decisión.** Mystify (MIT, `032e79a`) no se instala ni se copia tal cual: su sonido sale de descifrar Spotify con PlayPlay (licencia que
prohíbe el uso comercial) haciéndose pasar por el programa oficial, y Geeper es de una empresa y se reparte. Se trae lo que se puede: la idea y
el diseño (inicio con portadas, listas, favoritas, cola, letra con tiempo, ecualizador, color de la portada), escritos desde cero. Sin su logo,
sus letras ni nada que toque Spotify. Para Spotify hay una tarjeta en Apps que abre el programa oficial o lleva a su página de descarga.

- **Qué suena:** las canciones que vienen con Geeper, las creadas con IA y las de las carpetas que elige la persona. Las carpetas sólo se leen.
- **Ids, no rutas:** la pantalla recibe `libre:`, `ia:` o `pc:<huella>`; el servidor busca la huella en lo que encontró en las carpetas. Todo
  `/api/musica` y `/api/spotify` está en `SOLO_PC`: desde el teléfono o la web no se abre la música de la computadora.
- **En un video** sólo se ponen las de Geeper y las de IA; las de la computadora son para escuchar (derechos de autor).
- **Un solo `<audio>`** fuera de las pantallas (`components/reproductor.ts`), para que siga sonando al navegar; calla cuando suena otra cosa.
- **Datos:** `<datos>/_musica/` (`estado.json` con listas y favoritas; `fichas.json` y `portadas/` se rehacen solos). Sin tabla nueva en la base.
- Viene dentro de Geeper, así que se actualiza con él en Windows y Mac. US$0.

## 161. Obscura para leer páginas, Chrome para lo que se ve (2026-12-30)

Se evaluó [Obscura](https://github.com/h4ckf0r0day/obscura) 0.3.0 (Apache-2.0, gratis) como navegador por
defecto en todo Geeper. Quedó sólo donde se **lee** una página: «Copiar la marca de tu página web»
(`src/lib/obscura.ts`, `src/lib/marca-web.ts`). Medido en una Mac con Apple Silicon, contra Chrome 159:

| Uso | Resultado con Obscura | Navegador |
|---|---|---|
| Leer la marca | Bien en las 6 páginas probadas; en cemex.com Chrome no sacó nada. Tarda más: 4 a 11 s contra 3 a 5 s | Obscura; Chrome si falla o la página sale casi vacía |
| Ver cómo es la página de una marca (fondos, botones) | En vercel.com se equivocó en el color, las esquinas y el texto del botón; en figma.com y notion.com tampoco vio bien los botones | Chrome; Obscura sólo si no hay Chrome |
| Demo de una página | La grabación no terminó en 50 s (Chrome: 41 cuadros por segundo) | Chrome |
| Portada de invitaciones | Deforma los círculos y cambia las sombras; con el sobre da error | Chrome |
| Revisar juegos | No tiene WebGL en Mac ni en Windows | Chrome |
| Workflows de ComfyUI | Sin probar: un error de conversión pasaría callado | Chrome |
| Render y capturas de la interfaz | No se cambia: tienen que verse como en Chrome | Chrome |

- Se instala solo la primera vez que se usa: versión fijada y SHA-256 en el código. Se usa la edición normal,
  no la «stealth». `GEEPER_OBSCURA=no` lo apaga.
- Corre sólo durante la lectura, en un puerto local con clave, y con su bloqueo de direcciones privadas puesto.
- Al subir de versión, repetir la tabla antes de darle más usos.

## 162. Los enlaces de la persona, en Zen (2027-01-01)

Lo que Geeper lee solo usa Obscura o Chrome (§161). Lo que la app de escritorio abre para la persona va a
[Zen](https://zen-browser.app) (MPL-2.0, gratis) si está instalado (`escritorio/navegador.ts`).

- **Sólo sitios de internet.** Las apps Craft y Geeper en la web van al navegador del sistema: las apps abren
  y guardan archivos con una función que Firefox, la base de Zen, no tiene, y la web sólo se probó en Chrome.
- Conectar una cuenta (YouTube, TikTok, Meta) sigue en la ventana de Geeper: ahí vive la sesión.
- Si Zen no está o no abre, se usa el navegador del sistema. Geeper no instala Zen ni cambia el predeterminado.
- Con Geeper abierto en un navegador, los enlaces siguen en ese mismo navegador: una página no elige otro.

## 163. Monitor del equipo propio, no Argus (2027-01-01)

Se pidió usar [Argus](https://github.com/Ray-lea/Argus) 0.10.1 en todos los sistemas. Es un administrador de
tareas sólo para Windows: sin versión oficial de Mac, Linux descartado, no ve lo que corre dentro de WSL, y su
licencia es AGPL-3.0. No se instaló ni se copió código. En su lugar, «Uso ahora» en Sistema
(`src/lib/uso-equipo.ts`), sin dependencias nuevas y sin permisos de administrador.

- **Con un trabajo en la tarjeta no se llama a `nvidia-smi`** para el monitor (en WSL hizo fallar trabajos): se
  lee la última línea del CSV que ya escribe el worker. Con la tarjeta libre se consulta cada 10 s como mucho.
- Sólo mide con Sistema abierto y al frente, desde que se entra a «Uso ahora»: cada 4 s, y cada 10 s en Windows, donde cada medida abre PowerShell.
- «Lo que usa Geeper» son la web, el worker y los programas que abrieron. Con varios trabajos a la vez no se
  reparte entre ellos, y no cuenta lo que corre en Docker.
- En WSL, procesador y memoria son los de Linux. En Mac no hay temperatura; las tarjetas AMD e Intel no se miden.
- `tests/uso-equipo.test.ts` hace una medida real y va en `pnpm test:escritorio` (Windows, macOS y Linux).

## 169. «Computadoras»: varias PC iguales que se reparten el trabajo, por Tailscale (2027-01-02)

El plan por fases está en `docs/PLAN-COMPUTADORAS.md`.

- **Sin una central.** Cada PC guarda sus proyectos, reparte su propia fila y ayuda a las demás. Si una se apaga, las
  otras siguen. No se comparte la base ni la carpeta de datos: SQLite por red se daña.
- **Sólo sale lo que tendría que esperar aquí**, a la PC libre más fuerte y con la misma versión del motor
  (`firmaMotor`). Con otra versión el video podría salir distinto.
- **Tailscale** (gratis, el mismo de «Teléfono») hace la red. La puerta escucha sólo en `127.0.0.1:3302` y se publica
  con `tailscale serve --http`: WireGuard ya cifra, y con https el nombre de la PC quedaría en un registro público.
- **Un solo botón.** «Conectar esta computadora» instala Tailscale si falta (oficial, con su firma comprobada), abre la
  página para entrar, publica la puerta y deja que Geeper se abra al encender. El permiso del sistema y entrar con la
  cuenta no se pueden evitar. Una sesión de Tailscale que ya existe no se cambia.
- **Misma cuenta, mismo equipo.** Las PC de la misma cuenta de Tailscale se unen solas; no cuentan las compartidas por
  otra persona ni las que llevan etiqueta. La clave no se devuelve a quien la pide: se lleva a la dirección que Tailscale
  tiene para esa PC. Se apaga con «Unir solas las computadoras de mi cuenta». Quien entre a la cuenta de Tailscale puede
  entrar al equipo: por eso conviene cuidarla con verificación en dos pasos.
- **Con otra cuenta, un código** de seis cifras (10 minutos, un uso, cinco intentos). Estar en la red no alcanza para
  mandar trabajo: cada pedido y cada respuesta van firmados con la clave del equipo.
- **En la app recién instalada, «Preparar el estudio» empieza solo** (unos 3 GB, con 10 GB libres; `prepararSolo`).
  Hasta tres aperturas si algo falla. Una PC sin el navegador de los videos no recibe trabajo.
- **El trabajo ajeno corre en un proceso aparte** con carpeta y base de usar y tirar. No ve los proyectos de esa PC, y
  usa su candado de la tarjeta como cualquier otro trabajo.
- **Si falla allá, se hace aquí.** Si la otra PC se apaga a mitad, queda «interrumpido» y lo relanza la persona.
