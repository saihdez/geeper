"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { columnaFlujo, flujo, mover, noConviene, siguiente, type ColumnaFlujo, type Movimiento } from "@/servicios/shady/flujo-prs";
import type { Columna, Elemento, Github, Producto, RepoSeguido } from "@/servicios/shady/github";
import { nombreDeProducto } from "@/lib/productos";
import { momentoPr } from "@/servicios/shady/prs";
import { LoteDePrs, useLote } from "./shady-lote";
import { usePrsEnCurso, VistaPr } from "./shady-pr";

const color: Record<ColumnaFlujo, string> = {
  issue: "bg-sky-400",
  revisar: "bg-slate-400",
  plan: "bg-indigo-400",
  cola: "bg-slate-400",
  trabajo: "bg-sky-400",
  listo: "bg-emerald-400",
  integrando: "bg-violet-400",
  atencion: "bg-rose-400",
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
const columnaVisible = (c: ColumnaFlujo, estado: Estado, tipo: Tipo) =>
  c === "cerrado" ? estado !== "abiertos" : c === "fusionado" ? estado !== "abiertos" && tipo !== "issues"
    : estado !== "cerrados" && (tipo === "ambos" || (c === "issue") === (tipo === "issues"));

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

type EnTablero = { e: Elemento; c: ColumnaFlujo };
type Tarjeta = {
  nombre: (p: Producto) => string;
  fecha: (ms: number) => string; enCurso: ReturnType<typeof usePrsEnCurso>; abrir: (e: Elemento) => void;
  hacer: (e: Elemento, que: Movimiento) => void; enviando: boolean; arrastrar: (x: EnTablero | null) => void;
};

function TarjetaGithub({ e, c, nombre, fecha, enCurso, abrir, hacer, enviando, arrastrar }: Tarjeta & EnTablero) {
  const t = useTranslations("shady.entregas.github");
  const tPr = useTranslations("shady.pr.insignias");
  const tLote = useTranslations("shady.lote");
  const tarea = enCurso(e);
  const prAbierto = e.pr && abierta(e.columna);
  const descartado = noConviene(tarea);
  const paso = descartado ? "cerrar" : siguiente[c];
  const contenido = <>
    <span className="block text-xs text-tenue">{nombre(e.producto)} · {e.pr ? "PR" : "Issue"} #{e.numero}{prAbierto ? e.columna === "borrador" && ` · ${t("borrador")}` : " ↗"}</span>
    <span className="block text-sm font-medium">{e.titulo}</span>
    <span className="block text-xs text-tenue">{e.autor && `${e.autor} · `}<time dateTime={new Date(e.actualizado).toISOString()}>{fecha(e.actualizado)}</time></span>
    {tarea && prAbierto && <span className="pastilla-sutil mt-1 inline-block text-xs">{descartado ? tLote("como.noConviene") : tPr(momentoPr(tarea))}</span>}
  </>;
  const clase = "block w-full space-y-1 text-left";
  if (!prAbierto) return <a href={`https://github.com/${e.repo}/${e.pr ? "pull" : "issues"}/${e.numero}`} target="_blank" rel="noopener noreferrer" className={`tarjeta mt-3 break-words p-3 ${clase} hover:underline`}>{contenido}</a>;
  // Un PR abierto se termina desde aquí: abrirlo, moverlo a otra columna o usar el botón del paso siguiente.
  return <article className={`tarjeta mt-3 space-y-2 break-words p-3 ${paso && !descartado ? "cursor-grab" : ""}`} draggable={!!paso && !descartado}
    onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", `#${e.numero}`); arrastrar({ e, c }); }} onDragEnd={() => arrastrar(null)}>
    <button type="button" className={`${clase} cursor-pointer hover:underline`} onClick={() => { abrir(e); window.scrollTo({ top: 0 }); }}>{contenido}</button>
    {paso && paso !== "planear" && <button type="button" className="boton w-full px-2 py-1 text-xs" disabled={enviando} onClick={() => hacer(e, paso)}>{tLote(`mover.${paso}`)}</button>}
  </article>;
}

function ColumnaGithub({ c, grupo, cuantos, verMas, arrastrado, ...tarjeta }: Tarjeta & { c: ColumnaFlujo; grupo: Elemento[]; cuantos: number; verMas: () => void; arrastrado: EnTablero | null }) {
  const t = useTranslations("shady.entregas.github");
  const destino = arrastrado && mover(arrastrado.c, c);
  return <section className={`flex max-h-[75dvh] min-w-0 flex-col rounded-xl border p-3 ${destino ? "border-sky-400 bg-sky-400/10" : "border-current/10 bg-current/[.02]"}`}
    onDragOver={(ev) => { if (destino) ev.preventDefault(); }}
    onDrop={(ev) => { ev.preventDefault(); if (arrastrado && destino) tarjeta.hacer(arrastrado.e, destino); tarjeta.arrastrar(null); }}>
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      <span className={"size-2 shrink-0 rounded-full " + color[c]} />{t(`columnas.${c}`)}
      <span className="ml-auto rounded-full bg-current/5 px-2 text-xs tabular-nums">{grupo.length}</span>
    </h3>
    <div className="min-h-16 overflow-y-auto overscroll-y-contain">
      {!grupo.length && <p className="mt-3 text-xs text-tenue">{t("nada")}</p>}
      {grupo.slice(0, cuantos).map((e) => <TarjetaGithub key={`${e.producto}-${e.numero}`} e={e} c={c} {...tarjeta} />)}
      {grupo.length > cuantos && <button type="button" className="boton mt-3 w-full" onClick={verMas}>{t("verMas", { n: grupo.length - cuantos })}</button>}
    </div>
  </section>;
}

export function VistaGithub() {
  const t = useTranslations("shady.entregas.github");
  const idioma = useLocale();
  const { datos, error, leyendo, leer } = useGithub();
  const [producto, elegir] = useState<Producto>("todos");
  const [estado, filtrarEstado] = useState<Estado>("abiertos");
  const [tipo, filtrarTipo] = useState<Tipo>("ambos");
  const [consulta, buscar] = useState("");
  const [tandas, ampliar] = useState<Partial<Record<ColumnaFlujo, number>>>({});
  const [abierto, abrir] = useState<Elemento>();
  const enCurso = usePrsEnCurso(!abierto);
  const control = useLote();
  const [arrastrado, arrastrar] = useState<EnTablero | null>(null);

  const fecha = (ms: number) => new Date(ms).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" });
  const productos: RepoSeguido[] = datos?.productos ?? [];
  const nombre = (p: Producto) => productos.find((x) => x.producto === p)?.nombre ?? nombreDeProducto(p);
  const texto = consulta.trim().toLowerCase();
  // Los números de cada producto respetan los demás filtros.
  const filtrados = (datos?.elementos ?? []).filter((e) =>
    enEstado(e.columna, estado) &&
    (tipo === "ambos" || e.pr === (tipo === "prs")) &&
    `#${e.numero} ${e.titulo}`.toLowerCase().includes(texto));
  const elegidos = filtrados.filter((e) => producto === "todos" || e.producto === producto);
  const enTablero = elegidos.map((e): EnTablero => ({ e, c: columnaFlujo(e, enCurso(e), control.lote) }));
  const de = (...cs: ColumnaFlujo[]) => enTablero.filter((x) => cs.includes(x.c)).map((x) => x.e);
  // Sin issues abiertos, su columna sólo quita lugar.
  const visibles = flujo.filter((c) => columnaVisible(c, estado, tipo) && (c !== "issue" || tipo === "issues" || de(c).length > 0));
  function hacer(e: Elemento, que: Movimiento) {
    const pr = { producto: e.producto, numero: e.numero };
    if (que === "cancelar") void control.mandar(`/api/shady/tareas/${enCurso(e)?.id}/detener`, {});
    else if (que === "quitar") void control.mandar("/api/shady/prs/lote/quitar", pr);
    else void control.mandar("/api/shady/prs/lote", { prs: [pr], modo: que });
  }

  if (abierto) return <VistaPr elemento={{ ...abierto, nombre: nombre(abierto.producto) }} tareaInicial={enCurso(abierto)?.id} volver={() => { abrir(undefined); void leer(true); }} />;

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="status" className="text-sm text-tenue">
        {error ? <p className="text-rose-400">{t(error)}</p> : !datos ? <p>{t("cargando")}</p> : null}
        {datos && <p>{t("ultima", { fecha: fecha(datos.consultado) })}</p>}
        {!!datos?.fallos.length && <p className="text-amber-400">{t("fallos", { productos: datos.fallos.map(nombre).join(", ") })}</p>}
      </div>
      <button className="boton px-3 py-2 text-sm" type="button" disabled={leyendo} onClick={() => void leer(true)}>{t("actualizar")}</button>
    </div>
    {datos && !productos.length && <p className="tarjeta max-w-3xl p-4 text-sm">{t("sinRepos")}</p>}
    {datos && productos.length > 0 && <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("producto")}>
        {["todos", ...productos.map((p) => p.producto)].map((p) => <button key={p} type="button" className="opcion" aria-pressed={producto === p} onClick={() => { elegir(p); ampliar({}); }}>
          {p === "todos" ? t("general") : nombre(p)}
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
      <LoteDePrs productos={productos} control={control} grupos={{ terminar: de("revisar", "plan", "atencion").filter((e) => !noConviene(enCurso(e))), integrar: de("listo") }} cierra={de("atencion").filter((e) => noConviene(enCurso(e)))} />
      {estado !== "cerrados" && tipo !== "issues" && <p className="text-sm text-tenue">{t("arrastra")}</p>}
      <div className="grid grid-flow-col items-start gap-3 overflow-x-auto pb-2" style={{ gridAutoColumns: "minmax(11.5rem, 1fr)" }}>
        {visibles.map((c) => {
          const cuantos = tandas[c] ?? POR_TANDA;
          return <ColumnaGithub key={c} c={c} grupo={de(c)} cuantos={cuantos} nombre={nombre} fecha={fecha} enCurso={enCurso} abrir={abrir}
            hacer={hacer} enviando={control.enviando} arrastrado={arrastrado} arrastrar={arrastrar}
            verMas={() => ampliar({ ...tandas, [c]: cuantos + POR_TANDA })} />;
        })}
      </div>
    </>}
  </>;
}
