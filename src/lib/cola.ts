/**
 * Cola de trabajos en SQLite, con lease.
 *
 * Estados: pendiente → corriendo → hecho | fallido | interrumpido | cancelado.
 * - Un ejecutor por motor reclama con un UPDATE condicionado (sólo si sigue «pendiente»).
 * - El latido renueva el lease; si la persona cancela, el latido lo nota y aborta el trabajo.
 * - Al terminar, en la misma transacción se marca «hecho» y se encola el siguiente de la cadena.
 * - Un trabajo «hecho» no se relanza (así la cadena nunca se bifurca); se relanzan los fallidos,
 *   interrumpidos o cancelados, y conservan su payload (p. ej. el task_id de MPT ya pedido).
 */
import os from "node:os";
import { db } from "./db";
import { detectarReinicio, type Reinicio } from "./reinicio";
import { anotarNegocio } from "./pertenencia";

export const LEASE_MS = 90_000;
export const LATIDO_MS = 15_000;

export const TIPOS = {
  "mpt.generar": { motor: "mpt", usaGpu: true, nombre: "Generar con MPT" },
  "proyecto.importar": { motor: "voz", usaGpu: false, nombre: "Importar y alinear" },
  "clip.momentos": { motor: "voz", usaGpu: false, nombre: "Buscar momentos de una fuente" },
  "clip.importar": { motor: "voz", usaGpu: false, nombre: "Importar clip de material largo" },
  "fotos.libres": { motor: "voz", usaGpu: false, nombre: "Fotos reales en las escenas" },
  "grabacion.editar": { motor: "voz", usaGpu: false, nombre: "Editar una grabación" },
  "visual.reencuadrar": { motor: "voz", usaGpu: false, nombre: "Reencuadrar siguiendo la cara" },
  "demo.crear": { motor: "voz", usaGpu: false, nombre: "Demo de una página web" },
  // Anuncios → «Mira qué le funciona a otros»: bajar y escuchar los videos (CPU) y, en la fila de la
  // tarjeta, que el modelo local arme las plantillas (anuncios/espia-trabajo.ts).
  "anuncios.espiar": { motor: "voz", usaGpu: false, nombre: "Ganchos de otras cuentas" },
  "anuncios.plantillas": { motor: "tarjeta", usaGpu: true, nombre: "Plantillas de ganchos" },
  "anuncios.huecos": { motor: "tarjeta", usaGpu: true, nombre: "Lo que nadie está contando" },
  // Con Kokoro va en CPU. Con una voz diseñada (VoxCPM2) espera la tarjeta: el ejecutor lo pasa a la fila
  // «tarjeta» (CambiarDeFila) para no frenar lo de CPU de esta fila (GPU-06).
  "voz.regenerar": { motor: "voz", usaGpu: false, nombre: "Regenerar voz" },
  // Fila «tarjeta» (GPU-06): esperan su turno en el gpu-lock (Gemma, VoxCPM2 ~6 GB). En la fila «voz»
  // frenaban importar, clips, reencuadres y demos mientras esperaban; aquí sólo se esperan entre ellos.
  "proyecto.traducir": { motor: "tarjeta", usaGpu: true, nombre: "Versión en otro idioma" },
  "voz.disenar": { motor: "tarjeta", usaGpu: true, nombre: "Diseñar una voz" },
  // Las muestras de las voces de estudio (ZONOS3 en Wan2GP, voces-estudio.ts): toda la tarjeta.
  "voz.muestras": { motor: "mpt", usaGpu: true, nombre: "Muestras de voces de estudio" },
  // Bajar los pesos de los modelos de IA (bajar-modelos.ts): horas de red y disco, sin la tarjeta; fila propia.
  "modelos.bajar": { motor: "descargas", usaGpu: false, nombre: "Bajar los modelos de IA" },
  // Whisper puede usar la tarjeta: espera su turno con las demás voces.
  "voz.clonar": { motor: "tarjeta", usaGpu: true, nombre: "Aprender tu voz" },
  // Casi 16 GB de VRAM con gpu-solo: en la fila de MPT y Wan, que también usan toda la GPU.
  "efecto.generar": { motor: "mpt", usaGpu: true, nombre: "Crear efecto de sonido" },
  // Los sonidos listos que faltan, todos con una sola carga del modelo (GPU-05; worker/preparar-efectos.ts).
  "efectos.preparar": { motor: "mpt", usaGpu: true, nombre: "Preparar los sonidos listos" },
  // Música a la medida con ACE-Step en Wan2GP (musica-ia.ts): toda la GPU, en la fila de MPT y Wan.
  "musica.generar": { motor: "mpt", usaGpu: true, nombre: "Crear música para el video" },
  // Mismo motor que MPT: los dos usan toda la GPU y así nunca corren a la vez.
  "plano.generar": { motor: "mpt", usaGpu: true, nombre: "Animar escena" },
  // Avatares (Wan2GP): también toda la GPU, en la misma fila.
  "avatar.proponer": { motor: "mpt", usaGpu: true, nombre: "Crear avatar" },
  "avatar.retocar": { motor: "mpt", usaGpu: true, nombre: "Retocar avatar" },
  // Mejorar el retrato (post-proceso de Wan2GP): ampliar en CPU, no espera a la tarjeta.
  // Su modelo 3D con esqueleto y movimientos (avatar3d.ts).
  "avatar.3d": { motor: "mpt", usaGpu: true, nombre: "Avatar en 3D" },
  "avatar.mejorar": { motor: "voz", usaGpu: false, nombre: "Mejorar avatar" },
  "presentador.generar": { motor: "mpt", usaGpu: true, nombre: "Presentador (avatar que habla)" },
  "avatar.actuar": { motor: "mpt", usaGpu: true, nombre: "Tu avatar en una escena" },
  "avatar.streamer": { motor: "mpt", usaGpu: true, nombre: "Tu avatar como streamer" },
  // Después de importar un video nuevo con avatar: lo pone en las escenas propuestas (actuar.ts).
  "avatar.escenas": { motor: "mpt", usaGpu: true, nombre: "Tu avatar en el video nuevo" },
  // Video nuevo «Equilibrado» o «Lo más real posible»: anima cada escena con Wan (animar-escenas.ts).
  "escenas.animar": { motor: "mpt", usaGpu: true, nombre: "Animando las escenas" },
  // «Ver los dibujos antes» o con elementos: las imágenes de cada escena, y la pausa para aprobarlas (dibujos.ts).
  "escenas.dibujar": { motor: "mpt", usaGpu: true, nombre: "Dibujando las escenas" },
  // «Nuevo → Una escena de acción» (accion.ts): un cuadro por toma y su video, con Wan2GP.
  "accion.crear": { motor: "mpt", usaGpu: true, nombre: "Escena de acción" },
  // «Video de modelo» (video-modelo.ts): avatar, fotos en poses y tomas animadas; siguen la música y el render.
  "modelo.crear": { motor: "mpt", usaGpu: true, nombre: "Video de modelo" },
  // «One-shot» (one-shot.ts): una imagen y su clip continuo; con música, siguen la canción y el render.
  "oneshot.crear": { motor: "mpt", usaGpu: true, nombre: "One-shot" },
  // «Tu foto en video» (foto-video.ts): tu producto en tres tomas, o lo que pasa entre dos fotos.
  "foto.video": { motor: "mpt", usaGpu: true, nombre: "Tu foto en video" },
  "escena.rehacer": { motor: "mpt", usaGpu: true, nombre: "Rehacer la toma" },
  // Imagen de una escena con IA (imagen-escena.ts): Z-Image o Qwen Edit en Wan2GP, toda la GPU.
  "escena.imagen": { motor: "mpt", usaGpu: true, nombre: "Imagen de una escena con IA" },
  // Lo que pide ArtCraft (artcraft-motor/): imagen o video con los mismos modelos de Wan2GP, toda la GPU.
  "artcraft.generar": { motor: "mpt", usaGpu: true, nombre: "Crear con ArtCraft" },
  // Quitar el fondo desde ArtCraft (quitar-fondo.ts): BiRefNet en CPU, unos segundos, no espera a la tarjeta.
  "artcraft.fondo": { motor: "voz", usaGpu: false, nombre: "Quitar el fondo (ArtCraft)" },
  // De foto a 3D (foto3d.ts): ComfyUI con toda la tarjeta, en la misma fila que los workflows.
  "foto3d.crear": { motor: "mpt", usaGpu: true, nombre: "De foto a 3D" },
  // La versión liviana de un modelo 3D (liviano3d.ts): Blender con el procesador.
  "modelo3d.liviano": { motor: "voz", usaGpu: false, nombre: "Versión liviana de un modelo 3D" },
  // Varias fotos a la vez (fotos-lote.ts): fondo, color y medidas, con el procesador.
  "fotos.lote": { motor: "voz", usaGpu: false, nombre: "Arreglar varias fotos" },
  // Una voz de Kokoro pedida desde ArtCraft o desde «Música y voz»: CPU, unos segundos.
  "artcraft.voz": { motor: "voz", usaGpu: false, nombre: "Crear una voz" },
  // ComfyUI (sección Workflows): toda la GPU, en la misma fila.
  "workflow.correr": { motor: "mpt", usaGpu: true, nombre: "Workflow de ComfyUI" },
  // Escenas 3D (Blender, Cycles en la GPU): en la misma fila que lo que usa toda la tarjeta.
  "escena3d.crear": { motor: "mpt", usaGpu: true, nombre: "Escena 3D" },
  // Cámara 3D sobre la foto de una escena (Blender, Cycles en la GPU).
  "camara3d.generar": { motor: "mpt", usaGpu: true, nombre: "Cámara 3D" },
  // «Poner mis cambios»: dibuja el .blend de una escena cambiado a mano en Blender (blender-editar.ts).
  "blender.rehacer": { motor: "mpt", usaGpu: true, nombre: "Tus cambios de Blender" },
  // Invitaciones: la foto del sobre (Z-Image por Wan2GP) y el QR con dibujo (ComfyUI). Toda la tarjeta.
  "invitacion.foto": { motor: "mpt", usaGpu: true, nombre: "Foto de la invitación" },
  "invitacion.fondo": { motor: "mpt", usaGpu: true, nombre: "Fondo de la invitación" },
  "invitacion.efecto": { motor: "mpt", usaGpu: true, nombre: "Efecto del sobre" },
  "invitacion.qr": { motor: "mpt", usaGpu: true, nombre: "QR con dibujo" },
  // Programas (CLI-Anything, programas.ts): instalar va por pip; una orden ya confirmada por la persona
  // corre en la fila de CPU, o en la de toda la tarjeta si el programa la usa (Blender, ComfyUI, Ollama…).
  "programa.instalar": { motor: "voz", usaGpu: false, nombre: "Instalar un programa" },
  "programa.correr": { motor: "voz", usaGpu: false, nombre: "Orden a un programa" },
  "programa.tarjeta": { motor: "mpt", usaGpu: true, nombre: "Orden a un programa (tarjeta)" },
  // Juegos (OpenGame, juegos.ts): el agente alterna llama.cpp y Z-Image con toda la tarjeta durante horas,
  // en la fila de MPT y Wan. Preparar Juegos baja e instala (CPU y red).
  "juego.crear": { motor: "mpt", usaGpu: true, nombre: "Crear un juego" },
  "juego.cambiar": { motor: "mpt", usaGpu: true, nombre: "Cambiar un juego" },
  "juego.arreglar": { motor: "mpt", usaGpu: true, nombre: "Arreglar un juego" },
  "juego.instalar": { motor: "voz", usaGpu: false, nombre: "Preparar Juegos" },
  // Tus juegos de consola (consola.ts): copiar el disco y sacar texturas y sonidos. Sólo CPU.
  "consola.abrir": { motor: "voz", usaGpu: false, nombre: "Abrir un juego de consola" },
  // «Desde una carpeta» (brag-trabajo.ts): Claude Code de la persona, en CPU y en su propia fila para no frenar
  // lo demás. `soloAMano`: gasta su suscripción, así que nunca se repite solo ni se pausa o relanza.
  "brag.crear": { motor: "brag", usaGpu: false, soloAMano: true, nombre: "Video desde una carpeta" },
  "render.entregar": { motor: "render", usaGpu: true, nombre: "Render y QC" },
  "publicar.subir": { motor: "red", usaGpu: false, nombre: "Publicar en red" },
} as const;
export type TipoTrabajo = keyof typeof TIPOS;
export const MOTORES = ["mpt", "voz", "render", "red", "tarjeta", "brag", "descargas"] as const;
export type Motor = (typeof MOTORES)[number];

