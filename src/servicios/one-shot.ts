/**
 * «One-shot» (/one-shot): con un clic, una imagen creada con IA se vuelve un clip continuo, sin cortes.
 *
 * Puede salir alguien de «Avatares»: entonces la imagen se hace desde su retrato, con Qwen Edit, y conserva su cara.
 *
 * El trabajo `oneshot.crear` dibuja la imagen y la anima con Wan 2.2 I2V 14B. Si se pidió música, la cadena de la cola
 * sigue con `musica.generar` y `render.entregar`. Todo queda en `build/one-shot/`: al volver a intentar, lo ya hecho
 * no se repite. Lo que pasa de un minuto se filma por tramos, y cada uno sigue desde los últimos cuadros del anterior.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { crearCarpetas } from "@/lib/almacen";
import { ajustesEdicion, EstiloZ, leerAvatar, LICENCIA_RETOQUE, rutaRetrato } from "@/lib/avatares";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { LIGHTNING_ACCION } from "@/lib/lightning";
import { promptConElementos, type GrupoElemento } from "@/lib/elementos";
import { ajustesImagen, modeloImagen, MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { cuadrosOneShot, MAX_ONE_SHOT, MIN_ONE_SHOT, pasadasOneShot, SEGUNDOS_ONE_SHOT, TEXTO_ONE_SHOT, tramosOneShot } from "@/lib/one-shot";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA, PROMPT_DESENFOQUE } from "@/lib/setup-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { estadoModelos, generarImagenes, instalacionWan2gp, type AjustesWan2gp } from "@/lib/wan2gp";
import { filmarToma, guardarAccion, hacer, normalizar, RESOLUCION_ACCION } from "./accion";
import { RESOLUCION_CUADRO } from "./actuar";
import { copiarElementos, IdsElementos, rutasCopiadas } from "./elementos";
import { imagenElegida } from "./modelos-ia";
import { PedidoMusica } from "./musica-ia";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";
import { DE_FOTO } from "./video-modelo";

/** En una sola línea: Wan2GP toma cada renglón como otro video. */
const Texto = z.string().trim().min(3, "Escribe qué se ve y cómo se mueve.").max(TEXTO_ONE_SHOT).transform((s) => s.replace(/\s+/g, " "));

const DURA_MAL = `El clip puede durar de ${MIN_ONE_SHOT} segundos a ${MAX_ONE_SHOT / 60} minutos.`;

export const PedidoOneShot = z.object({
  imagen: Texto,
  movimiento: Texto,
  formato: Formato.default("9:16"),
  segundos: z.literal(SEGUNDOS_ONE_SHOT).default(5),
  /** Los segundos que se quieran; si viene, manda sobre `segundos`. */
  duracion: z.number(DURA_MAL).int(DURA_MAL).min(MIN_ONE_SHOT, DURA_MAL).max(MAX_ONE_SHOT, DURA_MAL).optional(),
  /** Sin ánimo, el video sale sin música. */
  animo: PedidoMusica.shape.animo.optional(),
  /** Quién sale, de «Avatares». */
  avatar: z.string().regex(/^[a-z0-9-]+$/).optional(),
  /** Productos y lugares guardados que salen en la escena (elementos.ts). */
  elementos: IdsElementos.optional(),
});
export type PedidoOneShot = z.infer<typeof PedidoOneShot>;

/** Lo que el trabajo necesita del avatar, copiado al pedirlo: después se puede borrar o retocar. */
export const PersonaOneShot = z.object({ estilo: EstiloZ, licencia: z.string() });
type PersonaOneShot = z.infer<typeof PersonaOneShot>;

async function personaElegida(id: string) {
  const a = await leerAvatar(id);
  if (a.origen === "foto") throw new Error(`«${a.nombre}» salió de una foto: en «One-shot» sólo pueden salir personas inventadas.`);
  return a;
}

/**
 * Wan 2.2 I2V hace 5 s (81 cuadros) por pasada. Para más, SVI 2 Pro (los mismos pesos y dos LoRA) sigue desde el
 * movimiento de la pasada anterior dentro de la misma corrida: no hay empalme.
 */
export function ajustesLargo(segundos: number): AjustesWan2gp {
  if (segundos <= 5) return {};
  return { model_type: "i2v_2_2_svi2pro", video_length: cuadrosOneShot(segundos), sliding_window_size: 81, sliding_window_overlap: 4 };
}

