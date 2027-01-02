/**
 * Los tutoriales oficiales de ArtCraft Studio (https://getartcraft.com/tutorials), resumidos en pasos y consejos para
 * que el asistente y los agentes sepan hacer bien sus flujos (2D, 3D e imagen → objeto 3D).
 *
 * Son videos sin licencia libre: aquí va un resumen con palabras propias, revisado contra sus subtítulos el
 * 2026-12-16, y el enlace a cada video; no la transcripción. Los nombres de botones van en inglés, como en la app.
 * Lo usan `craft-wiki.ts` (`guiaDe("artcraft")`) y `docs/artcraft-tutoriales.md` (`pnpm plataforma:mapa`).
 */

export interface TutorialArtcraft {
  slug: string;
  titulo: string;
  video: string;
  para: string;
  pasos: string[];
  consejos: string[];
}

export const TUTORIALES_ARTCRAFT: TutorialArtcraft[] = [
  {
    slug: "2d-editor-basics",
    titulo: "Editor 2D: armar una escena con capas y generar a partir de ella",
    video: "https://www.youtube.com/watch?v=ZASPqlqUBQc",
    para: "Componer a mano dónde va cada cosa (fondo, personajes, objetos) y que la IA convierta ese boceto en una imagen terminada.",
    pasos: [
      "Abre el lienzo 2D y pon una imagen de fondo; estírala hasta cubrir todo el lienzo.",
      "Suma los elementos principales como imágenes sueltas (PNG con fondo transparente, propios o descargados).",
      "Ordena la profundidad con clic derecho → **Send Backwards** (de a una capa; mandarlo hasta el fondo lo esconde detrás del fondo).",
      "Si una imagen trae fondo, clic derecho → **Remove Background** (en el video aún se estaba habilitando).",
      "Duplica elementos con Ctrl+C y Ctrl+V, como en cualquier editor.",
      "Con la **Brush tool** pinta o escribe lo que el boceto no deja claro (p. ej. un letrero con su texto).",
      "Escribe el prompt describiendo la escena y pulsa **Generate**; tarda unos 20 segundos y el resultado aparece en la **Library**.",
      "Si quieres movimiento, lleva esa imagen a **Image to Video**, describe el movimiento y genera.",
    ],
    consejos: [
      "Pon el estilo (p. ej. «live action») al principio o al final del prompt.",
      "Lo que deba leerse en la imagen, escríbelo en el prompt y márcalo con el pincel en el boceto.",
      "El boceto no tiene que ser perfecto: la IA lo reinterpreta y mejora; lo importante es la composición.",
      "Usar PNG con transparencia ahorra quitar fondos después.",
    ],
  },
  {
    slug: "3d-editor-basics",
    titulo: "Editor 3D: set, personajes posados y cámara",
    video: "https://www.youtube.com/watch?v=pM4CxN-isrY",
    para: "Controlar el encuadre, la perspectiva y la pose exacta de los personajes antes de generar (tomas consistentes).",
    pasos: [
      "Abre el **3D Editor** y arrastra un set desde **Sets** (p. ej. un estadio).",
      "Agrega un **Skybox** para cambiar el cielo y dar más luz.",
      "Suma personajes u objetos (p. ej. desde **Creature**).",
      "Ajusta el tamaño arrastrando los ejes, o con valores exactos en la tabla de la derecha.",
      "Agrega un personaje posable y entra en **Pose mode**: aparece su esqueleto y giras cada articulación con las tres ruedas.",
      "Para encuadrar no uses el zoom: en **Main View** cambia la distancia focal (**focal length**) de la cámara.",
      "Escribe el prompt de la toma y pulsa **Generate**; unos 20 segundos después aparece en la **Library**.",
      "Si quieres movimiento, pásala a **Image to Video** describiendo lo que pasa.",
    ],
    consejos: [
      "La tabla de la derecha sirve para medidas exactas; los ejes, para mover rápido.",
      "Posa articulación por articulación: el esqueleto sólo aparece en **Pose mode**.",
      "Cambiar la distancia focal da el look de cine que el zoom no da.",
      "Reusar el mismo set y personaje posado en varias tomas mantiene la consistencia entre imágenes.",
    ],
  },
  {
    slug: "turn-images-into-objects",
    titulo: "De imagen 2D a objeto 3D",
    video: "https://www.youtube.com/watch?v=t8F-sy_zyK4",
    para: "Crear en 2D el objeto o personaje que no está en la biblioteca y volverlo un objeto 3D que se mueve, gira y escala en la escena 3D.",
    pasos: [
      "En el lienzo 2D, bosqueja el objeto con el pincel (algo de sombra ayuda a que se entienda la profundidad).",
      "Escribe el prompt del objeto y pulsa **Generate**.",
      "En la imagen lista, pulsa **3D** (junto a **Download**); en unos 50 segundos el objeto aparece en **My Library**.",
      "En el **3D Editor**, ponlo en la escena: gíralo, ubícalo y escálalo como cualquier objeto.",
      "Ajusta la distancia focal, escribe el prompt de la toma (con detalles como la textura y el estilo) y genera.",
      "Para movimiento, lleva el resultado a **Image to Video**.",
    ],
    consejos: [
      "Si quieres el objeto sobre un fondo limpio, pídelo así en el prompt (para el paso a 3D no hace falta).",
      "Un bloque simple en la escena 3D sirve de marcador: la IA dibuja ahí lo que pidas (p. ej. unos lentes de sol).",
      "Sirve mucho para ropa diseñada en 2D y para props o criaturas únicas que no hay en la biblioteca.",
    ],
  },
];

