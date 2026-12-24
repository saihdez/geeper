"use client";
/** «Traer de tu página», en el catálogo de Marketing: lee la página, muestra lo que vende y suma lo elegido. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Producto } from "@/lib/marketing/esquema";
import type { ProductoWeb } from "@/lib/productos-web";
import { Aviso, postJson } from "./comun";

const MAX = 60;
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function TraerDeMiPagina({ pagina, catalogo, alSumar }: { pagina: string; catalogo: Producto[]; alSumar: (f: (c: Producto[]) => Producto[]) => void }) {
  const t = useTranslations("ajustes.marketing.catalogo.traer");
  const [abierto, setAbierto] = useState(false);
  const [url, setUrl] = useState(pagina);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hallados, setHallados] = useState<ProductoWeb[] | null>(null);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());

  const actual = (p: ProductoWeb) => catalogo.find((c) => igual(c.nombre, p.nombre));
  const cambia = (p: ProductoWeb) => { const c = actual(p); return !c || (!!p.precio && c.precio !== p.precio); };
  const nuevos = (hallados ?? []).filter((p) => elegidos.has(p.nombre) && !actual(p)).length;
  const caben = MAX - catalogo.length;

  async function buscar() {
    setLeyendo(true);
    setError(null);
    setHallados(null);
    setElegidos(new Set());
    try {
      setHallados((await postJson<{ productos: ProductoWeb[] }>("/api/negocios/catalogo", { url })).productos);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  }

  function sumar() {
    const lista = (hallados ?? []).filter((p) => elegidos.has(p.nombre));
    alSumar((c) => [
      ...c.map((x) => { const p = lista.find((y) => igual(y.nombre, x.nombre)); return p?.precio ? { ...x, precio: p.precio } : x; }),
      ...lista.filter((p) => !c.some((x) => igual(x.nombre, p.nombre)))
        .map((p) => ({ ...p, id: `p-${crypto.randomUUID().slice(0, 8)}`, paraQuien: "", afirmaciones: [], activo: true })),
    ]);
    setAbierto(false);
    setHallados(null);
  }

  if (!abierto) return <button type="button" className="boton" onClick={() => { setUrl(pagina); setAbierto(true); }}>{t("boton")}</button>;
  return (
    <div className="tarjeta w-full space-y-3 p-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void buscar(); }}>
        <label className="min-w-0 flex-1 basis-64">
          <span className="etiqueta">{t("enlace")}</span>
          <input className="campo" inputMode="url" placeholder="mitienda.com" required minLength={3} maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <button type="submit" className="boton boton-primario" disabled={leyendo}>{t("buscar")}</button>
        <button type="button" className="boton" onClick={() => setAbierto(false)}>{t("cerrar")}</button>
      </form>
      <p className="text-sm text-tenue empty:hidden" role="status">{leyendo ? t("buscando") : hallados ? t(hallados.length ? "elige" : "nada") : ""}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!!hallados?.length && (
        <>
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {hallados.map((p) => {
              const c = actual(p);
              return (
                <li key={p.nombre}>
                  <label className="flex items-start gap-3 rounded-md p-2 text-sm">
                    <input type="checkbox" className="mt-1" disabled={!cambia(p)} checked={elegidos.has(p.nombre)} onChange={() => setElegidos((s) => { const n = new Set(s); if (!n.delete(p.nombre)) n.add(p.nombre); return n; })} />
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
          {nuevos > caben && <Aviso tipo="error">{t("lleno", { n: caben })}</Aviso>}
          <button type="button" className="boton boton-primario" disabled={!elegidos.size || nuevos > caben} onClick={sumar}>{t("sumar", { n: elegidos.size })}</button>
        </>
      )}
    </div>
  );
}
