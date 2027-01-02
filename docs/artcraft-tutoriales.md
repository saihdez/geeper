# Tutoriales de ArtCraft Studio: cómo hacer bien sus flujos

<!-- Generado por `pnpm plataforma:mapa` desde src/lib/artcraft-tutoriales.ts. No editar a mano. -->

Resumen de los tutoriales en video de https://getartcraft.com/tutorials (revisados contra sus subtítulos el
2026-12-16). Lo que hace cada botón y cada tarjeta de **Home**: `docs/craft-wiki/artcraft-studio/`.

## Cuándo usar cada flujo

- Lienzo 2D: cuando lo que importa es la composición (qué va dónde), con texto o carteles en la imagen.
- Editor 3D: cuando importan la cámara, la perspectiva y la pose exacta, o varias tomas iguales del mismo personaje.
- Imagen → objeto 3D: cuando falta un objeto o personaje en la biblioteca y lo necesitas en la escena 3D.
- Cualquiera de los tres termina en **Image to Video** si la imagen tiene que moverse.

## Editor 2D: armar una escena con capas y generar a partir de ella

Video: https://www.youtube.com/watch?v=ZASPqlqUBQc

Componer a mano dónde va cada cosa (fondo, personajes, objetos) y que la IA convierta ese boceto en una imagen terminada.

**Pasos**

1. Abre el lienzo 2D y pon una imagen de fondo; estírala hasta cubrir todo el lienzo.
2. Suma los elementos principales como imágenes sueltas (PNG con fondo transparente, propios o descargados).
3. Ordena la profundidad con clic derecho → **Send Backwards** (de a una capa; mandarlo hasta el fondo lo esconde detrás del fondo).
4. Si una imagen trae fondo, clic derecho → **Remove Background** (en el video aún se estaba habilitando).
5. Duplica elementos con Ctrl+C y Ctrl+V, como en cualquier editor.
6. Con la **Brush tool** pinta o escribe lo que el boceto no deja claro (p. ej. un letrero con su texto).
7. Escribe el prompt describiendo la escena y pulsa **Generate**; tarda unos 20 segundos y el resultado aparece en la **Library**.
8. Si quieres movimiento, lleva esa imagen a **Image to Video**, describe el movimiento y genera.

**Consejos para que salga bien**

- Pon el estilo (p. ej. «live action») al principio o al final del prompt.
- Lo que deba leerse en la imagen, escríbelo en el prompt y márcalo con el pincel en el boceto.
- El boceto no tiene que ser perfecto: la IA lo reinterpreta y mejora; lo importante es la composición.
- Usar PNG con transparencia ahorra quitar fondos después.

## Editor 3D: set, personajes posados y cámara

Video: https://www.youtube.com/watch?v=pM4CxN-isrY

Controlar el encuadre, la perspectiva y la pose exacta de los personajes antes de generar (tomas consistentes).

**Pasos**

1. Abre el **3D Editor** y arrastra un set desde **Sets** (p. ej. un estadio).
2. Agrega un **Skybox** para cambiar el cielo y dar más luz.
3. Suma personajes u objetos (p. ej. desde **Creature**).
4. Ajusta el tamaño arrastrando los ejes, o con valores exactos en la tabla de la derecha.
5. Agrega un personaje posable y entra en **Pose mode**: aparece su esqueleto y giras cada articulación con las tres ruedas.
6. Para encuadrar no uses el zoom: en **Main View** cambia la distancia focal (**focal length**) de la cámara.
7. Escribe el prompt de la toma y pulsa **Generate**; unos 20 segundos después aparece en la **Library**.
8. Si quieres movimiento, pásala a **Image to Video** describiendo lo que pasa.

**Consejos para que salga bien**

- La tabla de la derecha sirve para medidas exactas; los ejes, para mover rápido.
- Posa articulación por articulación: el esqueleto sólo aparece en **Pose mode**.
- Cambiar la distancia focal da el look de cine que el zoom no da.
- Reusar el mismo set y personaje posado en varias tomas mantiene la consistencia entre imágenes.

## De imagen 2D a objeto 3D

Video: https://www.youtube.com/watch?v=t8F-sy_zyK4

Crear en 2D el objeto o personaje que no está en la biblioteca y volverlo un objeto 3D que se mueve, gira y escala en la escena 3D.

**Pasos**

1. En el lienzo 2D, bosqueja el objeto con el pincel (algo de sombra ayuda a que se entienda la profundidad).
2. Escribe el prompt del objeto y pulsa **Generate**.
3. En la imagen lista, pulsa **3D** (junto a **Download**); en unos 50 segundos el objeto aparece en **My Library**.
4. En el **3D Editor**, ponlo en la escena: gíralo, ubícalo y escálalo como cualquier objeto.
5. Ajusta la distancia focal, escribe el prompt de la toma (con detalles como la textura y el estilo) y genera.
6. Para movimiento, lleva el resultado a **Image to Video**.

**Consejos para que salga bien**

- Si quieres el objeto sobre un fondo limpio, pídelo así en el prompt (para el paso a 3D no hace falta).
- Un bloque simple en la escena 3D sirve de marcador: la IA dibuja ahí lo que pidas (p. ej. unos lentes de sol).
- Sirve mucho para ropa diseñada en 2D y para props o criaturas únicas que no hay en la biblioteca.
