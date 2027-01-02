import type { ImagenGuardada, ListaImagenes } from "@/servicios/shady/imagenes-tipos";
import type { CorridaV, TrabajoV } from "./workflows";

type Entrada = { clave: string; fecha: number; negocioId?: string | null } & (
  | { imagen: ImagenGuardada }
  | { pendiente: string }
  | { corrida: CorridaV; trabajo?: TrabajoV }
);

/** La receta se gestiona como un lote, pues editar y eliminar afectan a todas sus salidas. */
export function galeriaImagenes(lista: ListaImagenes | null, propios: string[], recetas: { corridas: CorridaV[]; trabajos: TrabajoV[] } | null) {
  const entradas: Entrada[] = [];
  const completos = new Set<string>();
  for (const imagen of lista?.imagenes ?? []) {
    completos.add(imagen.trabajo);
    entradas.push({ clave: "medio:" + imagen.token, fecha: Date.parse(imagen.creado), negocioId: imagen.negocioId, imagen });
  }
  const pedidos = new Map(lista?.trabajos.map(t => [t.id, t]));
  for (const pendiente of new Set([...propios, ...pedidos.keys()])) {
    if (completos.has(pendiente)) continue;
    const t = pedidos.get(pendiente);
    entradas.push({ clave: "trabajo:" + pendiente, fecha: t ? Date.parse(t.creado) : Infinity, negocioId: t?.negocioId, pendiente });
  }
  const activos = new Map(recetas?.trabajos.map(t => [t.corrida, t]));
  for (const corrida of recetas?.corridas ?? []) {
    const trabajo = activos.get(corrida.id);
    if (corrida.estado === "preparada" && !trabajo && !corrida.trabajo) continue;
    entradas.push({ clave: "workflows:" + corrida.id, fecha: Date.parse(corrida.creada), negocioId: corrida.negocioId, corrida, trabajo });
  }
  return entradas.sort((a, b) => b.fecha - a.fecha);
}
