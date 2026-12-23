"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Conector } from "@/servicios/shady/complementos";
import { agruparConectores } from "@/servicios/shady/conectores";
import { CategoriaPlugin, ConPista } from "./shady-categoria";
import { postJson } from "./comun";

export function ListaConectores({ datos, buscar, alCambiar }: {
  datos: Conector[]; buscar: string; alCambiar: (lista: Conector[]) => void;
}) {
  const t = useTranslations("shady.plugins");
  const [agregar, mostrar] = useState(false);
  const [ocupado, trabajar] = useState(false);
  const [aviso, avisar] = useState("");
  const { activos, pendientes } = agruparConectores(datos, buscar);
  const pistas = useTranslations("shady.plugins.pistas");
  function pista(nombre: string, categoria: (typeof activos.grupos)[number]["categoria"]) {
    const clave = nombre.replace(/^plugin:[^:]+:/, "").toLowerCase().replace(/[ _]+/g, "-") as Parameters<typeof pistas>[0];
    return pistas(/^[a-z0-9-]+$/.test(clave) && pistas.has(clave) ? clave : categoria);
  }
  const vista = agregar ? pendientes : activos;
  async function comprobar(c?: Conector & { titulo: string }) {
    if (ocupado) return;
    trabajar(true);
    avisar(c ? t("autorizar", { nombre: c.titulo }) : t("revisando"));
    try {
      const r = await postJson<{ autorizado: boolean; conectores: Conector[] }>("/api/shady/complementos/conectar",
        c ? { accion: "conectar", id: c.id, de: c.de } : { accion: "actualizar" });
      alCambiar(r.conectores);
      if (!c) avisar("");
      else if (r.conectores.some(x => x.id === c.id && x.de === c.de && x.conectado === true)) {
        mostrar(false);
        avisar(t("listo", { nombre: c.titulo }));
      } else avisar(t(r.autorizado ? "autorizado" : "revisarConexion", { nombre: c.titulo, de: c.de }));
    } catch { avisar(t("errorConexion")); }
    finally { trabajar(false); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{t(agregar ? "porConectar" : "conectores")} <span className="font-normal text-tenue">· {vista.total}</span></h3>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={ocupado} className="py-2 text-xs text-tenue hover:underline" onClick={() => void comprobar()}>{t("actualizarConexion")}</button>
        <button type="button" className="rounded-lg border border-borde px-3 py-2 text-sm font-medium text-cyan-300 hover:bg-white/5" onClick={() => { mostrar(!agregar); if (!ocupado) avisar(""); }}>
          {agregar ? "← " + t("verActivos") + " (" + activos.total + ")" : "+ " + t("agregar") + " (" + pendientes.total + ")"}
        </button>
      </div>
    </div>
    {aviso && <p role="status" className="rounded-lg bg-white/5 p-3 text-sm">{aviso}</p>}
    {agregar && <p className="text-xs text-tenue">{t("guiaConexion")}</p>}
    {!vista.total && <p className="text-sm text-tenue">{t(buscar ? "sinConectoresNombre" : agregar ? "sinPendientes" : "sinActivos")}</p>}
    <div className="divide-y divide-white/[.06] border-y border-white/[.06]">
      {vista.grupos.map(({ categoria, elementos }) => <CategoriaPlugin key={categoria + agregar + buscar} abierta
        titulo={t(`grupo.${categoria}`)} cantidad={elementos.length} pista={t(`pistas.${categoria}`)}>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {elementos.map(c => <li key={c.de + ":" + c.id} className="flex min-w-0 items-center gap-3 border-b border-white/[.06] py-1.5">
            <ConPista texto={pista(c.nombre, categoria)}>
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.06] text-sm font-semibold">{c.titulo.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{c.titulo}</span>
                <span className="block text-xs text-tenue">{c.de}{c.nombre.startsWith("plugin:") && " · " + c.nombre.split(":")[1]}{agregar && " · " + t(c.conectado === null ? "sinVerificar" : "noConecta")}</span>
              </span>
            </ConPista>
            {agregar ? <button type="button" disabled={ocupado} onClick={() => void comprobar(c)}
              aria-label={t("conectarNombre", { nombre: c.titulo, de: c.de })} title={t("conectarNombre", { nombre: c.titulo, de: c.de })}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-borde text-xl text-cyan-300 hover:bg-white/10 disabled:opacity-50">+</button>
              : <span className="text-xs text-verde">{t("conectado")}</span>}
          </li>)}
        </ul>
      </CategoriaPlugin>)}
    </div>
  </section>;
}
