# Plan: «Mi negocio» como cerebro de marca (2026-12-10)

> Encargo para otro agente. Origen: capturas de un video «Cerebro de marca en 5 pasos» (proyecto, kit de
> marca, voz, ADN, a crear). La idea: se cuenta una vez quién es el negocio y **todo** Geeper lo usa.
> Reglas del repo: `CLAUDE.md` y `docs/EN-VIVO.md`. Vara de pantalla: `docs/PLAN-RENOVACION.md` §0.

## 0. Antes de empezar

- Este plan **envuelve** a `docs/PLAN-MEMORIA.md`: sus fases F1–F4 son las C2, C5 y C6 de aquí. Léelo entero:
  sus reglas y criterios de aceptación valen. Si algo choca, manda este documento.
- `docs/PLAN-MARKETING.md` ya está implementado según el historial («Tu semana», «Avisa a tus clientes»,
  «Lo que nadie está contando»). Se reutiliza, no se rehace.
- Otra sesión puede estar implementando PLAN-MEMORIA: mira `git log` y `test -e src/lib/memoria.ts`.

## 1. Qué hay hoy y qué falta

| Paso del video | Geeper hoy | Falta |
|---|---|---|
| 1 Proyecto | Varios negocios (`lib/negocios.ts`) y selector en el menú | La página es una lista de tarjetas: no muestra qué sabe Geeper de cada uno |
| 2 Kit de marca | Un color, logo solo desde una página web, voz, idioma | Subir el logo, segundo color (el esquema lo tiene, no hay dónde elegirlo), letra (`marca-web` la lee y `negocio-desde-link` la descarta), ver cómo queda |
| 3 Voz de marca | Nada | Cómo suenas, palabras que usas y que nunca dirías |
| 4 ADN | Nada | A quién ayudas, qué le resuelves, por qué tú, pruebas |
| 5 A crear | Los formularios se precargan con el tipo de negocio | Los textos con IA casi no reciben nada del negocio |

### Fallo que se arregla primero (leído en el código, falta reproducirlo)

Hay **un solo** estilo `mi-negocio` para todos los negocios. `api/negocios/route.ts` llama a
`sincronizarEstiloNegocio` al cambiar de negocio y reescribe ese estilo con el nombre, color, logo y voz del
nuevo. El render lee el estilo por su nombre en ese momento (`lib/render.ts`, `worker/ejecutores.ts`), así que
un video hecho para el negocio A, si se rehace con B activo, **sale con la marca de B**. La pantalla promete
«Lo que ya hiciste no cambia». De paso se pisan los datos del perfil que la persona haya ajustado en «Tu estilo».

## 2. Cómo queda para la persona

La ruta `/negocios` (sin destino nuevo en el menú) muestra arriba el negocio en uso con 5 pasos y cuántos
están listos. Los otros negocios quedan debajo. En pantalla no se dice «ADN», «kit» ni «cerebro»:

1. **Tu negocio** (lo de hoy)
2. **Tu imagen**
3. **Cómo hablas**
4. **Lo que te hace diferente**
5. **A crear**

Todo es opcional y se puede dejar a medias: con el paso 1 Geeper funciona como hoy.

## 3. Datos

- Lo que ya está en `PerfilNegocio` sigue ahí. **No sumar campos a `negocios.json`** (PLAN-MEMORIA explica por qué).
- Todo lo nuevo va en `<GEEPER_DATA>/memoria/<idNegocio>.json`: `datos`, `palabras`, `ideas` (PLAN-MEMORIA) y
  además `imagen` (letra de títulos y de texto), `voz` (`suena`, `usa`, `nunca`) y `diferencia` (los 6 campos
  de C4). Un solo esquema Zod, cada parte opcional.
- El respaldo ya copia toda la carpeta de datos (`lib/respaldo.ts`); compruébalo con la prueba existente.
- Sin cambios en Prisma ni en `geeper.json`.

## 4. Fases

Un commit por fase. Orden: C0 → C7.

### C0 · Cada negocio con su propio estilo

- El negocio dueño de `mi-negocio` se anota en la tabla `Sistema` (clave `estilo-negocio-dueno`); la primera
  vez es el activo. Los demás usan `mi-negocio-<id>`. Una función pura `slugEstilo(idNegocio, dueno)`.
- Cambiar de negocio **no reescribe** ningún estilo: solo crea el que falte. Editar un negocio actualiza el suyo.
- `valoresPara` (`lib/presets.ts`) y `GET /api/perfil` necesitan el id del negocio; hoy `PerfilNegocio.parse`
  lo quita. `lib/plantillas.ts` compara con el texto `"mi-negocio"`: revisar todos los usos de `ESTILO_NEGOCIO`.
