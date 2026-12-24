import path from "node:path";
import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { enIdiomaDatos } from "@/lib/frases-datos";
import { existsSync } from "node:fs";
import { KOKORO, LICENCIA_VOXCPM, dirVoces, guardarVoz, listarGuardadas, relativaADatos, vozInstalada } from "@/lib/voces";
import { CATEGORIAS_VOZ, clonadoresPara, guardarVozEstudio, MOTORES_ESTUDIO, rutaMuestraEstudio, vocesDeEstudio } from "@/lib/voces-estudio";
import { faltaEnInstalacion, instalacionWan2gp } from "@/lib/wan2gp";

export const dynamic = "force-dynamic";

/** Voces para elegir: las fijas de Kokoro, las de estudio (Wan2GP) y las de la biblioteca, con su muestra. */
export async function GET(req: Request) {
  return manejar(async () => {
    const guardadas = (await listarGuardadas()).map((v) => ({
      id: v.id, nombre: v.nombre, descripcion: v.descripcion, licencia: v.licencia,
      muestra: relativaADatos(path.join(dirVoces(), v.id, "referencia.wav")),
    }));
    const idioma = new URL(req.url).searchParams.get("idioma") ?? "es";
    const estudio = {
      listo: !faltaEnInstalacion(instalacionWan2gp()),
      voces: await Promise.all(vocesDeEstudio(idioma).map(async (x) => {
        const voz = `zonos3:${x.voz}`;
        const m = rutaMuestraEstudio(voz, idioma);
        return { voz, nombre: await enIdiomaDatos(x.nombre), detalle: await enIdiomaDatos(x.detalle), muestra: existsSync(m) ? relativaADatos(m) : null };
      })),
      clonadores: await Promise.all(clonadoresPara(idioma).map(async (c) => ({ motor: c.motor, nombre: MOTORES_ESTUDIO[c.motor].nombre, detalle: await enIdiomaDatos(c.detalle), grupo: await enIdiomaDatos(CATEGORIAS_VOZ[c.categoria]) }))),
    };
    return json({ instalada: vozInstalada(), licencia: LICENCIA_VOXCPM, kokoro: await Promise.all((KOKORO[idioma] ?? []).map(async (k) => ({ ...k, detalle: await enIdiomaDatos(k.detalle) }))), guardadas, estudio });
  });
}

/** Guarda en la biblioteca una toma de una propuesta, o una voz de estudio con sus ajustes. */
export async function POST(req: Request) {
  return manejar(async () => {
    const nombre = z.string().trim().min(1).max(60);
    const d = z.union([
      z.object({ estudio: z.string().max(120), nombre }),
      z.object({ propuesta: z.string().regex(/^[a-z0-9]+$/), toma: z.number().int().min(1).max(9), nombre }),
    ]).parse(await req.json());
    return json({ voz: await ("estudio" in d ? guardarVozEstudio(d.estudio, d.nombre) : guardarVoz(d.propuesta, d.toma, d.nombre)) }, 201);
  });
}
