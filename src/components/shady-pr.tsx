"use client";
/** Un PR abierto desde el tablero: plan → cambios → pruebas e integración, con un solo botón principal en cada paso. */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { REPOS, type Elemento, type Github, type Producto } from "@/servicios/shady/github";
import type { ConQuien, FasePr, PrTarea } from "@/servicios/shady/prs";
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
type Momento = ReturnType<typeof momentoPr>;
const SOLO: Momento[] = ["planeando", "cambiando", "subiendo", "integrando"];
/** Ni trabaja Geeper ni está cerrado: le toca a la persona. */
const decidePersona = (m: Momento) => !SOLO.includes(m) && m !== "integrado" && m !== "descartada";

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

type Accion = (que: "aprobar" | "pedir" | "arreglar" | "integrar", mas?: object) => void;

/** La tarea del PR (se relee sola mientras Geeper trabaja) y lo que la persona puede pedirle. */
function usePr(tareaInicial?: string) {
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
  const accion: Accion = (que, mas = {}) => void hacer(`/api/shady/prs/${id}/${que}`, { con, ...mas });
  const deTarea = (que: "detener" | "descartar") => void hacer(`/api/shady/tareas/${id}/${que}`, {});
  async function cambios() {
    try { verDiff((await pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`)).diff); }
    catch (err) { fallo(err instanceof Error ? err.message : String(err)); }
  }
  return { id, tarea, eventos, error, enviando, con, elegir, texto, escribir, diff, verDiff, descartando, preguntar, hacer, accion, deTarea, cambios };
}
type ControlPr = ReturnType<typeof usePr>;

/** El producto cuya integración publica o necesita algo más: lleva una nota antes de integrar. */
function notaDe({ producto }: Elemento, { base }: PrTarea) {
  if (producto === "delfin") return producto;
  if (producto === "booka" && base === "main") return producto;
  return producto === "farol" && base === "master" ? producto : null;
}

function Principal({ enviando, alPulsar, children }: { enviando: boolean; alPulsar: () => void; children: string }) {
  const t = useTranslations("shady.pr");
  return <button type="button" className="boton boton-primario px-5 py-2.5" disabled={enviando} onClick={alPulsar}>{enviando ? t("enviando") : children}</button>;
}

/** El botón que hace avanzar el PR cuando le toca decidir a la persona. */
function Decidir({ pr, momento, enviando, accion }: { pr: PrTarea; momento: Momento } & Pick<ControlPr, "enviando" | "accion">) {
  const t = useTranslations("shady.pr");
  const boton = (nombre: string, alPulsar: () => void) => <Principal enviando={enviando} alPulsar={alPulsar}>{nombre}</Principal>;
  switch (momento) {
    case "aprobar": return boton(t("aprobar"), () => accion("aprobar"));
    case "listo": return boton(t("integrar", { base: pr.base }), () => accion("integrar"));
    case "sinPruebas": return boton(t("integrarSinPruebas"), () => accion("integrar", { sinPruebas: true }));
    case "cortada": return boton(t("seguir"), () => accion("arreglar"));
    case "problema": return pr.arreglable
      ? <>{boton(t("arreglar"), () => accion("arreglar"))}<button type="button" className="boton" disabled={enviando} onClick={() => accion("integrar")}>{t("reintentar")}</button></>
      : boton(t("reintentar"), () => accion("integrar"));
    default: return null;
  }
}

/** Cómo va: el momento en una frase y lo que lo explica. */
function Situacion({ elemento, pr, momento, eventos }: { elemento: Elemento; pr: PrTarea; momento: Momento; eventos: Evento[] }) {
  const t = useTranslations("shady.pr");
  const fr = useFraseServidor();
  const solo = SOLO.includes(momento);
  const ultimo = momento === "planeando" || momento === "cambiando" ? eventos.findLast((v) => v.tipo !== "aviso")?.texto : undefined;
  const nota = momento === "listo" || momento === "sinPruebas" ? notaDe(elemento, pr) : null;
  return (
    <div className="space-y-1">
      <p className="font-medium">{solo && <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-sky-400 motion-reduce:animate-none" />}{t(`momentos.${momento}`, { base: pr.base })}</p>
      {ultimo && <p className="line-clamp-2 break-words text-xs text-tenue">{ultimo}</p>}
      {momento === "integrando" && <p className="text-xs text-tenue">{pr.esperando?.length ? t("esperando", { pruebas: pr.esperando.join(" · ") }) : t("mirando")}</p>}
      {momento === "cortada" && <p className="break-words text-sm text-rose-400">{fr(eventos.at(-1)?.texto ?? "")}</p>}
      {pr.problema && !solo && <p className="break-words text-sm text-amber-400">{fr(pr.problema)}</p>}
      {nota && <p className="text-sm text-amber-400">{t(`notas.${nota}`)}</p>}
    </div>
  );
}

function TarjetaMomento({ elemento, pr, momento, control }: { elemento: Elemento; pr: PrTarea; momento: Momento; control: ControlPr }) {
  const t = useTranslations("shady.pr");
  const { enviando, diff, verDiff, accion, deTarea, cambios } = control;
  return (
    <div className="tarjeta space-y-4 p-5" role="status">
      <Situacion elemento={elemento} pr={pr} momento={momento} eventos={control.eventos} />
      <div className="flex flex-wrap items-center gap-2">
        <Decidir pr={pr} momento={momento} enviando={enviando} accion={accion} />
        {SOLO.includes(momento) && momento !== "subiendo" && <button type="button" className="boton" disabled={enviando} onClick={() => deTarea("detener")}>{t(momento === "integrando" ? "cancelarIntegrar" : "detener")}</button>}
        {pr.resumen && decidePersona(momento) && <button type="button" className="boton" onClick={() => diff === null ? void cambios() : verDiff(null)}>{t(diff === null ? "verCambios" : "ocultarCambios")}</button>}
      </div>
      {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || t("sinCambios")}</pre>}
    </div>
  );
}

/** Lo que contó la IA: lo hecho y el plan, que se pliega cuando ya hay cambios. */
function NotasPr({ pr: { resumen, plan } }: { pr: PrTarea }) {
  const t = useTranslations("shady.pr");
  return <>
    {resumen && <section className="space-y-2"><h4 className="font-semibold">{t("hecho")}</h4><NotasMarkdown texto={resumen} /></section>}
    {plan && (resumen
      ? <details><summary className="cursor-pointer text-sm text-enlace">{t("verPlan")}</summary><div className="mt-2"><NotasMarkdown texto={plan} /></div></details>
      : <section className="space-y-2"><h4 className="font-semibold">{t("plan")}</h4><NotasMarkdown texto={plan} /></section>)}
  </>;
}

function PedirAjuste({ control: { texto, escribir, enviando, accion } }: { control: ControlPr }) {
  const t = useTranslations("shady.pr");
  return (
    <form className="space-y-2" onSubmit={(ev) => { ev.preventDefault(); accion("pedir", { texto }); }}>
      <label className="etiqueta" htmlFor="pr-ajuste">{t("ajuste")}</label>
      <textarea id="pr-ajuste" className="w-full rounded-lg border border-current/15 bg-transparent px-3 py-2 text-base sm:text-sm" rows={2} maxLength={8000} value={texto} placeholder={t("ajusteEjemplo")} onChange={(ev) => escribir(ev.target.value)} />
      <button type="submit" className="boton" disabled={enviando || texto.trim().length < 3}>{t("pedirAjuste")}</button>
    </form>
  );
}

function Descartar({ control: { descartando, preguntar, enviando, deTarea } }: { control: ControlPr }) {
  const t = useTranslations("shady.pr");
  if (!descartando) return <button type="button" className="boton self-start text-sm" onClick={() => preguntar(true)}>{t("descartar")}</button>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">{t("descartarPregunta")}
      <button type="button" className="boton boton-peligro" disabled={enviando} onClick={() => deTarea("descartar")}>{t("descartarSi")}</button>
      <button type="button" className="boton" onClick={() => preguntar(false)}>{t("no")}</button></p>
  );
}

export function VistaPr({ elemento: e, tareaInicial, volver }: { elemento: Elemento; tareaInicial?: string; volver: () => void }) {
  const t = useTranslations("shady.pr");
  const fr = useFraseServidor();
  const control = usePr(tareaInicial);
  const { id, tarea, eventos, error, enviando, con, elegir, hacer } = control;
  const pr = tarea?.pr;
  const momento = tarea && pr ? momentoPr(tarea) : null;
  const decide = !momento || decidePersona(momento);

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
        <Principal enviando={enviando} alPulsar={() => void hacer("/api/shady/prs", { producto: e.producto, numero: e.numero, con })}>{t("empezar")}</Principal>
      </div>}
      {id && !tarea && !error && <p role="status" className="text-sm text-tenue">{t("cargando")}</p>}

      {momento && pr && <TarjetaMomento elemento={e} pr={pr} momento={momento} control={control} />}
      {pr && <NotasPr pr={pr} />}
      {pr && decide && <PedirAjuste control={control} />}
      {decide && <label className="flex flex-wrap items-center gap-2 text-sm text-tenue">{t("quien")}
        <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" value={con} onChange={(ev) => elegir(ev.target.value as ConQuien)}>
          <option value="claude">{t("claude")}</option><option value="chatgpt">ChatGPT</option>
        </select>
      </label>}
      {!!eventos.length && <details><summary className="cursor-pointer text-sm text-tenue">{t("detalle")}</summary><div className="mt-2"><ListaEventos eventos={eventos} enPagina={false} /></div></details>}
      {pr && decide && <Descartar control={control} />}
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