- La ruta de «Mis negocios» hoy sincroniza solo el activo (`leerPerfil()`): al editar otro, sincronizar **el
  editado**. Los cambios de letra y segundo color (C3) viven en la memoria, así que guardarlos también
  sincroniza; `DEL_PERFIL` no los ve.
- Una app instalada anterior seguiría reescribiendo `mi-negocio`: avisarlo al dueño.
- Borrar un negocio deja su estilo: sus videos lo usan.
- Los videos ya hechos siguen en `mi-negocio`. No adivinar de qué negocio eran; avisar al dueño.
- Así `Proyecto.plantilla` dice de qué negocio es un video, sin tocar el esquema. Esto **reemplaza** el «se usa
  el activo» de PLAN-MEMORIA F2 cuando el video usa un estilo de negocio.

**Aceptación:** crear un video con A, activar B, volver a renderizar: sigue con la marca de A. Prueba con dos
negocios y con quien ya tenía uno solo (nada cambia para él).

### C1 · La página «Mi negocio»

- `components/negocios.tsx`: ficha del activo (nombre, logo, colores) y los 5 pasos plegados con estado
  «Listo» / «Falta». El estado sale de una función pura (`lib/avance-negocio.ts`).
- Cada paso se guarda solo; no hay un formulario gigante. Preguntas cortas, una a una.
- `PrimerArranque` no cambia: sigue pidiendo tres datos.

**Aceptación:** capturas a 1440 px y teléfono; con un negocio vacío se entiende qué hacer primero.

### C2 · Datos de tu negocio

PLAN-MEMORIA **F1** tal cual (precios, horarios, qué ofreces y qué no, con vencimiento). Va dentro del paso 1.

### C3 · Tu imagen

- **Subir el logo** (PNG, JPG, SVG) reutilizando `guardarImagenSubida`; comprobar que `logoDeMarcaWeb` acepta
  la ruta y que un SVG se limpia (`lib/svg.ts`).
- Color principal y segundo color; al elegir logo, proponer ambos con `lib/paleta.ts` / `proponerRoles`.
- Letra de títulos y de texto: solo las que el render puede usar (`lib/fuentes-letra.ts`). `negocioDesdeLink`
  devuelve la que ya lee `marca-web`.
- `datosDeNegocio` (`lib/estilo-negocio.ts`) usa también segundo color y letra. Sin elegirlos, queda como hoy.
- **Sin logo:** 3 propuestas hechas por código (iniciales en un círculo con la paleta del tipo de negocio, como
  texto SVG; si ya eligió colores, esos). Sin IA, sin descargas y sin decir que es un logo registrado o único.
- **Vista «Así se ve»:** logo, colores, letra y un botón de muestra, más la tarjeta final de un video. Contraste
  con `hacerLegible`.
- «Ajustar más detalles» enlaza a «Tu estilo» (`/plantillas`) con el estilo de ese negocio abierto.

**Aceptación:** subir logo y elegir colores se ve en el siguiente video, la portada y las escenas 3D.

### C4 · Cómo hablas y qué te hace diferente

**Cómo hablas**
- Se puede llenar a mano con fichas: cómo suenas, palabras que usas, lo que nunca dirías.
- «Proponer con mis textos»: la persona pega textos suyos (web, publicaciones, respuestas) y la IA propone las
  tres listas. Nada se guarda hasta que las acepte.
- **Privacidad:** esos textos pueden traer datos de clientes. Solo modelo local (nunca `nube:`, aunque la
  persona haya elegido uno en la nube para otras cosas: comprobarlo en `llm-local.ts`), no se guardan, no van
  a registros y la pantalla pide quitar nombres y teléfonos.
- Lógica en `servicios/voz-marca.ts`, no confundir con `lib/voz.ts` (la voz que suena).

**Lo que te hace diferente** (plantilla de las capturas, 6 campos)
1. Ayudo a ___ que ___.
2. Le cuesta ___.
3. Hago ___ para que consiga ___.
4. A diferencia de ___, yo ___.
5. Pruebas: cifras o reseñas **reales** que la persona escriba. Nunca las propone la IA.
6. En una frase: se arma con código desde los campos anteriores y se puede editar.

**Aceptación:** pruebas con IA falsa (textos con órdenes dentro se tratan como datos, respuesta mal formada,
modelo en la nube elegido y aun así no sale; modelo local no disponible: aviso claro, se puede llenar a mano
y nada sale de la PC).

### C5 · Que todo Geeper lo use

