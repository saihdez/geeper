/**
 * Acciones listas: cosas hechas que se le piden a una foto sin saber escribir instrucciones («tu logo en una
 * taza», «hazme un dibujo», «quita esto»). Cada una es un dato: qué pide, qué opciones tiene y qué se le dice
 * al modelo (Qwen Image Edit, en inglés, que es como mejor lo sigue). Los textos que ve la persona están en
 * mensajes/<idioma>/acciones.json, en `lista.<id>`. Puro: lo usan la pantalla, el asistente y el servidor.
 */
export const TEMAS_ACCION = ["producto", "redes", "retratos", "arreglar", "fiestas"] as const;
export type TemaAccion = (typeof TEMAS_ACCION)[number];

/** Formas a las que se puede ampliar una foto. */
export const FORMAS_AMPLIAR = ["9:16", "1:1", "16:9", "4:5"] as const;
export type FormaAmpliar = (typeof FORMAS_AMPLIAR)[number];

/** Dónde pone Geeper la frase de la persona: título grande a un lado, o abajo. */
export type LugarRotulo = "lado" | "abajo";

export interface AccionFoto {
  id: string;
  tema: TemaAccion;
  /** Cuántas fotos pide: [mínimo, máximo] (el modelo mira hasta tres). */
  fotos: readonly [number, number];
  /** Si pide una frase. */
  texto?: "opcional" | "obligatorio";
  /** Variantes, con lo que se le dice al modelo en cada una. La primera es la de partida. */
  opciones?: Readonly<Record<string, string>>;
  /** La forma del resultado; sin valor, la de la foto. */
  forma?: "cuadrada" | "horizontal" | "vertical";
  /** «zona»: se pinta con el dedo qué cambiar. «ampliar»: la opción es la forma nueva. «agrandar»: SeedVR2, si está ComfyUI. */
  modo?: "zona" | "ampliar" | "agrandar";
  /** La frase no la dibuja el modelo (escribe con errores): la pone Geeper encima (src/servicios/rotulo.ts). */
  rotulo?: LugarRotulo;
  /** Muestra a una persona inventada: se avisa que es IA. */
  personaIA?: boolean;
  /** Lo que se le pide al modelo; `opcion` ya es el texto de la variante y `texto` va limpio. */
  instruccion: (d: { opcion: string; texto: string; fotos: number }) => string;
}

const IGUAL = "Keep its exact shape, proportions, colors, label and logo unchanged.";
const PERSONA = "Keep the same person: identical face, features, skin tone, hair, age, body and clothes.";
const extra = (texto: string) => (texto ? ` Also: ${texto}.` : "");

