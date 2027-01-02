/**
 * La ficha de cada app de Apps (lo que se ve al tocarla): qué es, qué hace, capturas y las notas de sus
 * versiones. Las de la Craft App Suite salen del catálogo firmado del ArtCraft Launcher, traducidas con
 * `catalogo-launcher-es.json` (lo que no esté ahí queda en inglés). Las capturas se bajan una vez de
 * getartcraft.com y quedan en `<datos>/capturas-apps/`; las notas, de las releases públicas de GitHub,
 * guardadas 6 horas en `<datos>/notas-apps/`.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { catalogoLauncher, URL_CAPTURA } from "./catalogo-launcher";
import ES from "./catalogo-launcher-es.json";
import { dirDatos } from "./rutas";

const TRADUCCION: Readonly<Record<string, string>> = ES;
/** El texto del catálogo en español, si está traducido (función pura). */
export const enEspanol = (texto: string) => (Object.hasOwn(TRADUCCION, texto) ? TRADUCCION[texto]! : texto);

export interface Ficha {
  titular: string;
  acerca: string;
  plataformas: string;
  funciones: { titulo: string; texto: string }[];
  capturas: { clave: string; leyenda: string }[];
  sitio: string | null;
  repo: string | null;
}

/** Las dos que no están en el catálogo del Launcher. */
const FIJAS: Readonly<Record<string, Ficha>> = {
  artcraft: {
    titular: "Crea imágenes, video, música y voces con IA, en esta computadora.",
    acerca: "Arma la escena en un lienzo o en 3D, elige la cámara y crea. En Geeper no usa la nube de ArtCraft: lo hacen los modelos de esta PC, gratis, y cada pedido espera su turno en Trabajos.",
    plataformas: "Windows, macOS, Linux",
    funciones: [
      { titulo: "Lienzo y escena 3D", texto: "Coloca personas, objetos y la cámara antes de crear, para controlar el encuadre." },
      { titulo: "Imagen y video", texto: "De texto a imagen, editar con una instrucción, y de imagen o texto a video." },
      { titulo: "Ángulos", texto: "Gira la cámara alrededor de una foto para verla desde otro lado." },
      { titulo: "Música y voz", texto: "Crea una canción o lee un texto con la voz que elijas." },
      { titulo: "Quitar el fondo", texto: "Recorta a la persona o el objeto en unos segundos, sin usar la tarjeta." },
      { titulo: "Tu biblioteca", texto: "Lo que crees aparece también en la Biblioteca de Geeper, con carpetas y etiquetas." },
    ],
    capturas: [],
    sitio: "https://getartcraft.com",
    repo: "storytold/artcraft",
  },
  avnac: {
    titular: "Diseña portadas, pósters y piezas para redes.",
    acerca: "Un editor de diseño como Canva: textos, formas, fotos, capas y varias páginas. Exporta PNG para usarlo como imagen en Geeper.",
    plataformas: "Windows, macOS, Linux",
    funciones: [
      { titulo: "Textos y formas", texto: "Títulos, figuras y líneas que acomodas a mano." },
      { titulo: "Capas", texto: "Pon una cosa sobre otra y ordénalas como quieras." },
      { titulo: "Varias páginas", texto: "Arma un carrusel o varias versiones en el mismo archivo." },
      { titulo: "Exporta PNG", texto: "Lo subes a Geeper como imagen para la portada del video." },
    ],
    capturas: [],
    sitio: "https://github.com/striker561/Avnac-Studio",
    repo: "striker561/Avnac-Studio",
  },
};

/** Las mismas dos fichas, en inglés (con la interfaz en inglés). */
const FIJAS_EN: Readonly<Record<string, Ficha>> = {
  artcraft: {
    ...FIJAS.artcraft!,
    titular: "Create images, video, music and voices with AI, on this computer.",
    acerca: "Set up the scene on a canvas or in 3D, pick the camera and create. In Geeper it does not use ArtCraft’s cloud: the models on this PC do the work, for free, and every request waits its turn in In progress.",
    funciones: [
      { titulo: "Canvas and 3D scene", texto: "Place people, objects and the camera before creating, to control the framing." },
      { titulo: "Image and video", texto: "Text to image, edit with an instruction, and image or text to video." },
      { titulo: "Angles", texto: "Turn the camera around a photo to see it from another side." },
      { titulo: "Music and voice", texto: "Create a song or read a text aloud with the voice you choose." },
      { titulo: "Remove the background", texto: "Cut out the person or object in a few seconds, without using the graphics card." },
      { titulo: "Your library", texto: "What you create also shows up in Geeper’s Library, with folders and tags." },
    ],
  },
  avnac: {
    ...FIJAS.avnac!,
    titular: "Design covers, posters and pieces for social media.",
    acerca: "A design editor like Canva: text, shapes, photos, layers and several pages. It exports PNG so you can use it as an image in Geeper.",
    funciones: [
      { titulo: "Text and shapes", texto: "Titles, figures and lines you place by hand." },
      { titulo: "Layers", texto: "Put one thing over another and order them as you like." },
      { titulo: "Several pages", texto: "Build a carousel or several versions in the same file." },
      { titulo: "Export PNG", texto: "Upload it to Geeper as an image for the video cover." },
    ],
  },
};

