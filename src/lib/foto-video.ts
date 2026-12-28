/** «Tu foto en video»: lo que se puede pedir y cuánto tarda. Sin dependencias de servidor: lo usa también la pantalla. */
import { z } from "zod";
import { ANIMOS } from "./animos-musica";
import { Formato } from "./esquema";
import { minutosOneShot } from "./one-shot";

/** Dónde se muestra el producto, en inglés para el modelo. */
export const LUGARES_FOTO = {
  estudio: "a clean photo studio with a soft seamless backdrop and gentle side light",
  mesa: "a wooden table by a window with soft morning light and a few simple props that match it",
  naturaleza: "outdoors on natural stone among green plants, with warm sunlight",
  ciudad: "a modern city terrace at golden hour, with soft lights in the background",
  oscuro: "a dark elegant set with a single dramatic light and subtle reflections",
} as const;
export type LugarFoto = keyof typeof LUGARES_FOTO;
export const IDS_LUGAR = Object.keys(LUGARES_FOTO) as [LugarFoto, ...LugarFoto[]];

export const MAX_TEXTO_FOTO = 300;
/** Cuántas tomas tiene «Tu producto en video». */
export const TOMAS_PRODUCTO = 3;
export const MAX_FOTOS_PRODUCTO = 3;

const token = z.string().regex(/^m_[a-f0-9]{32}$/, "Esa foto ya no está.");
/** En una línea: Wan2GP toma cada renglón como otro video. */
const texto = z.string().trim().max(MAX_TEXTO_FOTO).transform((s) => s.replace(/\s+/g, " ")).default("");
const comunes = { formato: Formato.default("9:16"), animo: z.enum(Object.keys(ANIMOS) as [keyof typeof ANIMOS, ...(keyof typeof ANIMOS)[]]).optional() };

export const PedidoFotoVideo = z.discriminatedUnion("modo", [
  z.object({
    modo: z.literal("producto"),
    /** El mismo producto, visto de uno a tres lados. */
    fotos: z.array(token).min(1, "Elige una foto del producto.").max(MAX_FOTOS_PRODUCTO),
    lugar: z.enum(IDS_LUGAR).default("estudio"),
    /** Qué es, con las palabras de la persona. */
    texto,
    ...comunes,
  }),
  z.object({ modo: z.literal("transicion"), fotos: z.tuple([token, token], "Elige la foto del principio y la del final."), texto, ...comunes }),
]);
export type PedidoFotoVideo = z.infer<typeof PedidoFotoVideo>;
export type ModoFotoVideo = PedidoFotoVideo["modo"];

/** Los pasos de cada modo con sus minutos de tarjeta (calculados, sin medir), para mostrarlos antes de empezar. */
export function pasosFotoVideo(modo: ModoFotoVideo, musica: boolean): { paso: "fotos" | "animar" | "unir" | "musica"; minutos: number }[] {
  const toma = minutosOneShot(5);
  return [
    ...(modo === "producto" ? [{ paso: "fotos" as const, minutos: 4 }] : []),
    { paso: "animar", minutos: modo === "producto" ? toma * TOMAS_PRODUCTO : toma },
    { paso: "unir", minutos: 1 },
    ...(musica ? [{ paso: "musica" as const, minutos: 3 }] : []),
  ];
}
