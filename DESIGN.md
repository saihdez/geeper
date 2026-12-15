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
  Un solo azul de acción (`acento`, #0a84ff). Verde #30d158 para «listo» o encendido; naranja #ff9f0a para avisos.
- **Formas:** tarjetas con `rounded-[var(--radius-tarjeta)]` (14 px), `bg-panel` y borde `border-white/[.06]`; controles
  con `--radius-control` (10 px). Nada de esquinas cuadradas ni marcos con esquinas dibujadas.
- **Texto:** en minúsculas normales. Nada de mayúsculas con letras separadas ni letra de máquina de escribir para
  etiquetas; los títulos de grupo usan `titulo-grupo`.
- **Controles:** `.boton` y `.boton-primario`; para elegir entre pocas opciones o pestañas, `.segmentado` con
  `.segmento` dentro (marca lo elegido con `aria-selected`, `aria-pressed` o `aria-checked`). Interruptores como los
  de iOS (`Interruptor` en `media-ajustes.tsx`). Ajustes en grupos (`Caja` + `Fila`).
- **Movimiento:** las curvas `--ease-out` / `--ease-in-out`; responder al apretar, no al soltar.
