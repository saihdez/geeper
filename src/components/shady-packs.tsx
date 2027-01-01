"use client";
import { useEffect, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CATEGORIAS, type Categoria } from "@/servicios/shady/categorias";
import { instalada, type EstadoPacks } from "@/servicios/shady/packs";
import { pedir, postJson } from "./comun";

const api = "/api/shady/packs";
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const filtros = ["todos", "conectores", "instalados", "seleccion"] as const;
type Filtro = (typeof filtros)[number];

type Skill = EstadoPacks["skills"][number];
type Conector = EstadoPacks["conectores"][number];

function pasaFiltro(s: Skill, filtro: Filtro, elegidos: string[], consulta: string): boolean {
  if (filtro === "conectores") return false;
  if (filtro === "instalados" && !instalada(s)) return false;
  if (filtro === "seleccion" && !elegidos.includes(s.nombre)) return false;
  return !consulta || normal([`/${s.nombre}`, s.resumen, s.descripcion, s.origen, ...s.de].join(" ")).includes(consulta);
}

/** Lo que se ve según el filtro, la búsqueda, el pack abierto y lo marcado (sin estado de React). */
export function vistaPacks(estado: EstadoPacks | undefined, { filtro, buscar, grupo, elegidos }: { filtro: Filtro; buscar: string; grupo: Categoria; elegidos: string[] }) {
  const skills = estado?.skills ?? [];
  const consulta = normal(buscar.trim());
  const explorando = filtro === "todos" && !consulta;
  const grupos = CATEGORIAS.map((g) => {
    const lista = skills.filter((s) => s.categoria === g);
    return { g, lista, n: lista.filter(instalada).length };
  }).filter(({ lista }) => lista.length);
  const delGrupo = grupos.find(({ g }) => grupo === g)?.lista ?? [];
  const disponibles = delGrupo.filter((s) => !s.elegida && (s.origen || s.de.length)).map((s) => s.nombre);
  const conexiones: Conector[] = estado?.conectores ?? [];
  return {
    explorando, grupos, disponibles, conexiones,
    instalados: skills.filter(instalada),
    completo: disponibles.every((id) => elegidos.includes(id)),
    parcial: delGrupo.some((s) => !s.origen && !s.de.length),
    instalar: skills.some((s) => elegidos.includes(s.nombre) && !s.de.length),
    conectores: conexiones.filter((c) => normal([c.nombre, ...c.de].join(" ")).includes(consulta)),
    visibles: (explorando ? delGrupo : skills).filter((s) => pasaFiltro(s, filtro, elegidos, consulta)),
  };
}

/** «(3)» junto a cada filtro: lo marcado, los conectores en uso o lo instalado (cuando ya cargó). */
function cuentaFiltro(f: Filtro, estado: EstadoPacks | undefined, v: ReturnType<typeof vistaPacks>, elegidos: string[]): string {
  if (f === "seleccion") return ` (${elegidos.length})`;
  if (!estado) return "";
  if (f === "conectores") return ` (${v.conexiones.filter((c) => c.de.length).length})`;
  return f === "instalados" ? ` (${v.instalados.length})` : "";
}

/** Cómo se ve un skill en la lista: si se puede marcar, qué texto lleva y de dónde viene. */
function presentarSkill(s: Skill, idioma: string, t: (k: "desfijar" | "quitar" | "externa") => string) {
  const local = !!s.de.length;
  const externa = !local && !s.origen;
  return {
    local, externa,
    descripcion: (idioma === "es" && s.resumen) || s.descripcion || s.resumen,
    quitar: local ? t("desfijar") : t("quitar"),
    origen: local ? "✓ " + s.de.join(" · ") : s.elegida ? "✓ ShadyAI" : s.origen ?? t("externa"),
  };
}

/** Una guía propia: la persona dice qué entrega y qué quiere recibir; ShadyAI la arma y la prueba. */
function CrearGuia({ crear }: { crear: (pedido: string) => void }) {
  const t = useTranslations("shady.packs.propia");
  const [que, setQue] = useState("");
  const id = useId();
  return (
    <form className="tarjeta space-y-2 p-4" onSubmit={(e) => { e.preventDefault(); if (que.trim()) crear(t("pedido", { que: que.trim() })); }}>
      <label htmlFor={id} className="font-medium">{t("titulo")}</label>
      <p id={`${id}-ayuda`} className="text-sm text-tenue">{t("ayuda")}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input id={id} aria-describedby={`${id}-ayuda`} className="campo min-w-0 flex-1" maxLength={300} placeholder={t("ejemplo")} value={que} onChange={(e) => setQue(e.target.value)} />
        <button type="submit" className="boton" disabled={!que.trim()}>{t("crear")}</button>
      </div>
    </form>
  );
}