Una sola función `contextoNegocio(id, hoy, para)` en `lib/memoria.ts` que arma el bloque `<datos>` y su regla,
con topes de tamaño. Es la `bloqueNegocio` de PLAN-MEMORIA F2 más voz y diferencia: **no crear dos**. Sin nada
guardado, cada pedido queda **idéntico** al de hoy. Mantener de PLAN-MEMORIA: el bloque se fija al pedir el
video (va en el `payload`), línea «Uso los datos de <negocio>» con casilla, y con producto de Dimerso manda la ficha.

| Dónde | Archivo | Qué recibe |
|---|---|---|
| Guion | `servicios/guion.ts` | todo |
| Título y descripción | `servicios/texto-publicacion.ts` | voz, datos |
| Mensajes a clientes | `servicios/mensajes-clientes-ia.ts` | todo (sumar a `fuentes` de `inventos`) |
| Ganchos del proyecto y títulos | `servicios/ganchos.ts`, `servicios/titulos.ts` | voz, diferencia |
| Proponer temas | `servicios/ideas-tema.ts` | a quién ayudas y su problema |
| Ideas de anuncios | `servicios/anuncios/ideas.ts` | voz y diferencia |
| Campaña nueva | `components/anuncios/` | rellena público, oferta y afirmaciones **sin aprobar** |
| «Antes de lanzar» | `lib/anuncios/prelanzamiento/` | público y diferencia, marcado como lo que dice el dueño |
| Invitación (tema) | `api/invitaciones/tema` | solo colores; no es publicidad del negocio |
| Subtítulos y traducción | PLAN-MEMORIA F3, `servicios/traducir.ts` | palabras que se escriben así y no se traducen |

- **No reciben nada:** clips de otras personas, «Segunda mirada», chat del asistente, ShadyAI y «Programas».
- «Lo que nunca dirías» se comprueba **en código** sobre la salida (como `terminosProhibidos`): si aparece, un
  reintento; si vuelve, se avisa. No basta con pedirlo al modelo.
- Revisar cada `nube:` de la tabla antes de sumar datos (`DECISIONES.md` §38).
- Skill `geeper` y agente `geeper-experto`: que lean el perfil y la memoria del negocio del proyecto (solo lectura).

**Aceptación:** una prueba por fila con IA falsa: sin datos es igual que hoy, con datos aparecen, un dato vencido
no, y dos negocios no se mezclan.

### C6 · A crear e ideas

- Paso 5 con 3 botones ya rellenos: un video, una campaña, mensajes a clientes.
- Temas listos armados **sin IA** desde «Lo que te hace diferente» («Cómo resolvemos <problema>», «Para quién
  es»), antes de los temas genéricos del tipo de negocio. Si faltan campos, quedan los de hoy.
- PLAN-MEMORIA **F4** («Mis ideas»).
- «Copiar mi negocio como texto»: un resumen en Markdown para pegar en otro asistente. Solo lo guardado.

### C7 · Que se conecte

- «Hoy» de Inicio (`lib/semana.ts`): si no hay nada más urgente, un punto con el paso que falta o un dato que
  conviene confirmar. Nunca más de uno.
- `PrimerVideo` y el chat del asistente enlazan al paso que corresponde (acciones ya registradas, sin IA).
- Con 2 o más negocios, mostrar el nombre del negocio en «Mis videos» (se sabe por el estilo). No filtrar
  Resultados ni campañas todavía.

## 5. Reglas

- US$0, sin dependencias nuevas, sin push, sin probar con GPU: `pnpm typecheck && pnpm lint && pnpm test` y
  capturas con la instancia aislada (`CLAUDE.md`, «Probar»). El dueño usa Geeper en vivo desde esta carpeta con
  datos reales: probar C0 sobre una **copia**.
- Textos con tuteo y sin jerga (`tests/sin-jerga.test.ts`). La IA corre solo al pulsar.
- Nada inventado: ni cifras, ni reseñas, ni urgencia. Lo que propone la IA se guarda solo si la persona lo acepta.
- Geeper en la web (`ES_WEB`): los pasos 2 a 4 que dependen del disco se ocultan; no duplicar la memoria.
- `git status` antes de empezar; commitea solo lo tuyo.

## 6. Fuera de este plan

Enviar correos, guardar contactos de clientes, leer redes o correos automáticamente, base de vectores, subir
documentos PDF o Word a la memoria y crear logos con modelos de imagen (usa la tarjeta; si el dueño lo quiere,
es un paso aparte por la cola).

## 7. Al terminar

Anotar en `docs/DECISIONES.md` el estilo por negocio y dónde vive la memoria. Dejar al dueño qué probar:
cambiar de negocio y rehacer un video viejo; subir su logo; llenar «Cómo hablas» y «Lo que te hace diferente»;
crear un video y leer el guion (usa la tarjeta).