const PIDELO_DE_NUEVO = "Para volver a hacerlo, pídelo otra vez en «Nuevo video → Desde una carpeta».";
export const soloAMano = (tipo: string) => "soloAMano" in (TIPOS[tipo as TipoTrabajo] ?? {});

export type Payload = Record<string, unknown> & { cadena?: TipoTrabajo[] };

/**
 * Veces que un trabajo de CPU puede empezar antes de que, si el worker vuelve a caerse con él a medias,
 * quede «interrumpido» en vez de volver a la cola (WRK-09). Sin tope, uno que tumbe el worker se repetía
 * sin fin (y en desarrollo dev-up apagaba la web a la sexta caída).
 */
export const MAX_INTENTOS = 2;
export const CORTADO_DOS_VECES = "Se cortó dos veces. Revísalo antes de relanzar.";

export async function encolar(proyectoId: string | null, tipo: TipoTrabajo, payload: Payload, prioridad = 0) {
  const t = TIPOS[tipo];
  const trabajo = await db.trabajo.create({
    data: { proyectoId, tipo, motor: t.motor, usaGpu: t.usaGpu, payload: payload as object, prioridad, maxIntentos: MAX_INTENTOS },
  });
  // Lo de un video es del negocio del video; lo suelto, del que está en uso al pedirlo.
  if (!proyectoId) anotarNegocio(`trabajo:${trabajo.id}`);
  return trabajo;
}