const LISTA = [
  {
    id: "producto-lugar", tema: "producto", fotos: [1, 1], texto: "opcional",
    opciones: {
      marmol: "on a white marble counter with soft morning window light",
      madera: "on a rustic wooden table with warm natural light and a few green leaves",
      estudio: "on a smooth podium in a photo studio with a softly lit pastel backdrop",
      naturaleza: "on a mossy rock in a bright forest with soft sunbeams",
      playa: "on clean sand at the beach with the sea out of focus at golden hour",
    },
    instruccion: ({ opcion, texto }) => `Place the product from the image ${opcion}. Professional product photography, realistic contact shadow and reflections, sharp focus on the product. ${IGUAL}${extra(texto)}`,
  },
  {
    id: "producto-blanco", tema: "producto", fotos: [1, 1],
    instruccion: () => `Turn this into a clean e-commerce catalog photo: the product centered on a pure white background with a soft natural shadow and even studio light, no other objects. ${IGUAL}`,
  },
  {
    id: "logo-objeto", tema: "producto", fotos: [1, 1], texto: "opcional",
    opciones: {
      taza: "a white ceramic mug on a desk", camiseta: "the chest of a plain t-shirt on a hanger", bolsa: "a paper shopping bag",
      gorra: "the front of a plain cap", caja: "a cardboard shipping box", letrero: "an illuminated shop sign above a store entrance",
    },
    instruccion: ({ opcion, texto }) => `Print the logo from the image on ${opcion}. The logo follows the surface naturally with realistic light and texture. Keep the logo exactly as it is: same shapes, letters and colors. Realistic mockup photo.${extra(texto)}`,
  },
  {
    id: "persona-producto", tema: "producto", fotos: [1, 1], texto: "opcional", forma: "vertical", personaIA: true,
    opciones: { mujer: "a friendly adult woman in her thirties", hombre: "a friendly adult man in his thirties" },
    instruccion: ({ opcion, texto }) => `Casual smartphone-style photo of ${opcion}, everyday clothes, at home in natural light, holding the product from the image toward the camera and smiling. The product is in focus at its real size. Natural hands. ${IGUAL}${extra(texto)}`,
  },
  {
    id: "plato", tema: "producto", fotos: [1, 1], texto: "opcional",
    instruccion: ({ texto }) => `Turn this into an appetizing restaurant menu photo: the same dish with the same ingredients and portion, fresh colors, soft side light, clean table and gently blurred background. Do not add ingredients.${extra(texto)}`,
  },
  {
    id: "portada", tema: "redes", fotos: [1, 1], texto: "obligatorio", forma: "horizontal", rotulo: "lado",
    instruccion: () => `Make an eye-catching video thumbnail from this photo: main subject large on the right half, and the left half a simple, darker, uncluttered background with empty space. No text, no letters, no logos added. ${PERSONA}`,
  },
  {
    id: "anuncio", tema: "redes", fotos: [1, 1], texto: "obligatorio", rotulo: "abajo",
    opciones: { limpio: "minimal and elegant, lots of empty space", alegre: "bright and playful, with bold flat colors", oscuro: "dark and premium, with dramatic light" },
    instruccion: ({ opcion }) => `Design a social media ad photo with the product from the image as the hero, in the upper two thirds. Style: ${opcion}. The bottom third stays plain and empty. Do not add any text or letters. ${IGUAL}`,
  },
  {
    id: "juntar", tema: "redes", fotos: [2, 3], texto: "opcional",
    instruccion: ({ texto, fotos }) => `Combine the main subjects of the ${fotos} images into one single natural photo, together in the same place, with matching light, scale and perspective. Keep every person and object identical to its own image.${extra(texto)}`,
  },
  {
    id: "foto-profesional", tema: "retratos", fotos: [1, 1],
    opciones: { estudio: "a neutral gray studio backdrop", oficina: "a bright modern office out of focus", exterior: "a calm outdoor street out of focus" },
    instruccion: ({ opcion }) => `Turn this into a professional profile portrait from the chest up with ${opcion}, flattering soft light and sharp eyes. ${PERSONA} Natural skin texture, no beauty retouching.`,
  },
  {
    id: "dibujo", tema: "retratos", fotos: [1, 1],
    opciones: {
      caricatura: "a friendly hand-drawn cartoon with clean outlines", acuarela: "a delicate watercolor painting on textured paper", lapiz: "a detailed graphite pencil sketch",
      animado3d: "a polished 3D animated movie character", anime: "a colorful anime illustration", plastilina: "a handmade clay stop-motion figure", figura: "a collectible toy figure standing on a round base on a desk",
    },
    instruccion: ({ opcion }) => `Redraw this image as ${opcion}. Keep the pose, composition, clothes and recognizable features of the subject.`,
  },
  {
    id: "movimiento", tema: "retratos", fotos: [1, 1],
    instruccion: () => `Add a creative long-exposure motion effect: soft ghosted trails of the subject and light streaks in the background, while the face or the main part of the subject stays sharp. ${PERSONA}`,
  },
  { id: "quitar", tema: "arreglar", fotos: [1, 1], modo: "zona", instruccion: () => "Fill the green area with the background that would naturally be there, continuing the surrounding textures, lines and light. Nothing new in that area: no objects, no people, no text." },
  { id: "cambiar", tema: "arreglar", fotos: [1, 1], modo: "zona", texto: "obligatorio", instruccion: ({ texto }) => `Fill the green area with: ${texto}. Match the perspective, light, shadows, grain and colors of the rest of the photo so it looks like it was always there.` },
  {
    id: "ampliar", tema: "arreglar", fotos: [1, 1], modo: "ampliar", texto: "opcional",
    opciones: Object.fromEntries(FORMAS_AMPLIAR.map((f) => [f, f])),
    instruccion: ({ texto }) => `Fill the green borders by continuing the scene naturally beyond the photo: same place, light, perspective and textures. Do not add new people or text.${extra(texto)}`,
  },
  {
    id: "luz", tema: "arreglar", fotos: [1, 1],
    opciones: {
      atardecer: "warm golden hour sunlight from the side", dia: "bright soft daylight", ventana: "gentle window light from one side",
      estudio: "clean studio lighting with a softbox", noche: "night, with cool moonlight and a few warm lamps", neon: "pink and blue neon lights",
    },
    instruccion: ({ opcion }) => `Change only the lighting of this photo to ${opcion}. Keep the subject, place, composition and every object the same, with coherent shadows and highlights.`,
  },
  {
    id: "restaurar", tema: "arreglar", fotos: [1, 1],
    opciones: { color: "Colorize it with natural, believable colors.", original: "Keep its original tones: do not colorize." },
    instruccion: ({ opcion }) => `Restore this old photo: remove scratches, stains, folds and dust, and recover faded contrast. ${opcion} Keep every face and detail faithful; do not invent features.`,
  },
  { id: "mejorar", tema: "arreglar", fotos: [1, 1], modo: "agrandar", instruccion: () => "Enhance this photo: remove noise and blur, balance exposure and white balance, recover fine detail. Keep the content, faces, text and composition exactly the same. Natural look." },
  {
    id: "cuarto", tema: "arreglar", fotos: [1, 1], texto: "opcional",
    opciones: { moderno: "modern and bright", calido: "cozy with wood and plants", minimalista: "minimalist and tidy", industrial: "industrial with metal and brick" },
    instruccion: ({ opcion, texto }) => `Redecorate this room in a ${opcion} style with realistic furniture and decor. Keep the walls, windows, doors, room size and camera angle exactly the same.${extra(texto)}`,
  },
  {
    id: "fiesta", tema: "fiestas", fotos: [1, 1], texto: "opcional",
    opciones: {
      navidad: "Christmas: warm string lights, a decorated tree and garlands", cumple: "a birthday party: balloons, confetti and a cake", halloween: "a friendly Halloween: pumpkins, cobwebs and orange light",
      amor: "Valentine's Day: roses, soft pink light and paper hearts", madre: "Mother's Day: fresh flower bouquets and soft pastel light", ano: "New Year's Eve: gold confetti, sparkles and fireworks in the background",
    },
    instruccion: ({ opcion, texto }) => `Decorate this scene for ${opcion}. Keep the main subject identical and in the same position: same face, clothes, shape, colors and labels. Realistic light on the subject. No text.${extra(texto)}`,
  },
  {
    id: "tarjeta", tema: "fiestas", fotos: [1, 1], texto: "obligatorio", forma: "vertical", rotulo: "abajo",
    instruccion: () => "Design a beautiful greeting card using this photo as the main picture, with an elegant decorated border. The bottom quarter stays plain and empty. Do not add any text or letters. Keep the people and objects in the photo identical.",
  },
] as const satisfies readonly AccionFoto[];

