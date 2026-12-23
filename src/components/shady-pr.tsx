"use client";
/** Un PR abierto desde el tablero: plan → cambios → pruebas e integración, con un solo botón principal en cada paso. */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { REPOS, type Elemento, type Github, type Producto } from "@/servicios/shady/github";
import type { ConQuien, FasePr } from "@/servicios/shady/prs";
import { Aviso, CIRCULO_PASO, CLASE_PASO, pedir, postJson } from "./comun";
import { NotasMarkdown } from "./media-ficha";
import { ListaEventos, type Evento, type Tarea } from "./shady-detalle";

export const NOMBRES: Record<Producto, string> = { farol: "Farol", booka: "Booka", delfin: "Delfín", rumbo: "Rumbo", geeper: "Geeper" };
const pasos = ["plan", "cambios", "integrar"] as const;
const PASO: Record<FasePr, number> = { plan: 0, implementar: 1, subir: 1, revisar: 2, integrar: 2, integrado: 3 };

/** Qué está haciendo Geeper solo, o qué le toca decidir a la persona. */
export function momentoPr(tarea: Pick<Tarea, "estado" | "pr">) {
  const { fase, plan, problema, sinPruebas } = tarea.pr!;
  if (fase === "integrado") return "integrado";
  if (tarea.estado === "descartada") return "descartada";
  if (tarea.estado === "trabajando") return fase === "plan" ? "planeando" : "cambiando";
  if (tarea.estado === "error") return "cortada";
  if (fase === "subir" || fase === "implementar") return "subiendo";
  if (fase === "integrar") return "integrando";
  if (fase === "plan") return plan ? "aprobar" : "cortada";
  if (sinPruebas) return "sinPruebas";
  return problema ? "problema" : "listo";
}
const SOLO = ["planeando", "cambiando", "subiendo", "integrando"];

function Pasos({ fase }: { fase: FasePr | null }) {
  const t = useTranslations("shady.pr");
  const actual = fase ? PASO[fase] : 0;
  return (
    <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {pasos.map((p, i) => {
        const estado = i < actual ? "hecho" : i === actual ? "actual" : "pendiente";
        return <li key={p} aria-current={estado === "actual" ? "step" : undefined} className={`flex items-center gap-2 ${CLASE_PASO[estado]}`}>
          <span className={`grid size-5 place-items-center rounded-full text-xs font-bold ${CIRCULO_PASO[estado]}`}>{estado === "hecho" ? "✓" : i + 1}</span>
          {t(`pasos.${p}`)}
        </li>;
      })}
    </ol>
  );
}