/** `acepta`: sólo toma los que pasen esa prueba (lo que se manda a otra PC, worker/pcs-reparto.ts). */
export async function reclamar(motor: Motor, workerId: string, acepta?: (t: { tipo: string; payload: unknown }) => boolean) {
  const candidatos = await db.trabajo.findMany({
    where: { motor, estado: "pendiente", OR: [{ noAntesDe: null }, { noAntesDe: { lte: new Date() } }] },
    orderBy: [{ prioridad: "desc" }, { creado: "asc" }],
    take: acepta ? 20 : 5,
  });
  for (const c of candidatos) {
    if (acepta && !acepta(c)) continue;
    const r = await db.trabajo.updateMany({
      where: { id: c.id, estado: "pendiente" },
      data: {
        estado: "corriendo",
        noAntesDe: null,
        workerId,
        leaseUntil: new Date(Date.now() + LEASE_MS),
        intentos: { increment: 1 },
        iniciado: new Date(),
        terminado: null,
        error: null,
        etapa: "Empezando",
        progreso: 0,
      },
    });
    if (r.count === 1) return db.trabajo.findUniqueOrThrow({ where: { id: c.id } });
  }
  return null;
}

/** Renueva el lease. Devuelve false si el trabajo ya no es nuestro (cancelado o recuperado). */
export async function latido(id: string, workerId: string): Promise<boolean> {
  const r = await db.trabajo.updateMany({
    where: { id, workerId, estado: "corriendo" },
    data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
  });
  return r.count === 1;
}

