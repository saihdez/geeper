/**
 * «Música y voz»: crear una canción o una voz desde Geeper, sin un video de por medio. Usa el mismo motor que
 * ArtCraft (artcraft-motor/): el pedido se vuelve un plan de audio, entra a la misma cola y lo que sale se
 * guarda en la misma biblioteca, así que se ve en las dos partes.
 * - Música: ACE-Step 1.5 por Wan2GP (toda la tarjeta), con el ánimo de la biblioteca y, si se escribe, la letra.
 * - Voz: Kokoro (procesador, unos segundos), las voces de estudio de ZONOS3 o las voces guardadas (tarjeta).
 */
import { z } from "zod";
import { ANIMOS } from "@/lib/animos-musica";
import { ID_MUSICA, ID_VOZ, type Plan } from "./artcraft-motor/catalogo";
import { guardarMedio } from "./artcraft-motor/medios";
import { encolarPlan } from "./artcraft-motor/trabajos";
import { MAX_LETRA, MAX_TEXTO_VOZ, SEGUNDOS_MUSICA, type OpcionVoz } from "@/lib/audio-opciones";
import { ESTILOS_MUSICA } from "./musica-ia";
import { idiomaDeZonos, leerVozEstudio, VOCES_ZONOS, vocesDeEstudio } from "@/lib/voces-estudio";
import { KOKORO } from "@/lib/voces-kokoro";

/** Las voces que se pueden elegir: las rápidas primero, luego las de estudio y las guardadas. */
export function opcionesDeVoz(guardadas: { id: string; nombre: string; origen?: "diseñada" | "propia"; estudio?: string }[], o: { voxcpm: boolean }): OpcionVoz[] {
  const kokoro = Object.entries(KOKORO).flatMap(([idioma, voces]) =>
    voces.map((v) => ({ id: `kokoro:${v.voz}`, nombre: v.nombre, detalle: v.detalle, idioma, motor: "kokoro" as const, tarjeta: false })));
  const estudio = Object.keys(VOCES_ZONOS).flatMap((idioma) =>
    vocesDeEstudio(idioma).map((v) => ({ id: `wan2gp:zonos3:${v.voz}`, nombre: v.nombre, detalle: v.voz.includes("~") ? v.detalle : `${v.detalle} · de estudio`, idioma, motor: "wan2gp" as const, tarjeta: true })));
  const propias = guardadas.filter((v) => v.estudio || o.voxcpm).map((v) => ({
    id: `voxcpm:${v.id}`, nombre: v.nombre, motor: "voxcpm" as const, tarjeta: true,
    ...(v.estudio
      ? { detalle: "Voz que ajustaste", idioma: idiomaDeZonos(leerVozEstudio(v.estudio).voz) ?? "es", estudio: v.estudio }
      : { detalle: v.origen === "propia" ? "Tu voz" : "Voz que diseñaste", idioma: "es" }),
  }));
  return [...kokoro, ...estudio, ...propias];
}

export const PedidoAudio = z.discriminatedUnion("modo", [
  z.object({
    modo: z.literal("musica"),
    /** Cómo suena o de qué trata, en palabras de la persona (opcional si se elige el ánimo). */
    descripcion: z.string().trim().max(300).default(""),
    animo: z.string().refine((a) => a in ESTILOS_MUSICA, "Ese ánimo no existe."),
    /** Vacía: instrumental. */
    letra: z.string().trim().max(MAX_LETRA).default(""),
    segundos: z.number().int().min(SEGUNDOS_MUSICA.min).max(SEGUNDOS_MUSICA.max).default(SEGUNDOS_MUSICA.porDefecto),
    clave: z.string().uuid(),
  }),
  z.object({
    modo: z.literal("voz"),
    texto: z.string().trim().min(1, "Escribe lo que va a decir la voz.").max(MAX_TEXTO_VOZ, `La voz lee hasta ${MAX_TEXTO_VOZ} letras de una vez.`),
    voz: z.string().max(140),
    velocidad: z.number().min(0.5).max(2).default(1),
    clave: z.string().uuid(),
  }),
]);
export type PedidoAudio = z.infer<typeof PedidoAudio>;

/** Un nombre corto para la biblioteca: las primeras palabras, sin cortar una a la mitad. */
export function nombreCorto(texto: string, max = 60): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length <= max) return limpio;
  const corte = limpio.slice(0, max);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max / 2)).trimEnd()}…`;
}

/** Una voz que no está en la lista tal cual: una de estudio recién ajustada, o una tuya dicha por otro modelo. */
function vozAjustada(id: string, voces: OpcionVoz[]): OpcionVoz | undefined {
  if (!id.startsWith("wan2gp:")) return undefined;
  const { motor, voz } = leerVozEstudio(id.slice("wan2gp:".length));
  const base = voces.find((x) => x.id === (motor === "zonos3" ? `wan2gp:zonos3:${voz}` : `voxcpm:${voz}`));
  return base && { ...base, id, motor: "wan2gp", estudio: undefined };
}

/** Del pedido de la página al plan del motor. Lanza con un mensaje para la persona si algo no cuadra. */
export function planDeAudio(p: PedidoAudio, voces: OpcionVoz[]): Extract<Plan, { clase: "audio" }> {
  if (p.modo === "voz") {
    const v = voces.find((x) => x.id === p.voz) ?? vozAjustada(p.voz, voces);
    if (!v) throw new Error("Esa voz ya no está: elige otra.");
    const voz = v.estudio ?? v.id.slice(v.motor.length + 1);
    return { clase: "audio", modelo: ID_VOZ, prompt: p.texto, modo: "voz", voz, motorVoz: v.estudio ? "wan2gp" : v.motor, idioma: v.idioma, velocidad: p.velocidad, nombre: `Voz de ${v.nombre}: ${nombreCorto(p.texto, 50)}` };
  }
  const conLetra = p.letra.length > 0;
  const estilo = ESTILOS_MUSICA[p.animo]!;
  const animo = ANIMOS[p.animo] ?? p.animo;
  return {
    clase: "audio",
    modelo: ID_MUSICA,
    prompt: p.descripcion || animo,
    modo: "musica",
    letra: conLetra ? p.letra : "[Instrumental]",
    estilo: conLetra ? estilo : `instrumental, no vocals, ${estilo}`,
    segundos: p.segundos,
    ...(p.descripcion ? { descripcion: p.descripcion } : {}),
    nombre: p.descripcion ? `${animo}: ${nombreCorto(p.descripcion, 60)}` : `Música ${animo.toLowerCase()}`,
  };
}

/** Guarda la grabación como archivo de paso y encola su mejora. De un video sale sólo el sonido. */
export async function pedirMejora(bytes: Buffer, nombre: string, mejora: "voz" | "volumen"): Promise<string> {
  const titulo = nombreCorto(nombre.replace(/\.[a-z0-9]{2,4}$/i, "") || "Grabación");
  const m = await guardarMedio({ bytes }, { origen: "subido", nombre: titulo, interno: true }).catch(() => null);
  if (!m || (m.clase !== "audio" && m.clase !== "video") || !m.milisegundos) throw new Error("Ese archivo no se puede abrir como audio. Prueba con MP3, WAV, MP4, MOV o WebM.");
  return encolarPlan({ clase: "audio", modelo: ID_VOZ, prompt: titulo, modo: "mejorar", grabacion: m.token, mejora, nombre: `${titulo} (mejorado)` }, crypto.randomUUID());
}
