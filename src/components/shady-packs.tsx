"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { comandoPack, conectoresPack, elementosPack, esConector, gruposPack, packs, type ElementoPack, type EstadoPacks, type Pack } from "@/lib/shady/packs";
import { pedir, postJson } from "./comun";

const api = "/api/shady/packs";
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const filtros = ["todos", "conectores", "instalados", "seleccion"] as const;
type Filtro = (typeof filtros)[number];

export function VistaPacks() {
  const t = useTranslations("shady.packs");
  const [grupo, setGrupo] = useState<Pack>("video");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [buscar, setBuscar] = useState("");
  const [estado, setEstado] = useState<EstadoPacks>();
  const [elegidos, elegir] = useState<ElementoPack[]>([]);
  const [guardando, guardar] = useState(false);
  const [aviso, avisar] = useState("");
  const [error, fallar] = useState("");
  const [intento, reintentar] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    void pedir<EstadoPacks>(api, { signal: ac.signal }).then(setEstado, (e: Error) => {
      if (!ac.signal.aborted) fallar(e.message);
    });
    return () => ac.abort();
  }, [intento]);

  const instalados = estado?.instalados ?? [];
  const consulta = normal(buscar.trim());
  const explorando = filtro === "todos" && !consulta;
  const disponibles = packs[grupo].filter((id) => !instalados.includes(id));
  const completo = disponibles.every((id) => elegidos.includes(id));
  const externos = elegidos.filter(esConector).length;
  const visibles = (explorando ? packs[grupo] : elementosPack).filter((id) => {
    if (filtro === "conectores" && !esConector(id)) return false;
    if (filtro === "instalados" && !instalados.includes(id)) return false;
    if (filtro === "seleccion" && !elegidos.includes(id)) return false;
    return !consulta || normal(`/${comandoPack(id)} ${t(`items.${id}`)}`).includes(consulta);
  });
  function marcar(ids: ElementoPack[], activo: boolean) {
    avisar("");
    elegir((prev) => activo ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id)));
  }
  async function aplicar(accion: "instalar" | "quitar", ids: ElementoPack[]) {
    guardar(true);
    fallar("");
    avisar("");
    try {
      const datos = await postJson<EstadoPacks>(api, { accion, ids });
      setEstado(datos);
      elegir((prev) => prev.filter((id) => !datos.instalados.includes(id)));
      avisar(t(accion === "instalar" ? "listo" : "quitado"));
      if (accion === "instalar" && filtro === "seleccion") setFiltro("instalados");
    } catch (e) {
      fallar(e instanceof Error ? e.message : String(e));
    } finally { guardar(false); }
  }

  function selectorPacks() {
    return (
      explorando && <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {gruposPack.map((g) => {
          const lista = packs[g];
          const n = lista.filter((id) => instalados.includes(id)).length;
          return <button type="button" key={g} title={t("ayuda")} aria-pressed={grupo === g} onClick={() => setGrupo(g)}
            className={`rounded-xl border px-3 py-2 text-left sm:py-3 transition-colors ${grupo === g ? "border-cyan-400/70 bg-cyan-400/[.08]" : "border-borde bg-panel hover:border-white/30"}`}>
            <span className="block text-sm font-medium">{t(`grupos.${g}`)}</span>
            <span className="mt-1 flex items-center gap-3 text-xs tabular-nums sm:mt-2 text-tenue">
              <span className="h-1 grow overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-emerald-400" style={{ width: `${n / lista.length * 100}%` }} /></span>
              {estado ? `${n} / ${lista.length}` : "…"}
            </span>
          </button>;
        })}
      </div>
    );
  }

  function seleccionGrupo() {
    return (
      explorando && <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t(`grupos.${grupo}`)}</h3>
        {!!disponibles.length && <button type="button" className="boton text-sm" disabled={!estado || guardando}
          onClick={() => marcar(disponibles, !completo)}>{t(completo ? "limpiarPack" : "completo")}</button>}
      </div>
    );
  }

  function listaElementos() {
    return (
      <ul className="grid gap-2 lg:grid-cols-2">
        {visibles.map((id) => {
          const activo = instalados.includes(id);
          const marcado = elegidos.includes(id);
          const nombre = t(`items.${id}`);
          return <li key={id} className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 ${marcado ? "border-cyan-400/60 bg-cyan-400/5" : "border-borde"}`}>
            <label className={`flex min-w-0 flex-1 items-center gap-3 py-3 ${activo ? "" : "cursor-pointer"}`}>
              {activo ? <span className="text-verde" aria-label={t("instalado")}>✓</span> :
                <input type="checkbox" className="size-4 shrink-0 accent-cyan-400" disabled={!estado || guardando} checked={marcado} onChange={(e) => marcar([id], e.target.checked)} />}
              <span className="min-w-0 text-sm">
                <span className="block">{nombre}</span>
                <span className="block break-all text-xs text-tenue">/{comandoPack(id)}</span>
                {esConector(id) && <span className="block break-all text-xs text-cyan-300">{t("conector")} · {new URL(conectoresPack[id]).hostname}</span>}
              </span>
            </label>
            {activo && <button type="button" className="py-2 text-xs text-tenue hover:text-white" aria-label={t("quitarUno", { nombre })} disabled={guardando} onClick={() => void aplicar("quitar", [id])}>{t("quitar")}</button>}
          </li>;
        })}
      </ul>
    );
  }

  function accionesPack() {
    return (
      <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-borde bg-panel p-3 shadow-lg">
        <p role="status" className="mr-auto text-sm">{aviso || (externos ? t("externos", { n: externos }) : t("seleccionados", { n: elegidos.length }))}</p>
        {!!elegidos.length && <button className="text-sm text-tenue hover:text-white" type="button" disabled={guardando} onClick={() => elegir([])}>{t("limpiar")}</button>}
        <button type="button" className="boton boton-primario" disabled={!estado || guardando || !elegidos.length} onClick={() => void aplicar("instalar", elegidos)}>
          {guardando ? t("guardando") : completo && explorando && disponibles.length === elegidos.length && elegidos.length ? t("instalarPack") : t("instalar", { n: elegidos.length })}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 py-2 sm:space-y-5">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">{t("titulo")}</h2>
        <p className="max-w-2xl text-sm text-tenue">{t("intro")}</p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" value={buscar} placeholder={t("buscar")} aria-label={t("buscar")} onChange={(e) => setBuscar(e.target.value)} />
        <div className="grid grid-cols-2 gap-1 max-sm:w-full sm:flex">
          {filtros.map((f) => <button type="button" key={f} aria-pressed={filtro === f} className={`rounded-lg px-3 py-2 text-sm ${filtro === f ? "bg-white/10 text-white" : "text-tenue hover:bg-white/5"}`}
            onClick={() => { setFiltro(f); setBuscar(""); }}>{t(f)}{f === "seleccion" ? ` (${elegidos.length})` : f === "instalados" && estado ? ` (${instalados.length})` : ""}</button>)}
        </div>
      </div>
      {selectorPacks()}
      {!estado && !error && <p role="status">{t("cargando")}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-naranja">{error}
        {!estado && <button type="button" className="boton" onClick={() => { fallar(""); reintentar((i) => i + 1); }}>{t("reintentar")}</button>}
      </div>}
      {seleccionGrupo()}
      {visibles.some(esConector) && <p className="rounded-lg bg-white/5 p-3 text-sm text-tenue">{t("remoto")}</p>}
      {listaElementos()}
      {!visibles.length && estado && <p className="py-6 text-center text-sm text-tenue">{t("vacio")}</p>}
      <p className="text-xs text-tenue">{t("nota")}</p>
      {accionesPack()}
    </div>
  );
}