export async function marcarEtapa(id: string, etapa: string, progreso: number) {
  await db.trabajo.updateMany({ where: { id, estado: "corriendo" }, data: { etapa, progreso } });
}

export async function guardarPayload(id: string, payload: Payload) {
  await db.trabajo.update({ where: { id }, data: { payload: payload as object } });
}

export async function terminar(
  id: string,
  workerId: string,
  resultado: unknown,
  siguiente?: { tipo: TipoTrabajo; payload: Payload; proyectoId: string | null },
) {
  await db.$transaction(async (tx) => {
    const r = await tx.trabajo.updateMany({
      where: { id, workerId, estado: "corriendo" },
      data: { estado: "hecho", resultado: (resultado ?? null) as object, terminado: new Date(), progreso: 1, etapa: "Terminado", leaseUntil: null },
    });
    if (r.count !== 1) return; // cancelado mientras tanto: no se encadena
    if (siguiente) {
      const t = TIPOS[siguiente.tipo];
      await tx.trabajo.create({
        data: {
          proyectoId: siguiente.proyectoId,
          tipo: siguiente.tipo,
          motor: t.motor,
          usaGpu: t.usaGpu,
          payload: siguiente.payload as object,
          maxIntentos: MAX_INTENTOS,
        },
      });
    }
  });
}