/** Lo que un tramo le deja al siguiente: 17 cuadros de los 16 por segundo del modelo (SVI pide al menos 9). */
const COLA = 17;
/** RIFE ×4 (FLUIDO_X4): de cada cuadro del modelo al próximo hay cuatro. */
const FLUIDO = 4;

/** Sigue desde el movimiento con que terminó el tramo anterior; la imagen del principio va de guía, para que se aleje menos. */
export const ajustesSeguir = (segundos: number, cola: string, imagen: string): AjustesWan2gp => ({
  model_type: "i2v_2_2_svi2pro", video_length: segundos * 16 + 1, sliding_window_size: 81, sliding_window_overlap: 4,
  // Sin «S», Wan2GP no toma la imagen de inicio: arranca del video.
  image_prompt_type: "V", video_source: cola, keep_frames_video_source: "",
  video_prompt_type: "KI", image_refs: [imagen],
});

/**
 * Qué cuadros de lo filmado son del tramo. El primero trae la imagen de inicio adelante; los demás, la cola del
 * anterior. `fin` es el último que se usa: ahí termina también la cola que se le deja al siguiente.
 */
export function cuadrosTramo(i: number, segundos: number) {
  const repetidos = i ? (COLA - 1) * FLUIDO : 0;
  const fin = repetidos + segundos * 16 * FLUIDO;
  return { inicio: repetidos + 1, fin, cola: fin - (COLA - 1) * FLUIDO };
}

export const promptOneShot = (movimiento: string, deFoto = true) =>
  `${movimiento.replace(/[.\s]+$/, "")}. One single continuous shot with no cuts, smooth and realistic camera movement at natural real-time speed, ${deFoto ? `${PROMPT_DESENFOQUE}, real footage` : "keep the same art style"}`;

export const promptPersona = (imagen: string) =>
  `Show the same character from the picture, keeping exactly the same face, hairstyle, identity, age and art style, in this new scene: ${imagen.replace(/[.\s]+$/, "")}. Face clearly visible, natural anatomy and hands, no text, no watermark`;

/** El que eligió la persona para sus videos; si no, FLUX 3, y si no está bajado, el primero que ya esté en el equipo. */
async function modeloDeImagen(): Promise<string> {
  const elegido = await imagenElegida("imagen-video");
  if (elegido && !modeloImagen(elegido).nube) return elegido;
  const estado = estadoModelos(instalacionWan2gp(), MODELOS_IMAGEN);
  const listos = MODELOS_IMAGEN.filter((m) => !m.nube && estado[m.id] === "listo").map((m) => m.id);
  return listos.includes("flux3") ? "flux3" : (listos[0] ?? "flux3");
}

/** Crea el proyecto y lo pone en la fila; con música, la canción y el video final siguen solos. */
export async function pedirOneShot(pedido: PedidoOneShot) {
  const avatar = pedido.avatar && (await personaElegida(pedido.avatar));
  const modelo = await modeloDeImagen();
  const slug = slugDe(pedido.imagen);
  await crearCarpetas(slug);
  const dir = path.join(dirDatos(), slug, "build", "one-shot");
  const elementos = await copiarElementos(pedido.elementos ?? [], dir, { sinReales: true, tope: avatar ? 2 : 3 });
  if (avatar) {
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(rutaRetrato(avatar.id), path.join(dir, "persona.png"));
  }
  const p = await db.proyecto.create({
    data: { slug, nombre: pedido.imagen.slice(0, 120), tema: pedido.imagen, formato: pedido.formato, plantilla: VIDEO_LIBRE, estado: "generando" },
  });
  await encolar(p.id, "oneshot.crear", {
    pedido, modelo, cadena: pedido.animo ? ["musica.generar", "render.entregar"] : [],
    ...(avatar && { persona: PersonaOneShot.parse(avatar) }),
    ...(elementos.length && { elementos }),
  });
  return p;
}

