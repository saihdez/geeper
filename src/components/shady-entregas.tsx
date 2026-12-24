"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { VistaGithub } from "./shady-github";
import { fases, type Tablero, type Fase } from "@/servicios/shady/entregas";

const color = {
  pendiente: "bg-indigo-400",
  cola: "bg-slate-400",
  desarrollo: "bg-sky-400",
  pruebas: "bg-amber-400",
  publicacion: "bg-violet-400",
  bloqueada: "bg-rose-400",
  cerrada: "bg-emerald-400",
};

const pestanas = ["repos", "planes"] as const;

export function VistaEntregas() {
  const t = useTranslations("shady.entregas");
  const [pestana, abrir] = useState<typeof pestanas[number]>("repos");
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <h2 className="text-xl font-semibold">{t("titulo")}</h2>
        <p className="mt-1 text-sm text-tenue">{t(pestana === "repos" ? "github.ayuda" : "ayuda")}</p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("titulo")}>
        {pestanas.map(p => <button key={p} type="button" className="opcion" aria-pressed={pestana === p} onClick={() => abrir(p)}>{t(`pestanas.${p}`)}</button>)}
      </div>
      {pestana === "repos" ? <VistaGithub /> : <VistaPlanes />}
    </div>
  );
}

function VistaPlanes() {
  const t = useTranslations("shady.entregas");
  const idioma = useLocale();
  const [datos, cambiar] = useState<Tablero | null>();
  const [error, fallo] = useState(false);
  const [confirmado, confirmar] = useState<number>();
  const [consulta, buscar] = useState("");
  const [filtro, filtrar] = useState<Fase | "todas">("todas");
  const [ahora, reloj] = useState(0);
  const actual = useRef<AbortController | null>(null);
  const leer = useCallback(async () => {
    actual.current?.abort();
    const control = new AbortController();
    actual.current = control;
    try {
      const r = await fetch("/api/opiniones/tablero", { cache: "no-store", signal: control.signal });
      if (!r.ok) throw Error();
      const tablero = await r.json();
      if (!control.signal.aborted) {
        cambiar(tablero);
        fallo(false);
        reloj(Date.now());
      }
    } catch {
      if (!control.signal.aborted) fallo(true);
    }
  }, []);
  useEffect(() => {
    const refrescar = () => { if (!document.hidden) void leer(); };
    refrescar();
    const intervalo = setInterval(refrescar, 10000);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      actual.current?.abort();
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [leer]);

  const fecha = (ms: number) => new Date(ms).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" });
  const tickets = (datos?.tickets ?? []).filter(i => ("#" + i.numero + " " + i.titulo).toLowerCase().includes(consulta.trim().toLowerCase()))
    .sort((a,b) => b.actualizado - a.actualizado);
  const visibles = fases.filter(f => filtro === "todas" || filtro === f);
  return (
    <>
      <button className="boton self-end px-3 py-2 text-sm" type="button" onClick={() => void leer()}>{t("actualizar")}</button>
      <div role="status" className="text-sm">
        {confirmado && <p className="text-emerald-400">{t("enviado", { numero: confirmado })}</p>}
        {error ? <p className="text-rose-400">{t("error")}</p> : datos === undefined ? t("cargando") : datos === null ? t("sinAgente") : null}
        {datos && <p className={ahora - datos.sincronizado > 30 * 60000 ? "text-amber-400" : "text-tenue"}>
          {t("ultima", {fecha: fecha(datos.sincronizado)})}
          {ahora - datos.sincronizado > 30 * 60000 && " · " + t("atrasado")}
        </p>}
      </div>
      {datos && <>
        <div className="flex flex-wrap gap-2">
          <input className="min-w-0 flex-1 rounded-lg border border-current/15 bg-transparent px-3 py-2 text-sm" type="search" placeholder={t("buscar")} aria-label={t("buscar")} value={consulta} onChange={e => buscar(e.target.value)} />
          <select className="rounded-lg border border-current/15 bg-fondo px-3 text-sm" aria-label={t("estado")} value={filtro} onChange={e => filtrar(e.target.value as typeof filtro)}>
            <option value="todas">{t("todas")}</option>
            {fases.map(f => <option key={f} value={f}>{t(f)}</option>)}
          </select>
        </div>
        {!tickets.some(i => visibles.includes(i.fase)) ? <p className="tarjeta p-5 text-sm text-tenue">{t(datos.tickets.length ? "sinResultados" : "vacio")}</p> :
          <div className="grid grid-flow-col items-start gap-3 overflow-x-auto pb-2" style={{ gridAutoColumns: "minmax(11.5rem, 1fr)" }}>
            {visibles.map(f => {
              const grupo = tickets.filter(i => i.fase === f);
              return <section key={f} className="min-w-0 rounded-xl border border-current/10 bg-current/[.02] p-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <span className={"size-2 rounded-full " + color[f]} />{t(f)}
                  <span className="ml-auto rounded-full bg-current/5 px-2 text-xs tabular-nums">{grupo.length}</span>
                </h3>
                {!grupo.length && <p className="mt-3 text-xs text-tenue">{t("sinTickets")}</p>}
                {grupo.map(i => <article key={i.numero} className="tarjeta mt-3 space-y-2 p-3">
                  <a href={`https://github.com/saihdez/geeper/issues/${i.numero}`} target="_blank" rel="noopener noreferrer" className="block break-words text-sm font-medium hover:underline">
                    <span className="mb-1 block text-xs text-tenue">#{i.numero} ↗</span>{i.titulo}
                  </a>
                  {i.propuesta && f === "pendiente" ?
                    <AprobarPlan key={i.propuesta.revision} numero={i.numero} {...i.propuesta} alAprobar={() => { confirmar(i.numero); void leer(); }} /> :
                  <p className={f === "bloqueada" ? "text-xs text-rose-400" : "text-xs text-tenue"}>
                    {i.version ? "v" + i.version : i.paso ? t(`pasos.${i.paso}`) : t(`detalle.${f}`)}
                  </p>}
                  {i.sha && <a className="block text-xs underline" target="_blank" rel="noopener noreferrer" href={`https://github.com/saihdez/geeper/commit/${i.sha}/checks`}>{t("verificar")}</a>}
                  <time className="block text-xs text-tenue" dateTime={new Date(i.actualizado).toISOString()}>{fecha(i.actualizado)}</time>
                </article>)}
              </section>;
            })}
          </div>}
      </>}
    </>
  );
}

function AprobarPlan({ numero, revision, plan, alAprobar }: {
  numero: number; revision: string; plan: string; alAprobar: () => void;
}) {
  const t = useTranslations("shady.entregas");
  const [enviando, enviar] = useState(false);
  const [error, fallo] = useState<"cambio" | "sinPermiso" | "falloAprobar">();
  async function aprobar() {
    if (enviando) return;
    enviar(true);
    fallo(undefined);
    try {
      const respuesta = await fetch("/api/opiniones/tablero/aprobar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, revision }),
      });
      if (respuesta.ok && (await respuesta.json()).ok) {
        alAprobar();
        return;
      }
      fallo(respuesta.status === 409 ? "cambio" : respuesta.status === 403 ? "sinPermiso" : "falloAprobar");
    } catch { fallo("falloAprobar"); }
    enviar(false);
  }
  return <>
    <details className="text-sm">
      <summary className="cursor-pointer text-enlace">{t("verPlan")}</summary>
      <div className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{plan.replace(/^## .*\n+/, "").replace(/\*\*/g, "")}</div>
    </details>
    <p className="text-xs text-tenue">{t("alcance")}</p>
    <button type="button" className="boton boton-primario w-full px-3 py-2 text-sm" disabled={enviando} onClick={() => void aprobar()}>
      {t(enviando ? "enviando" : "aprobar")}
    </button>
    {error && <p className="text-xs text-rose-400" role="alert">{t(error)}</p>}
  </>;
}