export async function fallar(id: string, workerId: string, error: string, estado: "fallido" | "interrumpido" = "fallido") {
  await db.trabajo.updateMany({
    where: { id, workerId, estado: "corriendo" },
    data: { estado, error: error.slice(0, 8000), terminado: new Date(), leaseUntil: null },
  });
}

/**
 * Devuelve un trabajo corriendo a la cola sin gastar el intento: no se toma antes de `hasta`.
 * Lo usan los ejecutores que esperan algo externo (el VPN, la cuota diaria de una red).
 */
export async function esperar(id: string, workerId: string, hasta: Date, etapa: string): Promise<boolean> {
  const r = await db.trabajo.updateMany({
    where: { id, workerId, estado: "corriendo" },
    data: { estado: "pendiente", noAntesDe: hasta, workerId: null, leaseUntil: null, etapa, intentos: { decrement: 1 } },
  });
  return r.count === 1;
}

/**
 * Pasa un trabajo corriendo a otra fila sin gastar el intento (GPU-06): p. ej. «Regenerar voz» con una voz
 * diseñada, que en la fila «voz» frenaría lo de CPU mientras espera la tarjeta. Queda «pendiente» allí.
 */
export async function cambiarDeFila(id: string, workerId: string, motor: Motor, etapa: string): Promise<boolean> {
  const r = await db.trabajo.updateMany({
    where: { id, workerId, estado: "corriendo" },
    data: { estado: "pendiente", motor, usaGpu: motor === "tarjeta" || motor === "mpt", workerId: null, leaseUntil: null, etapa, intentos: { decrement: 1 } },
  });
  return r.count === 1;
}

/** Lo que lanza un ejecutor para que el worker llame a `cambiarDeFila` (GPU-06). */
export class CambiarDeFila extends Error {
  constructor(public motor: Motor, public etapa: string) {
    super(etapa);
    this.name = "CambiarDeFila";
  }
}

/** Lo que lanza un ejecutor para que el worker llame a `esperar` en vez de marcarlo fallido. */
export class Espera extends Error {
  constructor(public hasta: Date, public etapa: string) {
    super(etapa);
    this.name = "Espera";
  }
}

/** Lo que lanza quien corre un trabajo en otra PC si ésta se apaga a mitad: lo relanza la persona. */
export class Interrumpido extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = "Interrumpido";
  }
}

/** Un intento que terminó mal y se volvió a intentar (UX-41): lo que la pantalla de Trabajos puede mostrar. */
export interface IntentoAnterior {
  estado: string;
  error: string | null;
  etapa: string;
  /** Registro del intento (relativo a ~/geeper-data). */
  log: string | null;
  iniciado: string | null;
  terminado: string | null;
}

/** Cuántos intentos anteriores se guardan por trabajo (los más nuevos). */
export const MAX_ANTERIORES = 10;

/** Suma el intento que termina a la lista de anteriores (función pura). */
export function conIntentoAnterior(
  previos: unknown,
  t: { estado: string; error: string | null; etapa: string; log: string | null; iniciado: Date | null; terminado: Date | null },
): IntentoAnterior[] {
  const lista = Array.isArray(previos) ? (previos as IntentoAnterior[]) : [];
  const este: IntentoAnterior = {
    estado: t.estado,
    error: t.error ? t.error.slice(0, 2000) : null,
    etapa: t.etapa,
    log: t.log,
    iniciado: t.iniciado?.toISOString() ?? null,
    terminado: t.terminado?.toISOString() ?? null,
  };
  return [...lista, este].slice(-MAX_ANTERIORES);
}

/**
 * «Volver a intentar»: el trabajo vuelve a la fila. Antes, guarda el intento que termina en `anteriores`
 * (estado, error, etapa, registro y fechas, UX-41) para que no se pierda qué pasó la vez anterior.
 */
