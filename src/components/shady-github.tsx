"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { columnas, productos, REPOS, type Columna, type Elemento, type Github, type Producto } from "@/servicios/shady/github";
import { momentoPr, NOMBRES, usePrsEnCurso, VistaPr } from "./shady-pr";

const color: Record<Columna, string> = {
  issue: "bg-sky-400",
  borrador: "bg-slate-400",
  revision: "bg-amber-400",
  fusionado: "bg-violet-400",
  cerrado: "bg-emerald-400",
};
const estados = ["abiertos", "cerrados", "todos"] as const;
const tipos = ["ambos", "issues", "prs"] as const;
const POR_TANDA = 30;
type Estado = typeof estados[number];
type Tipo = typeof tipos[number];

const abierta = (c: Columna) => c !== "fusionado" && c !== "cerrado";
const enEstado = (c: Columna, estado: Estado) => estado === "todos" || abierta(c) === (estado === "abiertos");
const columnaDeTipo = (c: Columna, tipo: Tipo) => tipo === "ambos" || c === "cerrado" || (c === "issue") === (tipo === "issues");

/** Lee GitHub al abrir, cada minuto y al volver a la pestaña. */
function useGithub() {
  const [datos, cambiar] = useState<Github>();
  const [error, fallo] = useState<"error" | "soloPc">();
  const [leyendo, marcar] = useState(false);
  const actual = useRef<AbortController | null>(null);

  const leer = useCallback(async (yaMismo = false) => {
    actual.current?.abort();
    const control = new AbortController();
    actual.current = control;
    marcar(true);
    try {
      const r = await fetch("/api/shady/github" + (yaMismo ? "?ya=1" : ""), { cache: "no-store", signal: control.signal });
      const nuevos = r.ok ? await r.json() as Github : undefined;
      if (control.signal.aborted) return;
      if (nuevos) cambiar(nuevos);
      fallo(nuevos ? undefined : r.status === 403 ? "soloPc" : "error");
    } catch {
      if (!control.signal.aborted) fallo("error");
    } finally {
      if (actual.current === control) marcar(false);
    }
  }, []);
  useEffect(() => {
    const refrescar = () => { if (!document.hidden) void leer(); };
    refrescar();
    const intervalo = setInterval(refrescar, 60000);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      actual.current?.abort();
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [leer]);

  return { datos, error, leyendo, leer };
}

type Tarjeta = { fecha: (ms: number) => string; enCurso: ReturnType<typeof usePrsEnCurso>; abrir: (e: Elemento) => void };

function TarjetaGithub({ e, fecha, enCurso, abrir }: Tarjeta & { e: Elemento }) {
  const tPr = useTranslations("shady.pr.insignias");
  const tarea = enCurso(e);
  const prAbierto = e.pr && abierta(e.columna);
  const contenido = <>
    <span className="block text-xs text-tenue">{NOMBRES[e.producto]} · {e.pr ? "PR" : "Issue"} #{e.numero}{!prAbierto && " ↗"}</span>
    <span className="block text-sm font-medium">{e.titulo}</span>
    <span className="block text-xs text-tenue">{e.autor && `${e.autor} · `}<time dateTime={new Date(e.actualizado).toISOString()}>{fecha(e.actualizado)}</time></span>
    {tarea && abierta(e.columna) && <span className="pastilla-sutil mt-1 inline-block text-xs">{tPr(momentoPr(tarea))}</span>}
  </>;
  const clase = "tarjeta mt-3 block w-full space-y-1 break-words p-3 text-left";
  // Un PR abierto se termina desde aquí; lo demás se mira en GitHub.
  return prAbierto
    ? <button type="button" className={`${clase} hover:bg-current/5`} onClick={() => { abrir(e); window.scrollTo({ top: 0 }); }}>{contenido}</button>
    : <a href={`https://github.com/${REPOS[e.producto]}/${e.pr ? "pull" : "issues"}/${e.numero}`} target="_blank" rel="noopener noreferrer" className={`${clase} hover:underline`}>{contenido}</a>;
}

function ColumnaGithub({ c, grupo, cuantos, verMas, ...tarjeta }: Tarjeta & { c: Columna; grupo: Elemento[]; cuantos: number; verMas: () => void }) {
  const t = useTranslations("shady.entregas.github");
  return <section className="min-w-0 rounded-xl border border-current/10 bg-current/[.02] p-3">
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      <span className={"size-2 rounded-full " + color[c]} />{t(`columnas.${c}`)}
      <span className="ml-auto rounded-full bg-current/5 px-2 text-xs tabular-nums">{grupo.length}</span>
    </h3>
    {!grupo.length && <p className="mt-3 text-xs text-tenue">{t("nada")}</p>}
    {grupo.slice(0, cuantos).map((e) => <TarjetaGithub key={`${e.producto}-${e.numero}`} e={e} {...tarjeta} />)}
    {grupo.length > cuantos && <button type="button" className="boton mt-3 w-full" onClick={verMas}>{t("verMas", { n: grupo.length - cuantos })}</button>}
  </section>;
}

export function VistaGithub() {
  const t = useTranslations("shady.entregas.github");
  const idioma = useLocale();
  const { datos, error, leyendo, leer } = useGithub();
  const [producto, elegir] = useState<Producto | "todos">("todos");
  const [estado, filtrarEstado] = useState<Estado>("abiertos");
  const [tipo, filtrarTipo] = useState<Tipo>("ambos");
  const [consulta, buscar] = useState("");
  const [tandas, ampliar] = useState<Partial<Record<Columna, number>>>({});
  const [abierto, abrir] = useState<Elemento>();
  const enCurso = usePrsEnCurso(!abierto);

  const fecha = (ms: number) => new Date(ms).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" });
  const texto = consulta.trim().toLowerCase();
  // Los números de cada producto respetan los demás filtros.
  const filtrados = (datos?.elementos ?? []).filter((e) =>
    enEstado(e.columna, estado) &&
    (tipo === "ambos" || e.pr === (tipo === "prs")) &&
    `#${e.numero} ${e.titulo}`.toLowerCase().includes(texto));
  const elegidos = filtrados.filter((e) => producto === "todos" || e.producto === producto);
  const visibles = columnas.filter((c) => enEstado(c, estado) && columnaDeTipo(c, tipo));

  if (abierto) return <VistaPr elemento={abierto} tareaInicial={enCurso(abierto)?.id} volver={() => { abrir(undefined); void leer(true); }} />;

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="status" className="text-sm text-tenue">
        {error ? <p className="text-rose-400">{t(error)}</p> : !datos ? <p>{t("cargando")}</p> : null}
        {datos && <p>{t("ultima", { fecha: fecha(datos.consultado) })}</p>}
        {!!datos?.fallos.length && <p className="text-amber-400">{t("fallos", { productos: datos.fallos.map((p) => NOMBRES[p]).join(", ") })}</p>}
      </div>
      <button className="boton px-3 py-2 text-sm" type="button" disabled={leyendo} onClick={() => void leer(true)}>{t("actualizar")}</button>
    </div>
    {datos && <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("producto")}>
        {(["todos", ...productos] as const).map((p) => <button key={p} type="button" className="opcion" aria-pressed={producto === p} onClick={() => { elegir(p); ampliar({}); }}>
          {p === "todos" ? t("general") : NOMBRES[p]}
          <span className="text-xs tabular-nums text-tenue">{p === "todos" ? filtrados.length : filtrados.filter((e) => e.producto === p).length}</span>
        </button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <input className="min-w-48 flex-1 rounded-lg border border-current/15 bg-transparent px-3 py-2 text-sm" type="search" placeholder={t("buscar")} aria-label={t("buscar")} value={consulta} onChange={(e) => buscar(e.target.value)} />
        <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" aria-label={t("tipo")} value={tipo} onChange={(e) => filtrarTipo(e.target.value as Tipo)}>
          {tipos.map((x) => <option key={x} value={x}>{t(`tipos.${x}`)}</option>)}
        </select>
        <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" aria-label={t("estado")} value={estado} onChange={(e) => filtrarEstado(e.target.value as Estado)}>
          {estados.map((x) => <option key={x} value={x}>{t(`estados.${x}`)}</option>)}
        </select>
      </div>
      <div className="grid items-start gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))" }}>
        {visibles.map((c) => {
          const cuantos = tandas[c] ?? POR_TANDA;
          return <ColumnaGithub key={c} c={c} grupo={elegidos.filter((e) => e.columna === c)} cuantos={cuantos} fecha={fecha} enCurso={enCurso} abrir={abrir}
            verMas={() => ampliar({ ...tandas, [c]: cuantos + POR_TANDA })} />;
        })}
      </div>
    </>}
  </>;
}