export const CUANDO_TUTORIAL_ARTCRAFT = [
  "Lienzo 2D: cuando lo que importa es la composición (qué va dónde), con texto o carteles en la imagen.",
  "Editor 3D: cuando importan la cámara, la perspectiva y la pose exacta, o varias tomas iguales del mismo personaje.",
  "Imagen → objeto 3D: cuando falta un objeto o personaje en la biblioteca y lo necesitas en la escena 3D.",
  "Cualquiera de los tres termina en **Image to Video** si la imagen tiene que moverse.",
];

/** Los tutoriales en texto corto para la IA (los más relevantes al pedido primero). */
export function textoTutorialesArtcraft(relevancia: (t: string) => number = () => 0): string {
  const orden = [...TUTORIALES_ARTCRAFT].map((t, i) => ({ t, r: relevancia(`${t.titulo} ${t.para} ${t.pasos.join(" ")}`), i })).sort((a, b) => b.r - a.r || a.i - b.i);
  return [
    "## Tutoriales oficiales (getartcraft.com/tutorials)",
    ...CUANDO_TUTORIAL_ARTCRAFT.map((c) => `- ${c}`),
    ...orden.map(({ t }) => [`\n### ${t.titulo}`, t.para, ...t.pasos.map((p, i) => `${i + 1}. ${p}`), ...t.consejos.map((c) => `- ${c}`)].join("\n")),
  ].join("\n");
}

/** docs/artcraft-tutoriales.md */
export function documentoTutorialesArtcraft(): string {
  return [
    "# Tutoriales de ArtCraft Studio: cómo hacer bien sus flujos",
    "",
    "<!-- Generado por `pnpm plataforma:mapa` desde src/lib/artcraft-tutoriales.ts. No editar a mano. -->",
    "",
    "Resumen de los tutoriales en video de https://getartcraft.com/tutorials (revisados contra sus subtítulos el",
    "2026-12-16). Lo que hace cada botón y cada tarjeta de **Home**: `docs/craft-wiki/artcraft-studio/`.",
    "",
    "## Cuándo usar cada flujo",
    "",
    ...CUANDO_TUTORIAL_ARTCRAFT.map((c) => `- ${c}`),
    ...TUTORIALES_ARTCRAFT.flatMap((t) => [
      "",
      `## ${t.titulo}`,
      "",
      `Video: ${t.video}`,
      "",
      t.para,
      "",
      "**Pasos**",
      "",
      ...t.pasos.map((p, i) => `${i + 1}. ${p}`),
      "",
      "**Consejos para que salga bien**",
      "",
      ...t.consejos.map((c) => `- ${c}`),
    ]),
    "",
  ].join("\n");
}
