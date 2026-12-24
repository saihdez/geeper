# Plan: que Geeper recuerde tu negocio (2026-12-10)

> Encargo para otro agente. Origen: captura de una lista de repos de Obsidian («los que de verdad necesitas»).
> Reglas del repo: `CLAUDE.md` y `docs/EN-VIVO.md`. Vara de pantalla: `docs/PLAN-RENOVACION.md` §0.

## 0. Qué se toma de cada repo

Ninguno se instala ni se integra. Se toman **ideas**; el código es de Geeper.

| Repo (estrellas y licencia, 2026-12-10) | Qué es | Para Geeper |
|---|---|---|
| [Ar9av/obsidian-wiki](https://github.com/Ar9av/obsidian-wiki) (3,9k, MIT) | Memoria en archivos Markdown que mantiene un agente | **La idea principal:** anotar una vez y reusar, saber de dónde salió cada dato y avisar cuando envejece. No instalar: pide Python, pone ganchos de sesión y puede leer los historiales de chat |
| [kepano/kepano-obsidian](https://github.com/kepano/kepano-obsidian) (7k, MIT) | Plantilla personal de notas con propiedades y vistas por categoría | Solo el patrón de F4: cada nota tiene un **estado** y se ve como lista |
| [kepano/obsidian-skills](https://github.com/obsidianmd/obsidian-skills) (58k, MIT; hoy en `obsidianmd/`) | Skills para que un agente escriba Markdown, Bases y Canvas de Obsidian y limpie páginas web (`defuddle`) | Nada para la app. Sirve si el dueño usa Obsidian, y eso es aparte de Geeper |
| [groepl/Obsidian-Templates](https://github.com/groepl/Obsidian-Templates) (2k, MIT) | Plantillas Zettelkasten para apuntes | Nada |
| [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases) (24k, sin licencia detectada) | Lista de plugins y temas de Obsidian | Nada |

La imagen muestra además un sexto y un séptimo que no se leen. El nombre «Obsidian-Templates» se identificó
por coincidir nombre y estrellas.

## 1. El problema

- Los datos del negocio (precios, horarios, qué se ofrece, qué no) no se guardan. `PerfilNegocio` (`lib/perfil.ts`)
  tiene nombre, rubro, enlace, ciudad y estilo.
- El guion (`servicios/guion.ts`) no recibe nada del negocio. Título y mensajes reciben solo nombre, ciudad o enlace. Solo los
  productos de Dimerso tienen hechos verificados (`bloqueProducto`, `lib/anuncios/producto-real.ts`).
- En cada campaña de anuncios las afirmaciones se escriben de nuevo.
- Los «Nombres difíciles» de un clip (`components/clips.tsx`) se escriben cada vez y no se guardan.
- Las ideas de «proponer temas» se pierden al salir de «Nuevo video».

## Reglas para quien implemente

- US$0, sin dependencias nuevas, sin push, sin probar con GPU: `pnpm typecheck && pnpm lint && pnpm test` y capturas
  a 1440 px y teléfono con la instancia aislada (`CLAUDE.md`, «Probar»).
- El dueño usa Geeper en vivo desde esta carpeta, con sus datos reales: cambios de formato solo **sumando**.
- **No agregar campos a `negocios.json`:** `z.object` descarta las claves que no conoce, y una app instalada anterior
  los borraría al guardar. La memoria va aparte: `<GEEPER_DATA>/memoria/<idNegocio>.json`, con `escribirAtomico`.
  El id del negocio se valida antes de armar la ruta. Sin cambios en Prisma ni en `geeper.json`.
- Un archivo ilegible no se pisa: se avisa y se deja como está.
- Textos con tuteo y sin jerga (`tests/sin-jerga.test.ts`). **Ningún destino nuevo en el menú.** En pantalla no se
  dice «memoria», «hecho» ni «glosario»: «Datos de tu negocio», «Dato», «Palabras que se escriben así».
- La IA corre solo al pulsar. Lo guardado va en los pedidos dentro de `<datos>`, marcado como datos y no como
  instrucciones. Con un modelo en la nube vale lo de `DECISIONES.md` §38: revisar `pedirJson` (`nube:`) antes de sumar
  datos a un pedido que hoy puede salir de la PC.
- Geeper en la web (`ES_WEB`, `docs/WEB.md`): el perfil vive en el navegador y esta memoria no. En la web la sección
  se oculta; no se inventa una segunda copia.
- Otra sesión puede estar editando: `test -e` antes de crear y commitea solo lo tuyo.
- Orden: F1, F2, F3, F4. Cada fase es un commit y se entrega sola.

## F1 · «Datos de tu negocio»

- `src/lib/memoria.ts` (puro, esquema Zod) y `memoria-disco.ts` (patrón de `perfil-disco.ts`).
- Cada dato: `id`, `texto` (una frase, máx. 200), `tipo` (precio, horario, oferta, lo que haces, lo que **no**
  haces, otro), `anotado` (fecha), `vence` (opcional). Máximo 60 por negocio.
- Interfaz dentro de «Tu negocio» (`components/negocios.tsx`), plegada: añadir, editar, borrar. Nada se agrega solo.
- Un dato vencido se muestra como «Venció» y **no** se usa. Un precio u oferta sin revisar hace 90 días se marca
  «¿Sigue igual?», con «Sí, sigue» (actualiza la fecha).
- Sin campos para datos de clientes ni de otras personas; nota: «Solo cosas de tu negocio que dirías en público».

**Aceptación:** vencidos y por revisar (función pura con la fecha como parámetro), archivo ausente o roto, id de
negocio con `../`, y dos negocios que no se mezclan.

## F2 · Usar esos datos al escribir

Una sola función, `bloqueNegocio(datos, hoy)` en `memoria.ts`, con su regla, siguiendo `bloqueProducto` y
`reglaProducto`: solo afirmar lo que está ahí, nunca decir lo que está en «no haces», ninguna cifra que no figure.
Con el mismo tope de cantidad y letras. **Si el video es de un producto de Dimerso (hay `ficha`), no se mezclan:
manda la ficha.**

| Dónde | Archivo | Cuidado |
|---|---|---|
| Guion | `servicios/guion.ts`, `worker/ejecutores.ts` (cerca de la línea 108) | Ver abajo |
| Título y descripción | `servicios/texto-publicacion.ts`, `api/proyectos/[id]/sugerir-texto` | |
| Avisa a tus clientes | `servicios/mensajes-clientes-ia.ts` | Sumar los datos vigentes a `fuentes` en `armarMensajes`; si no, `inventos()` rechaza un precio verdadero |
| Ganchos del proyecto | `servicios/ganchos.ts`, `api/proyectos/[id]/ganchos` | **No** en ganchos de clips: es el video de otra persona |
| Campaña nueva | `components/anuncios/` y `lib/anuncios/esquema.ts` | Botón «Traer los datos de tu negocio»: entran como afirmaciones **sin aprobar**, sin duplicar al repetir |

- **Guion:** en «Automático» lo escribe MoneyPrinterTurbo y no recibe estos datos. Si el negocio tiene datos
  vigentes, escribirlo con `escribirGuion` (queda en el `payload`, así relanzar no reescribe). Confirma antes en
  `cola.ts` cómo entra el `payload` en `input_hash`, y que el turno de GPU se pida como hoy.
- **El negocio se fija al pedir el video, no al ejecutarlo:** la cola puede tardar y la persona puede cambiar de
  negocio entre tanto. Guardar en el `payload` el bloque de datos ya armado (o nada, si desmarcó la casilla); el
  worker usa eso y no lee el negocio activo.
- La «Segunda mirada» **no** recibe nada de esto (§43).
- Donde se use, una línea visible: «Uso los datos de <negocio>», con casilla para no usarlos en este video. El
  proyecto no guarda de qué negocio es: se usa el activo, y por eso hay que nombrarlo.

**Aceptación:** pruebas de cada pedido con IA falsa: con datos, sin datos (el pedido queda **igual que hoy**), dato
vencido ausente, `ficha` presente sin datos del negocio y un precio guardado que no se rechaza.

## F3 · «Palabras que se escriben así»

- En el mismo archivo y la misma pantalla de F1: nombres de marca, productos, lugares y personas del equipo
  (máx. 60 términos).
- Clips: «Nombres difíciles» arranca con esa lista (editable) usando `sumarAlGlosario` (`lib/glosario.ts`).
- Videos propios: pasar `glosario` a las llamadas de `transcribir` (`lib/voz.ts`) que hoy no lo reciben. Revisa cada
  llamador y que el glosario entre en los `params` del paso (como en `importador-clip.ts`), para que la caché no
  devuelva la transcripción vieja.
- Respetar `limpiarGlosario` (400 caracteres). `whisper.ts` avisa que sobre casi silencio puede repetir el
  glosario: mandar solo términos cortos.
- No aprender solo de las correcciones de subtítulos: queda para después, si el dueño lo pide.

**Aceptación:** unión sin repetidos y dentro del límite; la lista cambia la clave de caché; vacía no cambia nada.

## F4 · «Mis ideas»

- `<GEEPER_DATA>/memoria/<idNegocio>.json` también guarda `ideas`: `texto`, `origen` (escrita, propuesta de temas,
  hueco de la competencia), `estado` (por hacer, hecha, descartada), `anotada`. Máximo 200.
- «Guardar para después» en `components/ideas-tema.tsx` y en los huecos de «Lo que nadie está contando»
  (`components/anuncios/espia.tsx`).
- En «Nuevo video», lista plegada «Mis ideas» junto al tema; «Usar» llena el tema. Pasa a «hecha» al crear el video,
  no al tocarla.
- Sin IA y sin contenido copiado de otros: solo el tema en una frase.

**Aceptación:** no duplica (sin distinguir mayúsculas ni acentos), marca «hecha» solo si el video se creó.

## 2. Descartado

- **Integrar Obsidian** (exportar notas, Bases, Canvas, un plugin): quien usa Geeper no necesita saber qué es. Si el
  dueño usa Obsidian y quiere sus videos y resultados ahí, es otro plan: pregúntale antes.
- **Memoria que se llena sola** leyendo guiones, chats o historiales: mete en los videos cosas que nadie confirmó.
- **`defuddle` como dependencia** para leer páginas: Geeper ya tiene su lector (`lib/marca-web.ts`).
- **Buscador por similitud o base de vectores:** con 60 datos por negocio van todos en el pedido.

## Al terminar

Anotar en `docs/DECISIONES.md` dónde vive la memoria y por qué no va en `negocios.json`. Revisar que el respaldo
(`lib/respaldo.ts`) incluya `memoria/`. Dejar al dueño qué probar: escribir 3 datos y crear un video, sugerir el
texto y un clip con una palabra de su lista.
