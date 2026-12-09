import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { vozInstalada } from "@/lib/voces";
import { MAX_SUBIDA_BYTES, TEXTO_CONSENTIMIENTO_VOZ, extensionValida, nuevaCarpetaPropia } from "@/lib/voz-propia";

export const dynamic = "force-dynamic";

/**
 * Aprender la voz de una grabación (la del micrófono o un audio o video subido). Multipart: `audio`,
 * `nombre`, `idioma` y `consiento` («si»). Encola `voz.clonar`.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    if (!vozInstalada()) throw new Error("Las voces nuevas no están instaladas en esta computadora (falta VoxCPM2).");
    const form = await req.formData();
    if (z.literal("si").safeParse(form.get("consiento")).success !== true) {
      throw new Error("Para copiar una voz, confirma que es la tuya o que tienes el permiso de quien habla.");
    }
    const nombre = z.string().trim().min(1, "Ponle un nombre a la voz").max(60).parse(form.get("nombre"));
    const idioma = z.enum(["es", "en", "pt", "fr", "it"]).catch("es").parse(form.get("idioma"));
    const audio = form.get("audio");
    if (!(audio instanceof File) || audio.size === 0) throw new Error("Falta la grabación: graba tu voz o sube un audio o video.");
    if (!extensionValida(audio.name)) throw new Error("Sube un audio o video común (MP3, WAV, M4A, MP4, MOV, WebM…).");
    if (audio.size > MAX_SUBIDA_BYTES) throw new Error("El archivo pesa más de 500 MB: sube un trozo donde se oiga tu voz.");
    const { id, dir } = await nuevaCarpetaPropia();
    try {
      await fs.writeFile(path.join(dir, `entrada${path.extname(audio.name).toLowerCase()}`), Buffer.from(await audio.arrayBuffer()));
      const t = await encolar(null, "voz.clonar", { carpeta: id, nombre, idioma, consentimiento: { texto: TEXTO_CONSENTIMIENTO_VOZ, fecha: new Date().toISOString() } });
      return json({ trabajo: t.id }, 201);
    } catch (e) {
      await fs.rm(dir, { recursive: true, force: true });
      throw e;
    }
  });
}

/** Avance: estado del trabajo y, al terminar, la voz guardada. */
export async function GET(req: Request) {
  return manejar(async () => {
    const trabajo = new URL(req.url).searchParams.get("trabajo") ?? "";
    const t = await db.trabajo.findUnique({ where: { id: trabajo } });
    if (!t || t.tipo !== "voz.clonar") throw new Error("No existe ese trabajo");
    const voz = t.estado === "hecho" ? ((t.resultado as { voz?: { id: string; nombre: string } } | null)?.voz ?? null) : null;
    return json({ estado: t.estado, etapa: t.etapa, error: t.error, voz });
  });
}
