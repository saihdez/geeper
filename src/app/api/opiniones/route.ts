import { z } from "zod";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { cambiarCola, leerCola } from "@/lib/opiniones";
import { armarOpinion, direccionBuzon, Entrada, enviar, mantenimiento, visible, type FuentesMensaje } from "@/lib/opiniones-envio";
import { SISTEMA } from "@/lib/plataforma";
import { correr } from "@/lib/proceso";

export const dynamic = "force-dynamic";

/** Cada cuántos videos terminados se pregunta «¿Quedó como querías?» (la primera vez, con el primero). */
const VIDEOS_ENTRE_PREGUNTAS = 5;

const g = globalThis as unknown as { __tarjetaOpiniones?: { linea: string | null; cuando: number } };

/**
 * Modelo y memoria de la tarjeta, para el contexto. Se pregunta una vez y se guarda (una hora si no
 * contestó). Con un trabajo usando la tarjeta no se pregunta: consultarla seguido en WSL molesta (doctor.ts).
 */
async function tarjeta(): Promise<string | null> {
  if (SISTEMA === "mac") return null;
  const previa = g.__tarjetaOpiniones;
  if (previa && (previa.linea !== null || Date.now() - previa.cuando < 60 * 60 * 1000)) return previa.linea;
  const ocupada = await db.trabajo.findFirst({ where: { usaGpu: true, estado: "corriendo" }, select: { id: true } }).catch(() => null);
  if (ocupada) return null;
  let linea: string | null = null;
  try {
    const r = await correr("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { permitirFallo: true, timeout: 15_000 });
    if (r.codigo === 0 && r.stdout.trim()) linea = r.stdout.trim();
  } catch {
    // Sin nvidia-smi: el mensaje va sin la tarjeta.
  }
  g.__tarjetaOpiniones = { linea, cuando: Date.now() };
  return linea;
}

function fuentes(): FuentesMensaje {
  return {
    tarjeta,
    trabajo: (id) => db.trabajo.findUnique({ where: { id }, select: { tipo: true, motor: true, etapa: true, error: true } }),
  };
}

const hayAlgoTrabajando = async () => (await db.trabajo.count({ where: { estado: { in: ["pendiente", "corriendo"] } } }).catch(() => 0)) > 0;

async function resumen() {
  const cola = await leerCola();
  return {
    // Lo último primero. Los votos y los conteos no son mensajes que la persona escribió.
    mensajes: cola.mensajes.filter((m) => m.opinion.tipo !== "voto" && m.opinion.tipo !== "uso").map(visible).reverse(),
    ajustes: { preguntarAlTerminar: cola.ajustes.preguntarAlTerminar, conteos: cola.ajustes.conteos },
    votos: cola.votos,
    pendientes: cola.mensajes.filter((m) => m.estado === "pendiente").length,
    envioApagado: direccionBuzon() === null,
  };
}

/**
 * GET /api/opiniones → tus mensajes con su estado y los ajustes. De paso manda lo pendiente y pregunta
 * el estado al buzón, sin hacer esperar la respuesta (`?forzar` sí espera: «Actualizar»).
 * `?vista=previa` → lo que acompaña a cualquier mensaje (versión, sistema, tarjeta), sin enviar nada.
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    if (q.get("vista") === "previa") {
      const cola = await leerCola();
      const { contexto } = await armarOpinion({ tipo: "idea", texto: "…", pantalla: q.get("pantalla") ?? undefined }, cola, fuentes());
      return json({ contexto });
    }
    // Un GET lo puede disparar cualquier página (una imagen que apunte aquí). El envío y la consulta al
    // buzón sólo corren si el pedido viene de Geeper mismo.
    const sitio = req.headers.get("sec-fetch-site");
    if (sitio === null || sitio === "same-origin" || sitio === "none") {
      if (q.has("forzar")) await mantenimiento({}, true);
      else void mantenimiento();
    }
    return json(await resumen());
  });
}

/**
 * POST /api/opiniones → guarda el mensaje y lo intenta enviar. Sin conexión queda pendiente: no es un error.
 * `?vista=previa` → devuelve exactamente lo que saldría de la PC, sin guardar ni enviar («Ver lo que se envía»).
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const entrada = Entrada.parse(await req.json());
    const previa = new URL(req.url).searchParams.get("vista") === "previa";
    // Para enviar hace falta que la instalación ya esté guardada: se crea la cola si no existe.
    const cola = previa ? await leerCola() : await cambiarCola((c) => c);
    const opinion = await armarOpinion(entrada, cola, fuentes());
    if (previa) return json({ opinion });
    const m = await enviar(opinion);
    return json({ mensaje: visible(m), enviado: m.estado !== "pendiente", envioApagado: direccionBuzon() === null }, 201);
  });
}

const Cambios = z.strictObject({
  preguntarAlTerminar: z.boolean().optional(),
  conteos: z.boolean().optional(),
  /** Mensajes cuyo aviso «Lo que pediste ya está» ya se mostró. */
  avisado: z.array(z.string().max(64)).max(200).optional(),
  /** Un video recién terminado (su id), para contar cada cuántos se pregunta. */
  videoTerminado: z.string().max(64).optional(),
});

/** PATCH /api/opiniones → ajustes, marcar avisos como vistos y llevar la cuenta de la pregunta al terminar un video. */
export async function PATCH(req: Request) {
  return manejar(async () => {
    const c = Cambios.parse(await req.json());
    const ocupado = c.videoTerminado ? await hayAlgoTrabajando() : false;
    const preguntar = await cambiarCola((cola) => {
      if (c.preguntarAlTerminar !== undefined) cola.ajustes.preguntarAlTerminar = c.preguntarAlTerminar;
      if (c.conteos !== undefined) cola.ajustes.conteos = c.conteos;
      for (const clave of c.avisado ?? []) {
        const m = cola.mensajes.find((x) => x.clave === clave);
        if (m) m.avisado = true;
      }
      if (!c.videoTerminado) return false;
      if (cola.ultimoVideo !== c.videoTerminado) {
        // El primero de todos cuenta como si ya tocara preguntar.
        cola.ajustes.videosDesdePregunta = cola.ultimoVideo === undefined ? VIDEOS_ENTRE_PREGUNTAS : cola.ajustes.videosDesdePregunta + 1;
        cola.ultimoVideo = c.videoTerminado;
      }
      const toca = cola.ajustes.preguntarAlTerminar && !ocupado && cola.ajustes.videosDesdePregunta >= VIDEOS_ENTRE_PREGUNTAS;
      // Se pregunta una sola vez: la cuenta vuelve a cero aunque la persona no conteste.
      if (toca) cola.ajustes.videosDesdePregunta = 0;
      return toca;
    });
    return json({ ...(await resumen()), preguntar });
  });
}
