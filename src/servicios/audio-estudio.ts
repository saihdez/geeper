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
import { MAX_LETRA, MAX_TEXTO_VOZ, SEGUNDOS_MUSICA, type OpcionVoz } from "@/lib/audio-opciones";
import { ESTILOS_MUSICA } from "./musica-ia";
import { VOCES_ZONOS } from "@/lib/voces-estudio";
import { KOKORO } from "@/lib/voces-kokoro";

/** Las voces que se pueden elegir: las rápidas primero, luego las de estudio y las guardadas. */
export function opcionesDeVoz(guardadas: { id: string; nombre: string; origen?: "diseñada" | "propia" }[], o: { voxcpm: boolean }): OpcionVoz[] {
  const kokoro = Object.entries(KOKORO).flatMap(([idioma, voces]) =>
    voces.map((v) => ({ id: `kokoro:${v.voz}`, nombre: v.nombre, detalle: v.detalle, idioma, motor: "kokoro" as const, tarjeta: false })));
  const estudio = Object.entries(VOCES_ZONOS).flatMap(([idioma, voces]) =>
    voces.map((v) => ({ id: `wan2gp:zonos3:${v.voz}`, nombre: v.nombre, detalle: `${v.detalle} · de estudio`, idioma, motor: "wan2gp" as const, tarjeta: true })));
  const propias = o.voxcpm
    ? guardadas.map((v) => ({ id: `voxcpm:${v.id}`, nombre: v.nombre, detalle: v.origen === "propia" ? "Tu voz" : "Voz que diseñaste", idioma: "es", motor: "voxcpm" as const, tarjeta: true }))
    : [];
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

/** Del pedido de la página al plan del motor. Lanza con un mensaje para la persona si algo no cuadra. */
export function planDeAudio(p: PedidoAudio, voces: OpcionVoz[]): Extract<Plan, { clase: "audio" }> {
  if (p.modo === "voz") {
    const v = voces.find((x) => x.id === p.voz);
    if (!v) throw new Error("Esa voz ya no está: elige otra.");
    const voz = v.id.slice(v.motor.length + 1);
    return { clase: "audio", modelo: ID_VOZ, prompt: p.texto, modo: "voz", voz, motorVoz: v.motor, idioma: v.idioma, velocidad: p.velocidad, nombre: `Voz de ${v.nombre}: ${nombreCorto(p.texto, 50)}` };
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