/**
 * La ficha de la app `id`. null si no la conoce. En español sale como siempre (el catálogo del Launcher, traducido);
 * en otro idioma, el texto original del catálogo (en inglés) y las dos fichas propias en inglés.
 */
export async function fichaApp(id: string, idioma = "es"): Promise<Ficha | null> {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  const decir = idioma === "es" ? enEspanol : (t: string) => t;
  if (Object.hasOwn(FIJAS, id)) return idioma === "es" ? FIJAS[id]! : (FIJAS_EN[id] ?? FIJAS[id]!);
  const a = (await catalogoLauncher())?.apps.find((x) => x.id === id);
  if (!a) return null;
  return {
    titular: decir(a.ficha.titular),
    acerca: decir(a.ficha.acerca),
    plataformas: decir(a.ficha.plataformas),
    funciones: a.ficha.funciones.map((f) => ({ titulo: decir(f.titulo), texto: decir(f.texto) })),
    capturas: a.ficha.capturas.map((c) => ({ clave: c.clave, leyenda: decir(c.leyenda) })),
    sitio: a.sitio,
    repo: a.repo,
  };
}

const MAX_CAPTURA = 12 * 1024 * 1024;

/** ¿Es una imagen JPEG, PNG o WebP? Devuelve su tipo (función pura). */
export function tipoImagen(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const pidiendo = new Map<string, Promise<Buffer | null>>();

/** Una captura de la app (bytes y tipo), de la copia en disco o bajándola. null si no hay o no se pudo. */
export async function capturaApp(id: string, clave: string): Promise<{ bytes: Buffer; tipo: string } | null> {
  if (!/^[a-z0-9-]+$/.test(id) || !/^[a-z0-9_-]+$/.test(clave)) return null;
  const c = (await catalogoLauncher())?.apps.find((x) => x.id === id)?.ficha.capturas.find((x) => x.clave === clave);
  if (!c || !URL_CAPTURA.test(c.url)) return null;
  const nombre = createHash("sha256").update(c.url).digest("hex");
  const ruta = path.join(dirDatos(), "capturas-apps", nombre);
  const copia = await fs.readFile(ruta).catch(() => null);
  if (copia && tipoImagen(copia)) return { bytes: copia, tipo: tipoImagen(copia)! };
  let p = pidiendo.get(nombre);
  if (!p) {
    p = (async () => {
      try {
        const r = await fetch(c.url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "geeper-media" } });
        if (!r.ok) return null;
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length > MAX_CAPTURA || !tipoImagen(b)) return null;
        await escribirAtomico(ruta, b);
        return b;
      } catch {
        return null;
      } finally {
        pidiendo.delete(nombre);
      }
    })();
    pidiendo.set(nombre, p);
  }
  const b = await p;
  return b ? { bytes: b, tipo: tipoImagen(b)! } : null;
}

export interface NotaVersion { version: string; fecha: string; url: string; texto: string; prueba: boolean }

const VIGENCIA_NOTAS = 6 * 60 * 60_000;

/** Las releases de GitHub que importan, ya limpias (función pura). */
export function leerReleases(crudo: unknown): NotaVersion[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((r): NotaVersion[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (o.draft === true || typeof o.tag_name !== "string" || typeof o.html_url !== "string" || !o.html_url.startsWith("https://github.com/")) return [];
    return [{
      version: o.tag_name.replace(/^v/, ""),
      fecha: typeof o.published_at === "string" ? o.published_at : "",
      url: o.html_url,
      texto: typeof o.body === "string" ? o.body.slice(0, 20_000) : "",
      prueba: o.prerelease === true,
    }];
  }).filter((n) => !n.prueba).slice(0, 10);
}

/** Las notas de las últimas versiones de la app. [] si no tiene repo o no hay red ni copia. */
export async function notasApp(id: string): Promise<NotaVersion[]> {
  const repo = (await fichaApp(id))?.repo;
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return [];
  const ruta = path.join(dirDatos(), "notas-apps", `${repo.replace("/", "__")}.json`);
  const st = await fs.stat(ruta).catch(() => null);
  const copia = async (): Promise<NotaVersion[]> => {
    const v: unknown = JSON.parse(await fs.readFile(ruta, "utf8").catch(() => "[]"));
    return Array.isArray(v) ? (v as NotaVersion[]) : [];
  };
  if (st && Date.now() - st.mtimeMs < VIGENCIA_NOTAS) return copia();
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
      signal: AbortSignal.timeout(15_000), headers: { "user-agent": "geeper-media", accept: "application/vnd.github+json" },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const notas = leerReleases(await r.json());
    await escribirAtomico(ruta, JSON.stringify(notas));
    return notas;
  } catch {
    return copia();
  }
}
