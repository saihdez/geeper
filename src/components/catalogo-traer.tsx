"use client";
/**
 * «Sacar catálogo de una web», en el catálogo de Marketing: lee la página (o la tienda entera), muestra lo que vende y,
 * con lo elegido, lo suma al catálogo o baja un Excel (también con las columnas de Farol o de Booka, si son productos de la persona).
 */
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { filasPara, monedasAjenas, nombreCorto, xlsx, type Destino, type ProductoWeb } from "@/lib/catalogo-web";
import type { Producto } from "@/lib/marketing/esquema";
import { Aviso, postJson } from "./comun";
import { useProductos } from "./use-productos";

const MAX = 60;
const igual = (a: string, b: string) => nombreCorto(a).trim().toLowerCase() === nombreCorto(b).trim().toLowerCase();

export function TraerDeMiPagina({ pagina, catalogo, alSumar }: { pagina: string; catalogo: Producto[]; alSumar: (f: (c: Producto[]) => Producto[]) => void }) {
  const t = useTranslations("ajustes.marketing.catalogo.traer");
  // «?traer=1» (Mi negocio, el buscador): llega con el panel abierto y a la vista.
  const directo = useSearchParams().has("traer");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (directo) panel.current?.scrollIntoView({ block: "center" }); }, [directo]);
  const [abierto, setAbierto] = useState(directo);
  const [url, setUrl] = useState(pagina);
  const [todo, setTodo] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leido, setLeido] = useState<{ productos: ProductoWeb[]; completo: boolean } | null>(null);
  const [elegidos, setElegidos] = useState<Set<number>>(new Set());

  const hallados = leido?.productos ?? [];
  const lista = hallados.filter((_, i) => elegidos.has(i));
  const actual = (p: ProductoWeb) => catalogo.find((c) => igual(c.nombre, p.nombre));
  const cambia = (p: ProductoWeb) => { const c = actual(p); return !c || (!!p.precio && c.precio !== p.precio); };
  const porSumar = lista.filter(cambia);
  const nuevos = porSumar.filter((p) => !actual(p)).length;
  const caben = MAX - catalogo.length;

  async function buscar() {
    setLeyendo(true);
    setError(null);
    setLeido(null);
    setElegidos(new Set());
    try {
      setLeido(await postJson<{ productos: ProductoWeb[]; completo: boolean }>("/api/negocios/catalogo", { url, todo }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  }

  function sumar() {
    alSumar((c) => [
      ...c.map((x) => { const p = porSumar.find((y) => igual(y.nombre, x.nombre)); return p?.precio ? { ...x, precio: p.precio } : x; }),
      ...porSumar.filter((p, i) => !c.some((x) => igual(x.nombre, p.nombre)) && porSumar.findIndex((y) => igual(y.nombre, p.nombre)) === i)
        .map((p) => ({ id: `p-${crypto.randomUUID().slice(0, 8)}`, nombre: nombreCorto(p.nombre), que: p.que, precio: p.precio, enlace: p.enlace, paraQuien: "", afirmaciones: [], activo: true })),
    ]);
    setAbierto(false);
    setLeido(null);
  }

  if (!abierto) return <button type="button" className="boton" onClick={() => { setUrl(pagina); setAbierto(true); }}>{t("boton")}</button>;
  return (
    <div ref={panel} className="tarjeta w-full space-y-3 p-3">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void buscar(); }}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-64">
            <span className="etiqueta">{t("enlace")}</span>
            <input className="campo" inputMode="url" placeholder="mitienda.com" required minLength={3} maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button type="submit" className="boton boton-primario" disabled={leyendo}>{t("buscar")}</button>
          <button type="button" className="boton" onClick={() => setAbierto(false)}>{t("cerrar")}</button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={todo} onChange={(e) => setTodo(e.target.checked)} />
          {t("todo")}
        </label>
        <p className="text-xs text-tenue">{t("permiso")}</p>
      </form>
      <p className="text-sm text-tenue empty:hidden" role="status">{leyendo ? t(todo ? "buscandoTodo" : "buscando") : leido ? t(hallados.length ? "elige" : "nada", { n: hallados.length }) : ""}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {leido && !leido.completo && <Aviso tipo="error">{t("incompleto")}</Aviso>}
      {hallados.length > 0 && (
        <>
          <button type="button" className="boton" onClick={() => setElegidos(new Set(elegidos.size === hallados.length ? [] : hallados.keys()))}>{t(elegidos.size === hallados.length ? "ninguno" : "todos")}</button>
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {hallados.map((p, i) => {
              const c = actual(p);
              return (
                <li key={i}>
                  <label className="flex items-start gap-3 rounded-md p-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={elegidos.has(i)} onChange={() => setElegidos((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; })} />
                    <span className="min-w-0 flex-1 break-words">
                      {p.nombre}
                      {p.que && <span className="line-clamp-2 text-xs text-tenue">{p.que}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      {p.precio || <span className="text-tenue">{t("sinPrecio")}</span>}
                      {c && <span className="block text-xs text-tenue">{cambia(p) ? t("antes", { precio: c.precio || "—" }) : t("yaEsta")}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {nuevos > caben && <p className="text-sm text-tenue">{t("lleno", { n: caben })}</p>}
          <button type="button" className="boton boton-primario" disabled={!porSumar.length || nuevos > caben} onClick={sumar}>{t("sumar", { n: porSumar.length })}</button>
          {lista.length > 0 && <BajarPara lista={lista} />}
        </>
      )}
    </div>
  );
}

/** El Excel de lo elegido. Los formatos de Farol y Booka sólo salen a quien los tiene entre sus productos. */
function BajarPara({ lista }: { lista: ProductoWeb[] }) {
  const t = useTranslations("ajustes.marketing.catalogo.traer.archivo");
  const [destino, setDestino] = useState<Destino>("general");
  const { productos } = useProductos();
  const tiene = (id: string) => productos?.some((p) => p.id === id);
  const destinos: Destino[] = ["general", ...(tiene("farol") ? ["farol" as const] : []), ...(tiene("booka") ? ["booka", "bookaServicios"] as const : [])];
  const [cambios, setCambios] = useState<Record<string, number>>({});
  const [cabys, setCabys] = useState("");
  const [minutos, setMinutos] = useState(60);
  const monedas = destino === "general" ? [] : monedasAjenas(lista);
  const sinDuracion = lista.filter((p) => !p.duracion).length;
  const sinPrecio = lista.filter((p) => !p.precio).length;

  function bajar() {
    const enlace = URL.createObjectURL(new Blob([xlsx(filasPara(destino, lista, { cambios, cabys, minutos }))]));
    const a = document.createElement("a");
    a.href = enlace;
    a.download = `${{ general: "productos", farol: "productos-farol", booka: "productos-booka", bookaServicios: "servicios-booka" }[destino]}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(enlace), 10_000);
  }

  return (
    <form className="space-y-3 border-t border-current/10 pt-3" onSubmit={(e) => { e.preventDefault(); bajar(); }}>
      <p className="font-semibold">{t("titulo")}</p>
      {destinos.length > 1 && <div className="flex flex-wrap gap-2">
        {destinos.map((d) => <button key={d} type="button" className="opcion" aria-pressed={destino === d} onClick={() => setDestino(d)}>{t(d)}</button>)}
      </div>}
      <div className="grid gap-3 sm:grid-cols-2">
        {monedas.map((m) => (
          <label key={m}>
            <span className="etiqueta">{t("cambio", { moneda: m })}</span>
            <input className="campo" type="number" required min="0.01" step="any" value={cambios[m] || ""} onChange={(e) => setCambios((c) => ({ ...c, [m]: Number(e.target.value) }))} />
          </label>
        ))}
        {destino === "farol" || destino === "booka" ? (
          <label>
            <span className="etiqueta">{t("cabys")}</span>
            <input className="campo" inputMode="numeric" pattern="\d{13}" maxLength={13} title={t("cabysFormato")} value={cabys} onChange={(e) => setCabys(e.target.value.trim())} />
            <span className="text-xs text-tenue">{t(destino === "farol" ? "cabysFarol" : "cabysBooka")}</span>
          </label>
        ) : destino === "bookaServicios" && sinDuracion > 0 && (
          <label>
            <span className="etiqueta">{t("minutos", { n: sinDuracion })}</span>
            <input className="campo" type="number" required min={5} max={480} step={5} value={minutos || ""} onChange={(e) => setMinutos(Number(e.target.value))} />
          </label>
        )}
      </div>
      {sinPrecio > 0 && <p className="text-sm text-tenue">{t("sinPrecio", { n: sinPrecio })}</p>}
      <button type="submit" className="boton">{t("bajar", { n: lista.length })}</button>
      <p className="text-xs text-tenue">{t(({ general: "dondeGeneral", farol: "dondeFarol", booka: "dondeBooka", bookaServicios: "dondeBookaServicios" } as const)[destino])}</p>
    </form>
  );
}
