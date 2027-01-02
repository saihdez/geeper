/** Exporta e importa empresas (src/lib/paquete-negocios.ts) leyendo y escribiendo la carpeta de datos. */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "@/lib/archivos";
import { fuentesInstaladas } from "@/lib/catalogo-fuentes";
import { duenoEstilo, repartirIdentidades, sincronizarEstiloNegocio } from "@/lib/estilo-negocio";
import { FAMILIAS_LOCALES } from "@/lib/fuentes-letra";
import { guardarImagenSubida } from "@/lib/imagen-subida";
import { logoDeMarcaWeb } from "@/lib/marca-web";
import { guardarMarketing, leerMarketing } from "@/lib/marketing/disco";
import { ARCHIVO_ROTO, cambiarMemoria, leerMemoria } from "@/lib/memoria-disco";
import { hoyIso } from "@/lib/memoria";
import { negocioActivo } from "@/lib/negocios";
import {
  familiaDe, FORMATO_PAQUETE, MAX_BYTES_LOGO, MAX_BYTES_PAQUETE, marketingAlLlegar, marketingParaLlevar, nombreDelPaquete, planImportar, VERSION_PAQUETE,
  type EntradaPaquete, type PaqueteNegocios,
} from "@/lib/paquete-negocios";
import { leerNegocios, reemplazarNegocios } from "@/lib/perfil-disco";
import { dirDatos } from "@/lib/rutas";

/** El logo con su contenido; undefined si no hay, no está o pesa demasiado para el archivo. */
async function logoDe(ruta: string | undefined): Promise<EntradaPaquete["logo"]> {
  if (!ruta) return undefined;
  try {
    const abs = logoDeMarcaWeb(ruta);
    const datos = await fs.readFile(abs);
    return datos.length <= MAX_BYTES_LOGO ? { nombre: path.basename(abs), base64: datos.toString("base64") } : undefined;
  } catch {
    return undefined;
  }
}

/** `sinLogo`: los nombres de los que tienen logo pero no cupo o no se encontró. */
export async function exportarNegocios(id?: string): Promise<{ paquete: PaqueteNegocios; nombre: string; sinLogo: string[] }> {
  const lista = leerNegocios();
  const van = familiaDe(lista, id);
  if (!van.length) throw new Error("Todavía no hay ningún negocio para exportar.");
  const sinLogo: string[] = [];
  const negocios: EntradaPaquete[] = [];
  let total = 0;
  for (const { logo: ruta, ...negocio } of van) {
    const { memoria, roto } = leerMemoria(negocio.id);
    if (roto) throw new Error(ARCHIVO_ROTO);
    let logo = await logoDe(ruta);
    // Que siempre se pueda importar: los logos no pasan de tres cuartos del tope.
    if (logo && total + logo.base64.length > MAX_BYTES_PAQUETE * 0.75) logo = undefined;
    total += logo?.base64.length ?? 0;
    if (ruta && !logo) sinLogo.push(negocio.nombre);
    negocios.push({ negocio, ...(logo ? { logo } : {}), memoria, marketing: marketingParaLlevar(leerMarketing(negocio.id)) });
  }
  const elegido = id === undefined ? "mis negocios" : lista.negocios.find((n) => n.id === id)!.nombre;
  return { paquete: { formato: FORMATO_PAQUETE, version: VERSION_PAQUETE, exportado: new Date().toISOString(), negocios }, nombre: nombreDelPaquete(elegido, hoyIso()), sinLogo };
}

/** Qué pasaría al importarlo, sin tocar nada. */
export function vistaDeImportar(p: PaqueteNegocios) {
  const { nuevos, actualizados } = planImportar(leerNegocios(), p, randomUUID);
  return { exportado: p.exportado, nuevos, actualizados };
}

export async function importarNegocios(p: PaqueteNegocios) {
  const antes = leerNegocios();
  const plan = planImportar(antes, p, randomUUID);
  // Todo lo que puede fallar se mira antes de escribir la lista.
  for (const id of plan.ids.values()) if (leerMemoria(id).roto) throw new Error(ARCHIVO_ROTO);
  const logos = new Map<string, string>();
  const avisos: string[] = [];
  for (const { negocio, logo } of p.negocios) {
    if (!logo) continue;
    try {
      const { abs } = await guardarImagenSubida(new File([new Uint8Array(Buffer.from(logo.base64, "base64"))], logo.nombre), path.join(dirDatos(), "marcas-web"), "logo");
      logos.set(plan.ids.get(negocio.id)!, path.relative(dirDatos(), abs));
    } catch {
      avisos.push(`El logo de ${negocio.nombre} no se pudo guardar: súbelo a mano.`);
    }
  }
  // Lo que se va a reemplazar queda guardado, y se puede volver a importar.
  if (plan.actualizados.length) {
    const { paquete } = await exportarNegocios();
    await escribirAtomico(path.join(dirDatos(), "negocios-respaldos", `antes-de-importar-${new Date().toISOString().replace(/[:.]/g, "-")}.geeper.json`), JSON.stringify(paquete, null, 2));
  }
  // Antes de cambiar nada: quién se queda con «mi-negocio».
  await duenoEstilo().catch((e: unknown) => console.error(e));
  const lista = reemplazarNegocios({ ...plan.lista, negocios: plan.lista.negocios.map((n) => (logos.has(n.id) ? { ...n, logo: logos.get(n.id) } : n)) });

  const letras = new Set([...FAMILIAS_LOCALES, ...fuentesInstaladas().map((f) => f.familia)]);
  for (const { negocio, memoria, marketing } of p.negocios) {
    const id = plan.ids.get(negocio.id)!;
    const imagen = memoria.imagen && { ...memoria.imagen };
    for (const campo of ["titulos", "texto"] as const) {
      const letra = imagen?.[campo];
      if (!imagen || !letra || letras.has(letra)) continue;
      avisos.push(`${negocio.nombre} usa la letra «${letra}», que no está en esta PC. Instálala en Media → Fuentes y elígela otra vez.`);
      delete imagen[campo];
    }
    await cambiarMemoria(id, () => ({ ...memoria, ...(imagen ? { imagen } : {}) }));
    guardarMarketing(id, marketingAlLlegar(marketing, leerMarketing(id)));
  }

  // Los estilos de los que ya estaban y el del negocio en uso; los demás se crean al usarlos.
  const importados = new Set(plan.ids.values());
  const activo = negocioActivo(lista)?.id;
  for (const n of lista.negocios) {
    const previo = importados.has(n.id) ? antes.negocios.find((x) => x.id === n.id) : undefined;
    if (previo || n.id === activo) await sincronizarEstiloNegocio(n, { antes: previo }).catch((e: unknown) => console.error(e));
  }
  await repartirIdentidades().catch((e: unknown) => console.error(e));
  return { lista: leerNegocios(), nuevos: plan.nuevos, actualizados: plan.actualizados, avisos };
}
