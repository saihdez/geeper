/**
 * «De foto a 3D» (trabajo `foto3d.crear`, toda la tarjeta): pasa una foto de la biblioteca a un modelo 3D (GLB)
 * con ComfyUI y lo guarda en la misma biblioteca. Los pedidos están en foto3d-grafos.ts.
 */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { guardarMedio, leerMedio, rutaArchivo, rutaMiniatura, type Medio } from "@/servicios/artcraft-motor/medios";
import { COMFYUI_DIR, estadoModelos, faltaComfyui, salidasDeHistorial } from "@/lib/comfyui";
import { MODOS_FOTO3D, PedidoFoto3d, type ModoFoto3d } from "@/lib/foto3d-catalogo";
import { grafoFoto3d, MODELOS_FOTO3D, MOTOR_FOTO3D } from "@/lib/foto3d-grafos";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { bajarModelosFaltantes, ejecutarEnComfyui, type Avanzar, type ContextoWorkflow } from "@/lib/workflows";

export interface ListoFoto3d {
  /** ComfyUI instalado del todo. */
  comfyui: boolean;
  /** Bytes que faltan bajar la primera vez, por modo (0: ya está todo). */
  porBajar: Record<ModoFoto3d, number>;
}

/** Qué hay listo, mirando sólo el disco. */
export function listoFoto3d(dir = COMFYUI_DIR): ListoFoto3d {
  const faltan = (modo: ModoFoto3d) => {
    const estado = estadoModelos(MODELOS_FOTO3D[modo], dir);
    return MODELOS_FOTO3D[modo].reduce((s, m, i) => s + (estado[i]!.listo ? 0 : m.bytes), 0);
  };
  return { comfyui: !faltaComfyui(dir), porBajar: Object.fromEntries(MODOS_FOTO3D.map((m) => [m, faltan(m)])) as Record<ModoFoto3d, number> };
}

/** ComfyUI sólo lee PNG, JPG y WebP ya derechos: la foto va en PNG, a 2048 px como mucho y sin transparencia. */
async function prepararFoto(m: Medio, destino: string): Promise<void> {
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaArchivo(m), "-frames:v", "1", "-vf", "scale='min(2048,iw)':'min(2048,ih)':force_original_aspect_ratio=decrease,format=rgb24", destino]);
}

/** Para las pruebas: sin ComfyUI ni descargas. */
export interface PiezasFoto3d {
  bajar: typeof bajarModelosFaltantes;
  ejecutar: typeof ejecutarEnComfyui;
  dir: string;
}

export async function crearFoto3d(ctx: ContextoWorkflow, trabajo: string, payload: unknown, piezas: PiezasFoto3d = { bajar: bajarModelosFaltantes, ejecutar: ejecutarEnComfyui, dir: COMFYUI_DIR }): Promise<{ medios: string[] }> {
  const p = PedidoFoto3d.parse((payload as { foto3d?: unknown } | null)?.foto3d);
  const foto = await leerMedio(p.imagen);
  if (!foto || foto.clase !== "image") throw new Error("Ya no está la foto. Elige otra y vuelve a pedirlo.");
  const avanzar: Avanzar = (etapa, avance) => ctx.avanzar?.({ etapa, avance });
  const modelos = MODELOS_FOTO3D[p.modo];
  await piezas.bajar(ctx, modelos, modelos.reduce((s, m) => s + m.bytes, 0), avanzar);

  const imagen = `geeper-foto3d-${trabajo}.png`;
  const entrada = path.join(piezas.dir, "input", imagen);
  let glb: string | undefined;
  try {
    await prepararFoto(foto, entrada);
    ctx.log(`De foto a 3D: ${p.modo} con ${MOTOR_FOTO3D[p.modo]}${p.modo === "objeto" ? `, detalle ${p.detalle}` : ""}`);
    const grafo = grafoFoto3d(p.modo, { imagen, semilla: randomInt(2_147_483_647), prefijo: `3d/geeper-${trabajo}`, detalle: p.detalle });
    const historial = await piezas.ejecutar(ctx, { id: trabajo, nombre: `foto a 3D (${p.modo})`, pedido: async () => grafo }, avanzar);
    avanzar("Guardando tu modelo 3D", 0.97);
    const salida = salidasDeHistorial(historial).find((s) => /\.glb$/i.test(s.archivo));
    glb = salida && path.join(piezas.dir, salida.carpeta, salida.subcarpeta, salida.archivo);
    if (!glb || !existsSync(glb)) throw new Error("No salió ningún modelo 3D de esa foto. Prueba con otra donde se vea entero y con buena luz.");
    const base = foto.nombre?.replace(/\.[a-z0-9]{2,4}$/i, "").trim() || "Modelo";
    const lugar = p.modo === "lugar" || p.modo === "lugar360";
    const m = await guardarMedio({ ruta: glb }, { origen: "generado", nombre: `${base} (3D)`.slice(0, 200), motor: MOTOR_FOTO3D[p.modo], trabajo, categoria: lugar ? "location" : "object" });
    // En las listas se reconoce por la foto de la que salió.
    await fs.copyFile(rutaMiniatura(foto.token), rutaMiniatura(m.token)).catch(() => {});
    ctx.log(`Listo el modelo 3D (${m.token})`);
    return { medios: [m.token] };
  } finally {
    await fs.rm(entrada, { force: true }).catch(() => {});
    if (glb) await fs.rm(glb, { force: true }).catch(() => {});
  }
}
