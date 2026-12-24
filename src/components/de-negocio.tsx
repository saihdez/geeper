"use client";
/**
 * Las listas muestran lo de la marca en uso (el selector de arriba del menú). `useDeNegocio` filtra y da la barra
 * «Farol · Sin marca · Todo», para llegar a lo demás. Con una sola marca no hay nada que separar.
 */
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { alcance, negocioActivo } from "@/lib/negocios";
import { postJson } from "./comun";
import { useNegocios } from "./use-negocios";

type Ver = "suyo" | "sin" | "todo";

/** Lo del negocio en uso y, si es una empresa, lo de sus productos. null: no hay que separar. `listo`: ya se sabe. */
export function useAlcance() {
  const { lista, error } = useNegocios();
  const activo = lista ? negocioActivo(lista) : null;
  const varias = !!lista && !!activo && lista.negocios.length > 1;
  return { listo: !!lista || !!error, negocio: varias ? activo : null, ids: varias ? alcance(lista, activo.id) : null, negocios: lista?.negocios ?? [] };
}

/** En la dirección, «?negocio=todos»: a propósito, lo de todas las marcas. */
export const TODOS = "todos";

/** Para las páginas con «?negocio=»: la que pide la dirección o, sin pedir ninguna, la marca en uso. */
export function useNegocioPedido() {
  const pedido = useSearchParams().get("negocio");
  const { lista, error } = useNegocios();
  const activo = lista ? negocioActivo(lista) : null;
  const id = pedido === TODOS ? "" : pedido || activo?.id || "";
  const ids = id && lista ? alcance(lista, id) : null;
  return { id, listo: !!pedido || !!lista || !!error, pasa: (negocioId: string | null | undefined) => !id || negocioId === id || (!!negocioId && !!ids?.has(negocioId)) };
}

/** Decir de qué marca es algo ya hecho (`clave`, la de la Biblioteca). */
export function AsignarNegocio({ clave, negocioId, alCambiar }: { clave: string; negocioId?: string | null; alCambiar: () => Promise<unknown> }) {
  const t = useTranslations("ajustes.deNegocio");
  const { negocios } = useAlcance();
  const [error, setError] = useState<string | null>(null);
  const guardar = (id: string) => {
    setError(null);
    postJson("/api/biblioteca/negocio", { clave, negocioId: id || null }).then(alCambiar, (e: Error) => setError(e.message));
  };
  return (
    <div className="mx-3 mb-3">
      <select className="w-full rounded-md border border-borde bg-transparent px-2 py-1 text-xs text-tenue" aria-label={t("asignar")} value={negocioId ?? ""} onChange={(e) => guardar(e.target.value)}>
        <option value="">{t("sin")}</option>
        {negocios.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
      </select>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

/** `siVacio`: si la marca en uso no tiene nada, se abre con todo a la vista en vez de una lista vacía. */
export function useDeNegocio<T extends { negocioId?: string | null }>(todos: T[] | undefined, op?: { siVacio?: "todo"; inicial?: Ver }) {
  const t = useTranslations("ajustes.deNegocio");
  const { listo, negocio, ids } = useAlcance();
  const [pedido, setVer] = useState<Ver | null>(op?.inicial ?? null);
  const pasa: Record<Ver, (x: T) => boolean> = { suyo: (x) => !!x.negocioId && !!ids?.has(x.negocioId), sin: (x) => !x.negocioId, todo: () => true };
  const separa = !!negocio && !!todos?.length;
  const ver: Ver = pedido ?? (op?.siVacio && separa && !todos.some(pasa.suyo) ? op.siVacio : "suyo");
  const opciones: { id: Ver; texto: string }[] = separa
    ? [{ id: "suyo", texto: negocio.nombre }, ...(todos.some(pasa.sin) || ver === "sin" ? [{ id: "sin" as const, texto: t("sin") }] : []), { id: "todo", texto: t("todo") }]
    : [];
  const visibles = !listo ? undefined : separa ? todos.filter(pasa[ver]) : todos;
  return {
    /** Lo que toca mostrar; undefined mientras carga. */
    visibles,
    /** Viendo más que lo de la marca en uso: ahí se puede decir de quién es cada cosa. */
    abierto: separa && ver !== "suyo",
    /** Se ve lo de todas las marcas (o sólo hay una). */
    todo: !separa || ver === "todo",
    barra: separa && (
      <div className="segmentado max-w-full" role="group" aria-label={t("etiqueta")}>
        {opciones.map((o) => (
          <button key={o.id} type="button" className="segmento min-w-0" aria-pressed={ver === o.id} onClick={() => setVer(o.id)}>
            <span className="truncate">{o.texto}</span> <span className="tabular-nums text-tenue">{todos.filter(pasa[o.id]).length}</span>
          </button>
        ))}
      </div>
    ),
    /** Hay cosas, pero ninguna de la marca en uso. */
    vacio: separa && visibles?.length === 0 && <p className="text-sm text-tenue">{t("vacio", { nombre: negocio.nombre })}</p>,
  };
}