export async function relanzar(id: string) {
  const RELANZABLES = ["fallido", "interrumpido", "cancelado"];
  const t = await db.trabajo.findUnique({ where: { id }, select: { tipo: true, estado: true, error: true, etapa: true, log: true, iniciado: true, terminado: true, anteriores: true, proyecto: { select: { estado: true } } } });
  if (t?.proyecto?.estado === "papelera") throw new Error("Ese video está en la papelera. Restáuralo desde Mis videos y vuelve a intentar.");
  if (t && soloAMano(t.tipo)) throw new Error(PIDELO_DE_NUEVO);
  if (!t || !RELANZABLES.includes(t.estado)) throw new Error("Sólo se relanzan trabajos fallidos, interrumpidos o cancelados");
  const r = await db.trabajo.updateMany({
    // El mismo estado que se leyó: si otro lo relanzó entre medio, no se repite el intento anterior.
    where: { id, estado: t.estado, terminado: t.terminado },
    data: {
      estado: "pendiente", intentos: 0, error: null, leaseUntil: null, noAntesDe: null, workerId: null, etapa: "En cola", progreso: 0,
      iniciado: null, terminado: null, anteriores: conIntentoAnterior(t.anteriores, t) as unknown as object,
    },
  });
  if (r.count !== 1) throw new Error("Sólo se relanzan trabajos fallidos, interrumpidos o cancelados");
}

/**
 * «Pausar»: un trabajo en cola o en curso queda «pausado» y reclamar() no lo toma. Si estaba corriendo,
 * el latido del worker deja de ser suyo y lo detiene (sin marcarlo fallido); el intento no se gasta. Lo que
 * venía después en su cadena espera: se crea recién cuando termine.
 */
export async function pausar(id: string) {
  const t = await db.trabajo.findUnique({ where: { id }, select: { tipo: true, estado: true } });
  if (t && soloAMano(t.tipo)) throw new Error("Este video no se puede pausar; si quieres, cancélalo.");
  if (!t || !["pendiente", "corriendo"].includes(t.estado)) throw new Error("Sólo se pausan trabajos en cola o en curso");
  const r = await db.trabajo.updateMany({
    where: { id, estado: t.estado },
    data: {
      estado: "pausado", workerId: null, leaseUntil: null, etapa: "En pausa",
      ...(t.estado === "corriendo" ? { intentos: { decrement: 1 } } : {}),
    },
  });
  if (r.count !== 1) throw new Error("El trabajo cambió mientras tanto; vuelve a intentarlo");
}

/**
 * «Reanudar»: vuelve a la cola donde estaba (su prioridad y su fecha). Empieza otra vez el paso, pero los
 * que guardan lo hecho siguen desde ahí: «Todo en 3D» salta las escenas listas y los cuadros ya dibujados,
 * y el render salta los pasos hechos.
 */
export async function reanudar(id: string) {
  const r = await db.trabajo.updateMany({
    where: { id, estado: "pausado" },
    data: { estado: "pendiente", workerId: null, leaseUntil: null, noAntesDe: null, error: null, etapa: "En cola (reanudado)", progreso: 0 },
  });
  if (r.count !== 1) throw new Error("Sólo se reanudan trabajos en pausa");
}

/**
 * Cancela un trabajo pendiente, corriendo o en pausa. Uno «interrumpido» (lo cortó un reinicio y espera
 * que la persona decida) se cierra igual: queda cancelado y deja de pedir que lo relancen.
 */
export async function cancelar(id: string) {
  const ahora = new Date();
  const r = await db.trabajo.updateMany({
    where: { id, estado: { in: ["pendiente", "corriendo", "pausado"] } },
    data: { estado: "cancelado", terminado: ahora, leaseUntil: null, error: "Cancelado por la persona" },
  });
  if (r.count === 1) return;
  const i = await db.trabajo.updateMany({
    where: { id, estado: "interrumpido" },
    data: { estado: "cancelado", terminado: ahora, leaseUntil: null, error: "Cerrado por la persona (estaba interrumpido)" },
  });
  if (i.count !== 1) throw new Error("Sólo se cancelan trabajos pendientes, corriendo o interrumpidos");
}

const CLAVE_LATIDO = "worker.latido";

