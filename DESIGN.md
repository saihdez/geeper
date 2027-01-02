# Cómo se ve Geeper

Geeper se ve sencillo y tranquilo, al estilo de las apps de Apple en modo oscuro. Toma ideas de otras apps (el
ArtCraft Launcher, por ejemplo) en cómo se organiza una pantalla, nunca en cómo se ve.

## Reglas

- **Una página empieza igual siempre:** `<h1 className="titulo-pagina">` y, justo debajo, un `<p>` con qué se hace
  ahí (sale con el estilo de bajada solo). Las acciones de la página van a la derecha del título.
- **Ancho:** todas las páginas van en el mismo contenedor centrado (`#contenido`, hasta 140rem) y sus bloques usan
  todo ese ancho. No pongas `max-w-*` ni `mx-auto` en el bloque de una página; sólo en un párrafo largo, para que se
  lea bien, o en algo que tiene su propia medida (el marco de un teléfono, un juego).
- **Colores:** los del `@theme` de `src/app/globals.css` (`fondo`, `panel`, `elevado`, `borde`, `tenue`, `acento`).
  Un solo azul de acción: `acento` (#0a84ff) en iconos, bordes y barras, y `boton` (#0071e3) de fondo cuando lleva letra blanca, para que se lea. Verde #30d158 para «listo» o encendido; naranja #ff9f0a para avisos.
- **Formas:** tarjetas con `rounded-[var(--radius-tarjeta)]` (14 px), `bg-panel` y borde `border-white/[.06]`; controles
  con `--radius-control` (10 px). Nada de esquinas cuadradas ni marcos con esquinas dibujadas.
- **Texto:** en minúsculas normales. Nada de mayúsculas con letras separadas ni letra de máquina de escribir para
  etiquetas; los títulos de grupo usan `titulo-grupo`.
- **Iconos:** los de línea de `src/components/iconos-secciones.tsx` (`<Icono ruta="carpeta" />`), nunca un emoji. Si falta uno, se dibuja ahí.
- **Controles:** `.boton` y `.boton-primario`; para elegir entre pocas opciones o pestañas, `.segmentado` con
  `.segmento` dentro (marca lo elegido con `aria-selected`, `aria-pressed` o `aria-checked`). Interruptores como los
  de iOS (`Interruptor` en `media-ajustes.tsx`). Ajustes en grupos (`Caja` + `Fila`).
- **Tocar con el dedo:** un enlace o un paso más bajo que un botón lleva `zona-toque`: agranda dónde se toca, no lo que ocupa.
- **Pantallas largas:** si no entra en una vista (1440×900 y 390×844 en el teléfono), se parte en secciones con `Secciones` y las listas van de a páginas con `usePaginado`
  (`src/components/ventanas.tsx`). Nada de apilar tarjetas hacia abajo ni de crear otras pestañas a mano.
- **Dibujos:** una sección vacía o un 404 puede llevar un dibujo de línea que responde al cursor (`Dibujo` en
  `src/components/dibujo.tsx`; en `Vacio`, `dibujo="…"`). Uno por pantalla y sólo si el objeto dice de qué va: cajas en
  fila para los trabajos, un teclado para los juegos. Nunca en una pantalla con contenido ni por adornar.
- **Movimiento:** las curvas `--ease-out` / `--ease-in-out`; responder al apretar, no al soltar. Se anima `transform` y
  `opacity`, nunca `transition: all`, `ease-in` ni `scale(0)`. `tests/movimiento.test.ts` lo comprueba, también en las webs
  e invitaciones que crea Geeper.
- **Ya viene hecho** (`src/app/movimiento.css`): el fundido de pestañas (`role="tabpanel"`) y páginas, y la pastilla que se desliza en `.segmentado`.
  Para lo demás: una miniatura que se abre, `crecer()`; una imagen que cambia en su lugar, `animate-cruza` con `key`; un texto corto que cambia,
  `enfoca` con `key` en un `<span>` dentro del `role="status"`.

## Encabezado y modo claro

- **Encabezado igual en todas las secciones** (`src/components/cabecera.tsx`): Asistente, avisos (campana),
  modo claro u oscuro y Configuración, a la derecha. En pantallas anchas es una franja translúcida fija arriba;
  en el teléfono los mismos botones van en la franja del menú. Una sección no pone su propia campana ni su
  engranaje: si quiere avisar algo, lo publica con `publicarAviso` (`src/lib/avisos-cliente.ts`).
- **Avisar fuera de Geeper** lo hace un solo lugar (`src/components/avisar-afuera.tsx`): una vez, al final de la tanda, y nunca mientras se graba.
  Una pantalla no cambia `document.title` ni usa `Notification` por su cuenta (salvo el reloj del grabador).
- **Modo claro sin reescribir pantallas** (`src/app/tema-claro.css`): con `<html data-tema="claro">` se
  invierten las variables de Tailwind (el blanco pasa a ser la tinta y cada escala de color se da vuelta). Por
  eso, en un componente nuevo: colores de Tailwind o tokens (`text-texto`, `text-texto-2`, `bg-panel`,
  `text-enlace`, `text-verde`, `text-naranja`, `rgb(var(--tinta) / x)`), nunca un `#hex` para texto o
  superficies. Lo que va sobre el azul de acción queda en blanco solo. Algo que debe seguir oscuro en los dos
  modos (un visor de video) lleva la clase `siempre-oscuro`.