export type IdAccion = (typeof LISTA)[number]["id"];
export const ACCIONES_FOTO: readonly (AccionFoto & { id: IdAccion })[] = LISTA;
export const IDS_ACCION = LISTA.map((a) => a.id) as [IdAccion, ...IdAccion[]];
export const accionFoto = (id: string) => ACCIONES_FOTO.find((a) => a.id === id);

/** Herramientas que ya tienen su página y se ofrecen junto a las acciones. */
export const HERRAMIENTAS_FOTO: Record<"productoVideo" | "personaVideo" | "giro" | "transicion" | "medidas" | "variasFotos" | "fondo" | "angulos" | "foto3d", { ruta: string; tema: TemaAccion; /** Recibe la foto elegida (`foto=`). */ foto?: true }> = {
  productoVideo: { ruta: "/foto-a-video?modo=producto", tema: "producto", foto: true },
  personaVideo: { ruta: "/foto-a-video?modo=persona", tema: "producto", foto: true },
  giro: { ruta: "/foto-a-video?modo=giro", tema: "redes", foto: true },
  transicion: { ruta: "/foto-a-video?modo=transicion", tema: "redes", foto: true },
  medidas: { ruta: "/varias-fotos?para=medidas", tema: "redes", foto: true },
  variasFotos: { ruta: "/varias-fotos", tema: "arreglar" },
  fondo: { ruta: "/fondo", tema: "arreglar" },
  angulos: { ruta: "/angulos", tema: "arreglar" },
  foto3d: { ruta: "/foto-a-3d", tema: "producto" },
};

export const MAX_TEXTO_ACCION = 200;

/** Lo que falta para poder pedirla, o null si está completa. */
export function faltaAccion(a: AccionFoto, d: { fotos: number; texto: string; zona: boolean }): "foto" | "fotos" | "texto" | "zona" | null {
  if (d.fotos < a.fotos[0]) return a.fotos[0] > 1 ? "fotos" : "foto";
  if (a.modo === "zona" && !d.zona) return "zona";
  return a.texto === "obligatorio" && !d.texto.trim() ? "texto" : null;
}

/** La frase de la persona sin comillas, saltos ni punto final. */
export const fraseLimpia = (texto: string) => texto.replace(/["“”«»\s]+/g, " ").trim().replace(/\.+$/, "").slice(0, MAX_TEXTO_ACCION);

/** La instrucción final. */
export function instruccionAccion(a: AccionFoto, d: { opcion?: string; texto: string; fotos: number }): string {
  const claves = Object.keys(a.opciones ?? {});
  const opcion = a.opciones?.[d.opcion && claves.includes(d.opcion) ? d.opcion : claves[0]!] ?? "";
  return a.instruccion({ opcion, texto: fraseLimpia(d.texto), fotos: d.fotos });
}