/** El trabajo «oneshot.crear» completo (usa la GPU). */
export async function crearOneShot(ctx: ContextoPlano, proyectoId: string, pedido: PedidoOneShot, modelo: string, alEmpezar: (etapa: string, avance: number, hasta?: number) => Promise<void>, persona?: PersonaOneShot, elementos: GrupoElemento[] = []) {
  const dir = path.join(ctx.dir, "build", "one-shot");
  await fs.mkdir(dir, { recursive: true });

  const imagen = path.join(dir, "imagen.png");
  await alEmpezar("Dibujando la imagen", 0.02, 0.15);
  await hacer(imagen, async (parcial) => {
    const semilla = randomInt(1_000_000_000);
    const grupos: GrupoElemento[] = [...(persona ? [{ tipo: "persona", nombre: "the main character", detalle: "", fotos: 1 } as const] : []), ...elementos];
    const ajustes = elementos.length
      ? { ...ajustesEdicion(promptConElementos(pedido.imagen, grupos), [...(persona ? [path.join(dir, "persona.png")] : []), ...rutasCopiadas(dir, elementos)], semilla), resolution: RESOLUCION_CUADRO[pedido.formato] }
      : persona
      ? { ...ajustesEdicion(promptPersona(pedido.imagen), [path.join(dir, "persona.png")], semilla), resolution: RESOLUCION_CUADRO[pedido.formato] }
      : ajustesImagen(modelo, pedido.imagen, pedido.formato, semilla);
    const [ruta] = await generarImagenes({ ...ctx, instalacion: instalacionWan2gp(), ajustes, dirCorrida: path.join(dir, "imagen") });
    await correr(FFMPEG, ["-v", "error", "-y", "-i", ruta!, "-frames:v", "1", parcial]);
  });

  await alEmpezar("Animando la imagen", 0.15, 0.95);
  const deFoto = !persona || DE_FOTO.includes(persona.estilo);
  const prompt = promptOneShot(pedido.movimiento, deFoto);
  const tramos = tramosOneShot(pedido.duracion ?? pedido.segundos);
  const pasadas = tramos.reduce((n, t) => n + pasadasOneShot(t), 0);
  const cola = (i: number) => path.join(dir, `cola-${i + 1}.mp4`);
  const rutas: string[] = [];
  let hechas = 0;
  for (const [i, segundos] of tramos.entries()) {
    const antes = hechas;
    // El avance es el del clip entero, no el de cada tramo.
    const avanza: ContextoPlano = tramos.length === 1 ? ctx : {
      ...ctx,
      alAvanzar: (a) => ctx.alAvanzar?.({ ...a, avance: (i + a.avance) / tramos.length, ...(a.ventanas && { ventana: antes + (a.ventana ?? 1), ventanas: pasadas }) }),
    };
    rutas.push(await filmarToma(avanza, {
      dir, n: i + 1, prompt, formato: pedido.formato, imagen, segundos: pedido.segundos, modelos: ["i2v"],
      negativo: `${deFoto ? `${NEGATIVO_REALISTA}, ` : ""}scene cut, jump cut, camera shake`,
      i2v: { ...LIGHTNING_ACCION, resolution: RESOLUCION_ACCION[pedido.formato], ...(i ? ajustesSeguir(segundos, cola(i - 1), imagen) : ajustesLargo(segundos)) },
      ...(tramos.length > 1 && {
        guardar: async (video, parcial, formato) => {
          const c = cuadrosTramo(i, segundos);
          await correr(FFMPEG, ["-v", "error", "-y", "-i", video, "-an", "-vf", `trim=start_frame=${c.cola}:end_frame=${c.fin + 1},select=not(mod(n\\,${FLUIDO})),setpts=N/16/TB`, "-r", "16", "-c:v", "libx264", "-crf", "1", "-pix_fmt", "yuv420p", cola(i)]);
          await normalizar(video, parcial, formato, `start_frame=${c.inicio}:end_frame=${c.fin + 1}`);
        },
      }),
    }));
    hechas += pasadasOneShot(segundos);
  }
  let ruta = rutas[0]!;
  if (rutas.length > 1) {
    ruta = path.join(dir, "clip.mp4");
    await hacer(ruta, async (parcial) => {
      const lista = path.join(dir, "tramos.txt");
      await fs.writeFile(lista, rutas.map((r) => `file '${path.basename(r)}'\n`).join(""));
      await correr(FFMPEG, ["-v", "error", "-y", "-f", "concat", "-i", lista, "-c", "copy", parcial]);
    });
  }

  await alEmpezar("Guardando el video", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, [{ ruta, prompt, licencia: `imagen de inicio: ${persona ? `${LICENCIA_RETOQUE}; retrato: ${persona.licencia}` : elementos.length ? LICENCIA_RETOQUE : modeloImagen(modelo).licencia}` }], "One-shot");
}
