# Plan: mejoras visuales a partir de «10 repos» (2026-12-10)

Para el agente que lo implemente. Origen: capturas de un video que muestra repos para hacer video con
código. Aquí está qué se trae, qué no y en qué orden. Antes de empezar lee `CLAUDE.md`.

## Objetivo

Que los videos de Geeper se vean y se muevan mejor sin que la persona sepa de video: luz de cine,
imagen que late con la música, datos con objetos, el producto en una pantalla 3D, efectos animados,
planos de lanzamiento y física.

## Reglas de este plan

- US$0, sin dependencias nuevas en `package.json` y sin un segundo motor de render: todo entra por
  `compilador.ts` (Hyperframes) o `py/blender/escena3d.py` (Blender).
- Nada de GPU para probar. Pruebas unitarias, `GPU_LOCK` falso y muestras de Blender en CPU
  (`scripts/previas-escenas3d.sh`).
- Lo que se ve en la vista previa es lo que sale en el render.
- Todo apagado por defecto: un proyecto que ya existe debe compilar al mismo HTML (salvo el número de
  versión del compilador). Campos nuevos de `geeper.json` siempre opcionales.
- Textos en español con tuteo, sin nombres técnicos ni de repos en la interfaz.
- Cada fase es un commit (o varios) que funciona solo. Sin push.
- Otra sesión edita este repo a la vez: mira `git status` y `git log` antes de empezar, y `test -e`
  antes de crear un archivo.

Base revisada: rama `integracion/sesiones-2026-11-19`, commit `78a2eb2`.

## Qué se toma de cada repo

| En el video | Repo | Licencia | Qué hacemos |
|---|---|---|---|
| Luz de cine | `pmndrs/react-postprocessing` | MIT | Sólo la idea: resplandor y aberración como efectos SVG (fase 1) |
| Al ritmo | `librosa/librosa` | ISC | No se añade: `hyperframes beats` ya da los pulsos (fase 2) |
| Three.js | `mrdoob/three.js` | MIT | Sólo las ideas: pilas de dinero, pantalla de reloj, atardecer retro (fases 3 y 7) |
| PixelFX | `patch-gg/pixelfx` | MIT | Sí se trae código, un subconjunto (fase 4) |
| Planos de lanzamiento | `Vincentwei1021/video-shotcraft` | Apache-2.0 | Recetas de plano reescritas en Hyperframes (fase 5) |
| React Three Rapier | `pmndrs/react-three-rapier` | MIT | No: Blender ya trae física de cuerpos rígidos (fase 6) |
| Lemo-Opuscar | `lemomo-ai/lemo-opuscar` | código MIT, **guías CC BY-NC** | Ver «Descartado» |
| Claude animado | `JohnHeibel/ClaudeAnimationBase` | MIT | Ver «Descartado» |
| +700 prompts | no identificado | — | Ver «Descartado» |

Si copias código o una receta de PixelFX o video-shotcraft: anota procedencia y licencia en `NOTICE`
y en `docs/HEREDADO.md`, y añade la fuente a `docs/fuentes.json` (así `/novedades` la sigue).

**Antes de escribir un efecto o plano a mano**, busca en el catálogo de Hyperframes 0.9.27
(`pnpm exec hyperframes catalog --json`, 448 bloques; skill `hyperframes-registry`). Ya hay, entre
otros: `confetti`, `snow`, `light-leak`, `grain-overlay`, `beat-pulse-background`, `data-chart`,
`bar-chart-race`, `product-turntable`, `waveform`. Comprueba la licencia del bloque que elijas y que
renderice sin pantalla (no des por hecho que los de WebGPU lo hacen).

## Fase 1. Luz de cine (esfuerzo bajo, sin GPU)

Efectos nuevos en la pila que ya existe.

- `src/lib/efectos-esquema.ts`: añade a `Efecto` los tipos `resplandor` (cantidad, umbral, radio) y
  `aberracion` (cantidad en píxeles).
- `src/lib/efectos.ts` (`filtroEfectos`): `resplandor` = aislar lo claro con `feComponentTransfer`,
  `feGaussianBlur` y `feBlend mode="screen"`; `aberracion` = separar canales con `feColorMatrix`,
  `feOffset` y sumarlos. Los números puros van en `efectos-calculo.ts`. Hoy la pila es en serie
  (`entrada = out`): estos dos necesitan ramas, es decir, varias primitivas que lean la misma `entrada`
  por nombre y se unan al final.
- `src/components/galeria-efectos.tsx`: tarjetas «Brillo de cine» y «Borde de colores», más un
  aspecto combinado «Cine» (resplandor + viñeta + grano suave). La miniatura usa la misma fórmula.
- Fuga de luz entre escenas: prueba primero el bloque `light-leak`.

Hecho cuando: pasan las pruebas de `tests/efectos*.test.ts` con casos nuevos (cantidad 0 no genera
filtro) y las capturas de la galería a 1440 px y teléfono se ven bien.

## Fase 2. La imagen late con la música (esfuerzo medio, sin GPU)

Hoy `src/lib/pulsos.ts` sólo desplaza la música para que los cortes caigan en pulso. Falta que la
imagen reaccione.

- `esquema.ts`: opción opcional de proyecto `ritmo: { intensidad: "suave" | "marcada" }`.
- `compilador.ts`: recibe los pulsos ya detectados (sigue siendo puro); `render.ts` y
  `vista-previa.ts` los pasan. Mete los pulsos en la huella de ambos.
- Golpe = zoom corto (1,03 a 1,06) del plano visual cada 2 o 4 pulsos, en un contenedor aparte para
  no pisar `movimiento`. En «marcada», los textos en pantalla entran en el pulso más cercano
  (máximo 0,15 s de desplazamiento).