export async function guardarLatidoWorker() {
  const valor = new Date().toISOString();
  await db.sistema.upsert({ where: { clave: CLAVE_LATIDO }, create: { clave: CLAVE_LATIDO, valor }, update: { valor } });
}

export async function ultimoLatidoWorker(): Promise<Date | null> {
  const f = await db.sistema.findUnique({ where: { clave: CLAVE_LATIDO } });
  return f ? new Date(f.valor) : null;
}

/**
 * Al arrancar el worker: si Windows se reinició desde el último latido, todo lo que estaba
 * «corriendo» pasa a «interrumpido». Si no, los de lease vencido: los de GPU a «interrumpido»
 * (nunca se reintentan solos) y los demás vuelven a «pendiente», salvo que ya hayan empezado
 * `maxIntentos` veces: entonces quedan «interrumpidos» (WRK-09).
 */
export async function recuperarAlArrancar(): Promise<{ reinicio: Reinicio; interrumpidos: number; reencolados: number }> {
  const reinicio = await detectarReinicio(await ultimoLatidoWorker());
  const ahora = new Date();
  const corriendo = await db.trabajo.findMany({ where: { estado: "corriendo" } });
  let interrumpidos = 0;
  let reencolados = 0;
  for (const t of corriendo) {
    const vencido = !t.leaseUntil || t.leaseUntil < ahora;
    if (!reinicio.hubo && !vencido) continue; // otro worker vivo lo tiene
    if (reinicio.hubo || t.usaGpu || soloAMano(t.tipo)) {
      await db.trabajo.update({
        where: { id: t.id },
        data: {
          estado: "interrumpido",
          leaseUntil: null,
          terminado: ahora,
          error: reinicio.hubo ? `Interrumpido: ${reinicio.motivo}. Relánzalo cuando quieras.` : "Interrumpido: el worker se detuvo a mitad. Relánzalo cuando quieras.",
        },
      });
      interrumpidos++;
    } else if (agotado(t)) {
      await db.trabajo.update({ where: { id: t.id }, data: { estado: "interrumpido", leaseUntil: null, terminado: ahora, error: CORTADO_DOS_VECES } });
      interrumpidos++;
    } else {
      await db.trabajo.update({ where: { id: t.id }, data: { estado: "pendiente", leaseUntil: null, workerId: null, etapa: "En cola (recuperado)" } });
      reencolados++;
    }
  }
  return { reinicio, interrumpidos, reencolados };
}

/**
 * Ya empezó tantas veces como permite su fila (`maxIntentos`), nunca menos de MAX_INTENTOS: las filas
 * de antes de WRK-09 y las que aún se crean con 1 (publicar.subir, que retoma su subida) no deben
 * quedar «Se cortó dos veces» a la primera caída.
 */
function agotado(t: { intentos: number; maxIntentos: number }): boolean {
  return t.intentos >= Math.max(t.maxIntentos, MAX_INTENTOS);
}

export function nuevoWorkerId(): string {
  return `${os.hostname()}:${process.pid}:${Date.now().toString(36)}`;
}

/**
 * Durante la marcha: trabajos «corriendo» cuyo lease venció (su worker murió sin avisar, p. ej. kill -9).
 * Los de GPU quedan «interrumpidos» (los relanza la persona); los demás vuelven a la cola hasta
 * `maxIntentos` veces (WRK-09).
 */
export async function recuperarVencidos(): Promise<number> {
  const vencidos = await db.trabajo.findMany({ where: { estado: "corriendo", leaseUntil: { lt: new Date() } } });
  for (const t of vencidos) {
    await db.trabajo.updateMany({
      where: { id: t.id, estado: "corriendo", leaseUntil: { lt: new Date() } },
      data: t.usaGpu || soloAMano(t.tipo)
        ? { estado: "interrumpido", leaseUntil: null, terminado: new Date(), error: "Interrumpido: el worker que lo corría dejó de responder. Relánzalo cuando quieras." }
        : agotado(t)
          ? { estado: "interrumpido", leaseUntil: null, terminado: new Date(), error: CORTADO_DOS_VECES }
          : { estado: "pendiente", leaseUntil: null, workerId: null, etapa: "En cola (recuperado)" },
    });
  }
  return vencidos.length;
}
