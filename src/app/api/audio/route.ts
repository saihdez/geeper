import { existsSync } from "node:fs";
import path from "node:path";
import { ANIMOS } from "@/lib/animos-musica";
import { disponibles } from "@/servicios/artcraft-motor/catalogo";
import { listarMedios } from "@/servicios/artcraft-motor/medios";
import { cancelarTrabajo, encolarPlan, listarTrabajos } from "@/servicios/artcraft-motor/trabajos";
import { negocioDeMedios } from "@/servicios/biblioteca";
import { opcionesDeVoz, PedidoAudio, planDeAudio } from "@/servicios/audio-estudio";
import { enIdioma, json, manejar } from "@/lib/http";
import { enIdiomaDatos } from "@/lib/frases-datos";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { ESTILOS_MUSICA } from "@/servicios/musica-ia";
import { PYTHON_VOZ } from "@/lib/rutas";
import { dirVoces, listarGuardadas, relativaADatos, vozInstalada } from "@/lib/voces";
import { clonadoresPara, rutaMuestraEstudio } from "@/lib/voces-estudio";
import type { OpcionVoz } from "@/lib/audio-opciones";

export const dynamic = "force-dynamic";

/** Lo que se ve de un trabajo de audio en curso (o que falló hace poco). */
const RECIENTE_MS = 24 * 3_600_000;
const MAX_AUDIOS = 100;

/** La muestra de una voz, si ya está hecha. Las de Kokoro se piden a /api/voces/muestra, que la crea al momento. */
function muestraDe(o: OpcionVoz): string | null {
  if (o.motor === "kokoro") return null;
  const voz = o.id.slice(o.motor.length + 1);
  const ruta = o.motor === "voxcpm" ? path.join(dirVoces(), voz, "referencia.wav") : rutaMuestraEstudio(voz, o.idioma);
  return existsSync(ruta) ? relativaADatos(ruta) : null;
}

async function voces() {
  const opciones = opcionesDeVoz(await listarGuardadas(), { voxcpm: vozInstalada() });
  return Promise.all(opciones.map(async (o) => ({ ...o, nombre: o.motor === "wan2gp" ? await enIdiomaDatos(o.nombre) : o.nombre, detalle: await enIdiomaDatos(o.detalle), muestra: muestraDe(o) })));
}

/** Qué se puede crear, las voces, lo que se está haciendo y los audios hechos (también los de ArtCraft). */
export async function GET() {
  return manejar(async () => {
    const [lista, medios, trabajos] = await Promise.all([voces(), listarMedios(), listarTrabajos()]);
    const ahora = Date.now();
    const suyos = await negocioDeMedios(medios);
    return json({
      musica: { lista: !revisarWan2gp().falta, modeloBajado: disponibles().musica === true },
      vozRapida: existsSync(PYTHON_VOZ),
      voces: lista,
      clonadores: await Promise.all(clonadoresPara("es").map(async (c) => ({ motor: c.motor, detalle: await enIdiomaDatos(c.detalle) }))),
      animos: await Promise.all(Object.keys(ESTILOS_MUSICA).map(async (id) => ({ id, nombre: await enIdioma(ANIMOS[id] ?? id) }))),
      trabajos: trabajos
        .filter((t) => t.plan?.clase === "audio" && t.estado !== "hecho" && t.estado !== "cancelado" && ahora - new Date(t.creado).getTime() < RECIENTE_MS)
        .map((t) => {
          const plan = t.plan as Extract<NonNullable<typeof t.plan>, { clase: "audio" }>;
          return { id: t.id, estado: t.estado, etapa: t.etapa, progreso: t.progreso, error: t.error, modo: plan.modo, nombre: plan.nombre ?? plan.prompt, creado: t.creado };
        }),
      audios: medios
        .filter((m) => m.clase === "audio" && !m.interno && !m.quitado)
        .sort((a, b) => b.creado.localeCompare(a.creado))
        .slice(0, MAX_AUDIOS)
        .map((m) => ({ token: m.token, negocioId: suyos.get(m.token) ?? null, nombre: m.nombre ?? m.prompt ?? "Audio", prompt: m.prompt ?? "", motor: m.motor ?? "", creado: m.creado, milisegundos: m.milisegundos ?? null, origen: m.origen })),
    });
  });
}

/** Encola una canción o una voz. Con la misma `clave` devuelve el mismo trabajo (no se crea dos veces). */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoAudio.parse(await req.json());
    if (pedido.modo === "musica" && revisarWan2gp().falta) {
      throw new Error("Para crear música falta instalar Wan2GP: Sistema → «Wan2GP (animar escenas)» → «Instalar con un clic».");
    }
    const lista = await voces();
    if (pedido.modo === "voz" && pedido.voz.startsWith("kokoro:") && !existsSync(PYTHON_VOZ)) {
      throw new Error("Las voces rápidas todavía no están instaladas: abre «Sistema» y prepara la voz.");
    }
    const trabajo = await encolarPlan(planDeAudio(pedido, lista), pedido.clave);
    return json({ trabajo }, 202);
  });
}

/** Cancela un audio que todavía no terminó (sólo trabajos del motor de audio e imagen). */
export async function DELETE(req: Request) {
  return manejar(async () => {
    const id = new URL(req.url).searchParams.get("trabajo");
    if (!id) throw new Error("Falta cuál cancelar.");
    await cancelarTrabajo(id);
    return json({ ok: true });
  });
}