/** `crearGuia`: sólo sentado en la PC, porque la guía se guarda en ella. */
export function VistaPacks({ crearGuia }: { crearGuia?: (pedido: string) => void }) {
  const t = useTranslations("shady.packs");
  const idioma = useLocale();
  const plugins = useTranslations("shady.plugins");
  const [grupo, setGrupo] = useState<Categoria>("video");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [buscar, setBuscar] = useState("");
  const [estado, setEstado] = useState<EstadoPacks>();
  const [elegidos, elegir] = useState<string[]>([]);
  const [guardando, guardar] = useState(false);
  const [aviso, avisar] = useState("");
  const [error, fallar] = useState("");
  const [intento, reintentar] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    void pedir<EstadoPacks>(api, { signal: ac.signal }).then((datos) => {
      if (ac.signal.aborted) return;
      if (datos.skills && datos.conectores) setEstado(datos);
      else fallar(t("version"));
    }, (e: Error) => {
      if (!ac.signal.aborted) fallar(e.message);
    });
    return () => ac.abort();
  }, [intento, t]);

  const v = vistaPacks(estado, { filtro, buscar, grupo, elegidos });
  const { explorando, grupos, disponibles, completo, parcial, instalar, conectores, visibles } = v;
  function marcar(ids: string[], activo: boolean) {
    avisar("");
    elegir((prev) => activo ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id)));
  }
  async function aplicar(accion: "instalar" | "quitar", ids: string[]) {
    guardar(true);
    fallar("");
    avisar("");
    try {
      const datos = await postJson<EstadoPacks>(api, { accion, ids });
      setEstado(datos);
      elegir((prev) => prev.filter((id) => !ids.includes(id)));
      avisar(t(accion === "instalar" ? "listo" : "quitado"));
      if (accion === "instalar" && filtro === "seleccion") setFiltro("instalados");
    } catch (e) {
      fallar(e instanceof Error ? e.message : String(e));
    } finally { guardar(false); }
  }

  function selectorMovil() {
    return (
      explorando && estado && <select className="campo w-full sm:hidden" aria-label={t("titulo")} value={grupo} onChange={(e) => setGrupo(e.target.value as Categoria)}>
        {grupos.map(({ g, lista, n }) => <option key={g} value={g}>{plugins(`categorias.${g}`)} · {n}/{lista.length}</option>)}
      </select>
    );
  }

  function selectorPacks() {
    return (
      explorando && <div className="hidden grid-cols-3 gap-2 sm:grid lg:grid-cols-4">
        {grupos.map(({ g, lista, n }) => {
          return <button type="button" key={g} title={t("resumen", { n, total: lista.length })} aria-pressed={grupo === g} onClick={() => setGrupo(g)}
            className={`rounded-xl border px-3 py-2 text-left transition-colors ${grupo === g ? "border-cyan-400/70 bg-cyan-400/[.08]" : "border-borde bg-panel hover:border-white/30"}`}>
            <span className="block text-sm font-medium">{plugins(`categorias.${g}`)}</span>
            <span className="mt-1 flex items-center gap-3 text-xs tabular-nums text-tenue">
              <span className="h-1 grow overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-emerald-400" style={{ width: `${n / lista.length * 100}%` }} /></span>
              {n} / {lista.length}
            </span>
          </button>;
        })}
      </div>
    );
  }

  function seleccionGrupo() {
    return (
      explorando && estado && <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{plugins(`categorias.${grupo}`)}</h3>
        {!!disponibles.length && <button type="button" className="boton text-sm" disabled={!estado || guardando}
          onClick={() => marcar(disponibles, !completo)}>{completo ? t("limpiarPack") : parcial ? t("parcial", { n: disponibles.length }) : t("completo")}</button>}
      </div>
    );
  }

  function listaElementos() {
    return (
      <ul className="grid gap-2 lg:grid-cols-2">
        {filtro === "conectores" && conectores.map(({ nombre, de }) =>
          <li key={nombre} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borde p-3 text-sm">
            <span className="break-all">{nombre}</span>
            <span className={de.length ? "text-verde" : "text-tenue"}>{de.length ? "✓ " + de.join(" · ") : t("pendiente")}</span>
          </li>)}
        {visibles.map((s) => {
          const id = s.nombre;
          const marcado = elegidos.includes(id);
          const { externa, descripcion, quitar, origen } = presentarSkill(s, idioma, t);
          return <li key={id} className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 ${marcado ? "border-cyan-400/60 bg-cyan-400/5" : "border-borde"}`}>
            <label className={`flex min-w-0 flex-1 items-center gap-3 py-3 ${s.elegida || externa ? "" : "cursor-pointer"}`}>
              {s.elegida ? <span className="text-cyan-300">★</span> :
                <input type="checkbox" className="size-4 shrink-0 accent-cyan-400" disabled={externa || guardando} checked={marcado} onChange={(e) => marcar([id], e.target.checked)} />}
              <span className="min-w-0 space-y-1 text-sm">
                <span className="block break-all font-medium">/{id}</span>
                {descripcion && <span className="line-clamp-2 break-words text-xs text-tenue" title={descripcion}>{descripcion}</span>}
                <span className={`block break-words text-xs ${instalada(s) ? "text-verde" : "text-tenue"}`}>
                  {origen}
                </span>
              </span>
            </label>
            {s.elegida && <button type="button" className="py-2 text-xs text-tenue hover:text-white" aria-label={`${quitar} /${id}`} disabled={guardando} onClick={() => void aplicar("quitar", [id])}>{quitar}</button>}
          </li>;
        })}
      </ul>
    );
  }

  function accionesPack() {
    return (
      filtro !== "conectores" && (
        <div className="sobre-musica sticky bottom-2 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-borde bg-panel p-3 shadow-lg">
          <p role="status" className="mr-auto text-sm">{aviso || t("seleccionados", { n: elegidos.length })}</p>
          {!!elegidos.length && <button className="text-sm text-tenue hover:text-white" type="button" disabled={guardando} onClick={() => elegir([])}>{t("limpiar")}</button>}
          <button type="button" className="boton boton-primario" disabled={!estado || guardando || !elegidos.length} onClick={() => void aplicar("instalar", elegidos)}>
            {guardando ? t("guardando") : t(instalar ? "instalar" : "destacar", { n: elegidos.length })}
          </button>
        </div>)
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 py-2 sm:space-y-5">
      <header className="space-y-1">
        <button type="button" className="float-right p-2 text-sm text-cyan-300" disabled={guardando} onClick={() => {
          setEstado(undefined); fallar(""); avisar(""); elegir([]); reintentar((i) => i + 1);
        }}>{t("actualizar")}</button>
        <h2 className="text-2xl font-semibold tracking-tight">{t("titulo")}</h2>
        <p className="max-w-2xl text-sm text-tenue">{t("intro")}</p>
      </header>
      {crearGuia && <CrearGuia crear={crearGuia} />}
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" value={buscar} placeholder={t("buscar")} aria-label={t("buscar")} onChange={(e) => setBuscar(e.target.value)} />
        <div className="grid grid-cols-2 gap-1 max-sm:w-full sm:flex">
          {filtros.map((f) => <button type="button" key={f} aria-pressed={filtro === f} className={`rounded-lg px-3 py-2 text-sm ${filtro === f ? "bg-white/10 text-white" : "text-tenue hover:bg-white/5"}`}
            onClick={() => { setFiltro(f); setBuscar(""); }}>{t(f)}{cuentaFiltro(f, estado, v, elegidos)}</button>)}
        </div>
      </div>
      {selectorMovil()}
      {selectorPacks()}
      {!estado && !error && <p role="status">{t("cargando")}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-naranja">{error}
        {!estado && <button type="button" className="boton" onClick={() => { fallar(""); reintentar((i) => i + 1); }}>{t("reintentar")}</button>}
      </div>}
      {seleccionGrupo()}
      {filtro === "conectores" && <p className="rounded-lg bg-white/5 p-3 text-sm text-tenue">{t("remoto")}</p>}
      {listaElementos()}
      {!(filtro === "conectores" ? conectores : visibles).length && estado && <p className="py-6 text-center text-sm text-tenue">{t("vacio")}</p>}
      {filtro !== "conectores" && <p className="text-xs text-tenue">{t("nota")}</p>}
      {accionesPack()}
    </div>
  );
}