- Los subtítulos no se mueven. Nunca más de 3 destellos por segundo.
- Interfaz: interruptor «Que la imagen siga la música», desactivado con explicación si no hay música
  o la pista no tiene pulso estable.
- Actualiza la fila «Ritmo» de `docs/PRODUCTO.md` §7, que todavía dice librosa.

Hecho cuando: una prueba compila con pulsos fijos y comprueba los tiempos de los golpes, y sin la
opción el HTML no cambia.

## Fase 3. Datos con objetos y tu producto en una pantalla (esfuerzo medio)

En `src/lib/escenas3d-catalogo.ts`, `py/blender/escena3d.py` y `src/servicios/escenas3d.ts`.

- Plantilla `datos`: tipo nuevo «Pilas» (billetes o monedas) además de barras, número y anillo. La
  altura es proporcional, cada barra muestra su valor exacto y hay leyenda «1 fajo = X». Los billetes
  son genéricos, sin imitar moneda real.
- Plantilla nueva «Tu pantalla en un aparato»: teléfono, reloj o portátil 3D con la captura o el
  video de la persona en la pantalla (sirve la toma de `demo-web.ts`).
- Muestra en CPU para el paso 1 con `scripts/previas-escenas3d.sh`.

Hecho cuando: `tests/escenas3d.test.ts` cubre los campos nuevos y las dos muestras existen en
`py/blender/previas/`.

## Fase 4. Efectos animados: fuego, chispas, rayos, clima (esfuerzo medio, sin GPU)

PixelFX trae 244 efectos en código (los dibuja en canvas y exporta hojas de sprites).

- Primero verifica: que el exportador corra en WSL sin GPU y que el mismo efecto salga igual dos
  veces. Si no, para y dilo.
- Elige unos 24 (fuego, explosión, magia, rayo, lluvia, nieve, aurora, confeti), expórtalos una vez y
  guarda las hojas en `efectos-animados/` con un `catalogo.json` y la licencia MIT. Menos de 10 MB.
- En Hyperframes se reproducen con un `tl.set` por fotograma (como el grano en `scriptEfectos`), nunca
  con una animación continua ni `requestAnimationFrame`, con `image-rendering: pixelated` y la mezcla `aclarar`.
- Interfaz: «Añadir efecto animado», con vista en movimiento, posición y tamaño. Avisa que es estilo
  pixel art.
- Inclúyelo en `scripts/escritorio/empaquetar.ts`, igual que `audio-libre/`.

Hecho cuando: el efecto aparece en la vista previa y en el mismo fotograma del render, con prueba del
cálculo de cuadro por tiempo.

## Fase 5. Planos de lanzamiento (esfuerzo medio o alto, sin GPU)

Para anuncios y demos de producto (Anuncios y el flujo «Lanzamiento de producto»).

- Lee las recetas de video-shotcraft (`references/`) y elige 6 que usen sólo capturas, texto y
  colores de marca: p. ej. título que se arma, tarjeta que se completa por partes, selector con
  cursor, rejilla de paneles, barras en cadena, cierre con logo.
- Reescríbelas como composiciones Hyperframes/GSAP. No añadas Remotion.
- Cada plano dice cuándo conviene y trae una miniatura; los datos de ejemplo van marcados como tales.
  Nunca se inventan cifras del producto (`docs/INTEGRACIONES.md`).

Hecho cuando: un anuncio de prueba con 3 planos compila y renderiza en CPU en una instancia aislada.

## Fase 6. Escenas con física (esfuerzo alto)

Plantillas de Blender con cuerpos rígidos horneados antes de renderizar.

- «Dominó con tus palabras», «La torre se cae y aparece tu mensaje», «Frasco que se llena».
- En «Frasco» se sueltan exactamente las bolitas que corresponden al porcentaje y el número se ve
  escrito: la simulación no decide la cifra.
- Semilla y pasos fijos; tope de piezas y de segundos. El mensaje debe leerse al final siempre.

Hecho cuando: dos corridas en CPU dan las mismas posiciones finales y hay muestra de cada una.

## Fase 7. Fondos nuevos (esfuerzo bajo, opcional)

- `FONDOS_3D`: «Atardecer retro» (sol y rejilla en perspectiva).
- Para clips de podcast o voz sola: «Onda de la voz» estilo osciloscopio, probando antes el bloque
  `waveform`.
- Estilos propios inspirados en lo que muestra el video (papel recortado, tinta). Escríbelos desde
  cero, sin abrir las guías de Lemo-Opuscar.

## Descartado

- **Three.js, React Three Fiber, Rapier y react-postprocessing como librerías:** serían un tercer
  camino de render junto a Hyperframes y Blender.
- **librosa:** duplica `hyperframes beats`.
- **Guías de Lemo-Opuscar dentro de Geeper:** sus guías y prompts son CC BY-NC; meterlas en un
  producto exige licencia comercial. Además cada película la escribe un modelo de pago. El dueño
  puede usarlo aparte en su Claude Code (los videos que haga son suyos).
- **ClaudeAnimationBase:** necesita Claude para cada video y su personaje, Clawd, es de Anthropic.
  Geeper ya tiene «Bolita» y «Robot».
- **+700 prompts:** las capturas no dicen qué paquetes son, y los candidatos juntan prompts de
  terceros con derechos poco claros.
- **Remotion:** segundo motor y con licencia propia.

## Al terminar cada fase

`pnpm typecheck && pnpm lint && pnpm test`; sube `VERSION_COMPILADOR` si cambió el HTML; capturas a
1440 px y teléfono; anota en `docs/DECISIONES.md` (secciones nuevas a partir de la 43, comprueba el
último número) y deja al dueño en 3 o 4 pasos qué probar con la tarjeta.