export function VistaPr({ elemento: e, tareaInicial, volver }: { elemento: Elemento; tareaInicial?: string; volver: () => void }) {
  const t = useTranslations("shady.pr");
  const fr = useFraseServidor();
  const [id, abrir] = useState(tareaInicial);
  const [tarea, cambiar] = useState<Tarea | null>(null);
  const [eventos, sumar] = useState<Evento[]>([]);
  const [error, fallo] = useState("");
  const [enviando, enviar] = useState(false);
  const [con, elegir] = useState<ConQuien>("claude");
  const [texto, escribir] = useState("");
  const [diff, verDiff] = useState<string | null>(null);
  const [descartando, preguntar] = useState(false);
  const [vuelta, mirar] = useState(0);
  const leidos = useRef(0);

  useEffect(() => {
    if (!id) return;
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    const traer = async () => {
      let sigue = true;
      try {
        const r = await pedir<Tarea & { nuevos: Evento[] }>(`/api/shady/tareas/${id}?desde=${leidos.current}`);
        if (!vivo) return;
        leidos.current += r.nuevos.length;
        if (r.nuevos.length) sumar((v) => [...v, ...r.nuevos]);
        cambiar(r);
        fallo("");
        sigue = !!r.pr && SOLO.includes(momentoPr(r));
      } catch (err) {
        if (vivo) fallo(err instanceof Error ? err.message : String(err));
      }
      if (vivo && sigue) espera = setTimeout(() => void traer(), 2500);
    };
    void traer();
    return () => { vivo = false; clearTimeout(espera); };
  }, [id, vuelta]);

  async function hacer(ruta: string, cuerpo: object) {
    enviar(true);
    fallo("");
    try {
      const r = await postJson<Partial<Tarea>>(ruta, cuerpo);
      verDiff(null);
      escribir("");
      preguntar(false);
      if (!id && r.id) abrir(r.id);
      else mirar((n) => n + 1);
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
    } finally {
      enviar(false);
    }
  }
  const accion = (que: "aprobar" | "pedir" | "arreglar" | "integrar", mas: object = {}) => void hacer(`/api/shady/prs/${id}/${que}`, { con, ...mas });
  const deTarea = (que: "detener" | "descartar") => void hacer(`/api/shady/tareas/${id}/${que}`, {});
  async function cambios() {
    try { verDiff((await pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`)).diff); }
    catch (err) { fallo(err instanceof Error ? err.message : String(err)); }
  }

  const pr = tarea?.pr;
  const momento = tarea && pr ? momentoPr(tarea) : null;
  const solo = !!momento && SOLO.includes(momento);
  const cerrada = momento === "integrado" || momento === "descartada";
  const ultimo = eventos.findLast((v) => v.tipo !== "aviso")?.texto;
  const nota = pr && (e.producto === "delfin" || (e.producto === "booka" && pr.base === "main") || (e.producto === "farol" && pr.base === "master")) ? e.producto as "delfin" | "booka" | "farol" : null;
  const principal = (nombre: string, alPulsar: () => void) =>
    <button type="button" className="boton boton-primario px-5 py-2.5" disabled={enviando} onClick={alPulsar}>{enviando ? t("enviando") : nombre}</button>;

  return (
    <article className="flex min-w-0 max-w-3xl flex-col gap-4">
      <button type="button" className="boton self-start" onClick={volver}>← {t("volver")}</button>
      <header className="space-y-1">
        <a className="text-xs text-tenue hover:underline" href={`https://github.com/${REPOS[e.producto]}/pull/${e.numero}`} target="_blank" rel="noopener noreferrer">{NOMBRES[e.producto]} · PR #{e.numero} ↗</a>
        <h3 className="break-words text-lg font-semibold">{e.titulo}</h3>
        {pr && <p className="break-all text-xs text-tenue">{t("entra", { cabeza: pr.cabeza, base: pr.base })}</p>}
      </header>
      <Pasos fase={pr?.fase ?? null} />
      {error && <Aviso tipo="error">{fr(error)}</Aviso>}

      {!id && <div className="tarjeta space-y-4 p-5">
        <p className="text-sm">{t("inicio")}</p>
        {principal(t("empezar"), () => void hacer("/api/shady/prs", { producto: e.producto, numero: e.numero, con }))}
      </div>}
      {id && !tarea && !error && <p role="status" className="text-sm text-tenue">{t("cargando")}</p>}

      {momento && pr && <div className="tarjeta space-y-4 p-5" role="status">
        <div className="space-y-1">
          <p className="font-medium">{solo && <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-sky-400 motion-reduce:animate-none" />}{t(`momentos.${momento}`, { base: pr.base })}</p>
          {(momento === "planeando" || momento === "cambiando") && ultimo && <p className="line-clamp-2 break-words text-xs text-tenue">{ultimo}</p>}
          {momento === "integrando" && <p className="text-xs text-tenue">{pr.esperando?.length ? t("esperando", { pruebas: pr.esperando.join(" · ") }) : t("mirando")}</p>}
          {momento === "cortada" && <p className="break-words text-sm text-rose-400">{fr(eventos.at(-1)?.texto ?? "")}</p>}
          {pr.problema && !solo && <p className="break-words text-sm text-amber-400">{fr(pr.problema)}</p>}
          {nota && ["listo", "sinPruebas"].includes(momento) && <p className="text-sm text-amber-400">{t(`notas.${nota}`)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {momento === "aprobar" && principal(t("aprobar"), () => accion("aprobar"))}
          {momento === "listo" && principal(t("integrar", { base: pr.base }), () => accion("integrar"))}
          {momento === "sinPruebas" && principal(t("integrarSinPruebas"), () => accion("integrar", { sinPruebas: true }))}
          {momento === "cortada" && principal(t("seguir"), () => accion("arreglar"))}
          {momento === "problema" && (pr.arreglable
            ? <>{principal(t("arreglar"), () => accion("arreglar"))}<button type="button" className="boton" disabled={enviando} onClick={() => accion("integrar")}>{t("reintentar")}</button></>
            : principal(t("reintentar"), () => accion("integrar")))}
          {solo && momento !== "subiendo" && <button type="button" className="boton" disabled={enviando} onClick={() => deTarea("detener")}>{t(momento === "integrando" ? "cancelarIntegrar" : "detener")}</button>}
          {pr.resumen && !solo && !cerrada && <button type="button" className="boton" onClick={() => diff === null ? void cambios() : verDiff(null)}>{t(diff === null ? "verCambios" : "ocultarCambios")}</button>}
        </div>
        {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || t("sinCambios")}</pre>}
      </div>}

      {pr?.resumen && <section className="space-y-2"><h4 className="font-semibold">{t("hecho")}</h4><NotasMarkdown texto={pr.resumen} /></section>}
      {pr?.plan && (pr.resumen
        ? <details><summary className="cursor-pointer text-sm text-enlace">{t("verPlan")}</summary><div className="mt-2"><NotasMarkdown texto={pr.plan} /></div></details>
        : <section className="space-y-2"><h4 className="font-semibold">{t("plan")}</h4><NotasMarkdown texto={pr.plan} /></section>)}

      {pr && !solo && !cerrada && <form className="space-y-2" onSubmit={(ev) => { ev.preventDefault(); accion("pedir", { texto }); }}>
        <label className="etiqueta" htmlFor="pr-ajuste">{t("ajuste")}</label>
        <textarea id="pr-ajuste" className="w-full rounded-lg border border-current/15 bg-transparent px-3 py-2 text-base sm:text-sm" rows={2} maxLength={8000} value={texto} placeholder={t("ajusteEjemplo")} onChange={(ev) => escribir(ev.target.value)} />
        <button type="submit" className="boton" disabled={enviando || texto.trim().length < 3}>{t("pedirAjuste")}</button>
      </form>}
      {!solo && !cerrada && <label className="flex flex-wrap items-center gap-2 text-sm text-tenue">{t("quien")}
        <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" value={con} onChange={(ev) => elegir(ev.target.value as ConQuien)}>
          <option value="claude">{t("claude")}</option><option value="chatgpt">ChatGPT</option>
        </select>
      </label>}
      {!!eventos.length && <details><summary className="cursor-pointer text-sm text-tenue">{t("detalle")}</summary><div className="mt-2"><ListaEventos eventos={eventos} enPagina={false} /></div></details>}
      {pr && !solo && !cerrada && (descartando
        ? <p className="flex flex-wrap items-center gap-2 text-sm">{t("descartarPregunta")}
          <button type="button" className="boton boton-peligro" disabled={enviando} onClick={() => deTarea("descartar")}>{t("descartarSi")}</button>
          <button type="button" className="boton" onClick={() => preguntar(false)}>{t("no")}</button></p>
        : <button type="button" className="boton self-start text-sm" onClick={() => preguntar(true)}>{t("descartar")}</button>)}
    </article>
  );
}

/** Los PR que ya se están terminando aquí, por producto y número. */
export function usePrsEnCurso(activo: boolean) {
  const [lista, cambiar] = useState<Tarea[]>([]);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const traer = () => { if (!document.hidden) pedir<{ tareas: Tarea[] }>("/api/shady/tareas").then((r) => { if (vivo) cambiar(r.tareas.filter((x) => x.pr && x.estado !== "descartada")); }, () => { /* ShadyAI apagado: la lista se ve igual */ }); };
    traer();
    const intervalo = setInterval(traer, 5000);
    return () => { vivo = false; clearInterval(intervalo); };
  }, [activo]);
  return (e: Github["elementos"][number]) => e.pr ? lista.find((x) => x.pr!.producto === e.producto && x.pr!.numero === e.numero) : undefined;
}
