"use client";
/**
 * El calendario de «Tareas programadas»: lo que pasa ahora y la semana, en código y en video, con lo que se puede hacer
 * con cada cosa (src/servicios/shady/calendario.ts). En el teléfono, la semana es una lista con los días que tienen algo.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useExplicarError, useFraseServidor, useNombreTipo } from "@/i18n/textos";
import { lunesDe, sumarDias } from "@/lib/anuncios/agenda-vista";
import type { Agenda } from "@/lib/anuncios/agenda";
import { deAgenda, deAhora, deProgramada, deTarea, deTrabajo, type AccionCalendario, type Entrada, type ProgramadaCal, type Que, type TareaCal, type Tono, type TrabajoCal } from "@/servicios/shady/calendario";
import { Aviso, Barra, Cargando, postJson, useSondeo } from "./comun";
import type { Vista } from "./shady-historial";
import { notaDe } from "./shady-pr";

const FILTROS = ["todo", "codigo", "video", "programada"] as const;
const POR_DIA = 6;
const BORDE: Record<Tono, string> = {
  decidir: "border-amber-400", atascado: "border-rose-400", curso: "border-sky-400", cola: "border-slate-400", pausa: "border-slate-400",
  futuro: "border-violet-400", hecho: "border-emerald-400", fallo: "border-rose-400", apagado: "border-slate-600 opacity-60",
};
const dos = (n: number) => String(n).padStart(2, "0");
const diaDe = (ms: number = Date.now()) => { const d = new Date(ms); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
const mediodia = (dia: string) => new Date(`${dia}T12:00:00`);

/** Junta lo de cada parte. Si una no responde, las demás se ven igual y se dice cuál falta. */
function useEntradas(programadas: ProgramadaCal[] | null, lunes: string) {
  const nombreTipo = useNombreTipo();
  const hoy = diaDe();
  // Siempre con la semana pasada y la próxima de hoy: lo que falló hace poco pide atención aunque se mire otra semana.
  const desde = [lunes, sumarDias(hoy, -7)].sort()[0]!, hasta = [sumarDias(lunes, 6), sumarDias(hoy, 7)].sort()[1]!;
  const cerca = Math.abs(mediodia(hasta).getTime() - mediodia(desde).getTime()) < 60 * 86_400_000;
  const tareas = useSondeo<{ tareas: TareaCal[] }>("/api/shady/tareas", 5000);
  const trabajos = useSondeo<{ trabajos: TrabajoCal[] }>("/api/trabajos", 5000);
  const agenda = useSondeo<Agenda>(`/api/anuncios/agenda?desde=${cerca ? desde : lunes}&hasta=${cerca ? hasta : sumarDias(lunes, 6)}`, 60_000);
  const lista = useMemo(() => {
    const ahora = Date.now();
    const fin = mediodia(sumarDias(lunes, 7)).setHours(0, 0, 0, 0);
    return [
      ...(tareas.datos?.tareas ?? []).map((t) => deTarea(t, ahora)),
      // Subir a una red se sigue por su publicación, que además sabe reintentar bien.
      ...(trabajos.datos?.trabajos ?? []).filter((t) => t.tipo !== "publicar.subir").map((t) => deTrabajo(t, nombreTipo(t.tipo), ahora)),
      ...(agenda.datos?.items ?? []).map((i) => deAgenda(i, ahora)),
      ...(programadas ?? []).flatMap((p) => deProgramada(p, fin, ahora)),
    ];
  }, [tareas.datos, trabajos.datos, agenda.datos, programadas, lunes, nombreTipo]);
  const fallan = ([["codigo", tareas.error], ["video", trabajos.error ?? agenda.error]] as const).filter(([, e]) => e).map(([q]) => q);
  const cargando = [tareas, trabajos, agenda].some((x) => !x.datos && !x.error);
  return { lista, fallan, cargando, recargar: () => Promise.all([tareas.recargar(), trabajos.recargar(), agenda.recargar()]) };
}

type Hacer = { hacer: (a: AccionCalendario) => void; ocupado: boolean; ir: (v: Vista) => void };

/** Una cosa con su situación y sus botones. */
function Fila({ e, hacer, ocupado, ir, cerrar }: Hacer & { e: Entrada; cerrar?: () => void }) {
  const t = useTranslations("shadyProgramadas.calendario");
  const tPr = useTranslations("shady.pr");
  const tLote = useTranslations("shady.lote");
  const fr = useFraseServidor();
  const explicar = useExplicarError();
  const nota = e.pr && (e.momentoPr === "listo" || e.momentoPr === "sinPruebas") ? notaDe(e.pr) : null;
  const situacion = !e.momentoPr ? t(`tonos.${e.tono}`) : e.momentoPr === "noConviene" ? tLote("como.noConviene") : tPr(`insignias.${e.momentoPr}`);
  const abrir = e.abrir;
  return (
    <li className="tarjeta flex min-w-0 flex-col gap-2 p-3">
      <p className="text-xs text-tenue"><span className={`mr-1.5 inline-block rounded-full border-4 ${BORDE[e.tono]}`} />{situacion} · {t(`filtros.${e.que}`)}{e.lugar && ` · ${e.lugar}`}</p>
      <p className="line-clamp-2 break-words text-sm font-medium" title={e.titulo}>{e.titulo}</p>
      {e.progreso !== undefined && <Barra valor={e.progreso} etiqueta={e.titulo} />}
      {e.problema && <p className="line-clamp-3 break-words text-xs text-rose-400">{e.que === "video" ? explicar(e.problema).simple : fr(e.problema)}</p>}
      {nota && <p className="text-xs text-amber-400">{tPr(`notas.${nota}`)}</p>}
      <div className="mt-auto flex flex-wrap gap-2">
        {e.acciones.map((a, i) => <button key={a.ruta + i} type="button" className={`boton px-3 py-1 text-sm ${i === 0 && (e.tono === "decidir" || e.tono === "atascado" || e.tono === "pausa") ? "boton-primario" : ""}`} disabled={ocupado} onClick={() => hacer(a)}>
          {"dePr" in a ? tPr(a.dePr, { base: a.base }) : t(`acciones.${a.texto}`)}</button>)}
        {abrir && ("href" in abrir ? <Link className="boton px-3 py-1 text-sm" href={abrir.href}>{t("abrir")}</Link>
          : <button type="button" className="boton px-3 py-1 text-sm" onClick={() => ir(abrir)}>{t("abrir")}</button>)}
        {cerrar && <button type="button" className="boton px-3 py-1 text-sm" onClick={cerrar}>{t("cerrar")}</button>}
      </div>
    </li>
  );
}

function Dia({ dia, hoy, lista, elegida, elegir }: { dia: string; hoy: boolean; lista: Entrada[]; elegida: string | null; elegir: (id: string | null) => void }) {
  const t = useTranslations("shadyProgramadas.calendario");
  const idioma = useLocale();
  const [todas, verTodas] = useState(false);
  const hora = (ms: number) => new Date(ms).toLocaleTimeString(idioma, { hour: "2-digit", minute: "2-digit" });
  return (
    <section className={`min-w-0 rounded-xl border p-2 md:block md:min-h-36 ${lista.length ? "" : "hidden"} ${hoy ? "border-sky-400/60 bg-sky-400/5" : "border-current/10"}`}>
      <h4 className="mb-2 text-xs font-semibold" aria-current={hoy ? "date" : undefined}>{mediodia(dia).toLocaleDateString(idioma, { weekday: "short", day: "numeric" })}{hoy && ` · ${t("hoy")}`}</h4>
      <ul className="space-y-1">
        {(todas ? lista : lista.slice(0, POR_DIA)).map((e) => (
          <li key={e.id}><button type="button" aria-pressed={elegida === e.id} aria-label={t("abrirDia", { titulo: e.titulo })} title={`${t(`tonos.${e.tono}`)} · ${e.titulo}`} onClick={() => elegir(elegida === e.id ? null : e.id)}
            className={`block w-full min-w-0 rounded border-l-4 bg-current/5 px-2 py-1 text-left text-xs aria-pressed:outline aria-pressed:outline-sky-400 ${BORDE[e.tono]}`}>
            <span className="block text-tenue">{["decidir", "curso", "cola", "pausa"].includes(e.tono) ? t(`tonos.${e.tono}`) : hora(e.momento)}</span>
            <span className="line-clamp-2 break-words">{e.titulo}</span>
          </button></li>
        ))}
      </ul>
      {!todas && lista.length > POR_DIA && <button type="button" className="mt-1 min-h-8 text-xs text-enlace" onClick={() => verTodas(true)}>{t("verMas", { n: lista.length })}</button>}
    </section>
  );
}

export function CalendarioTareas({ programadas, recargar, ir }: { programadas: ProgramadaCal[] | null; recargar: () => Promise<unknown>; ir: (v: Vista) => void }) {
  const t = useTranslations("shadyProgramadas.calendario");
  const idioma = useLocale();
  const fr = useFraseServidor();
  const hoy = diaDe();
  const [lunes, moverA] = useState(() => lunesDe(hoy));
  const [filtro, filtrar] = useState<Que | "todo">("todo");
  const [elegida, elegir] = useState<string | null>(null);
  const [ocupado, ocupar] = useState(false);
  const [aviso, avisar] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const datos = useEntradas(programadas, lunes);
  const lista = datos.lista.filter((e) => filtro === "todo" || e.que === filtro);
  const ahora = deAhora(lista);
  const teToca = ahora.filter((e) => e.tono === "decidir" || e.tono === "atascado").length;
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const delDia = (dia: string) => lista.filter((e) => diaDe(e.momento) === dia).sort((a, b) => a.momento - b.momento);
  const detalle = lista.find((e) => e.id === elegida && dias.includes(diaDe(e.momento)));
  const mover = (dia: string) => { moverA(dia); elegir(null); };

  async function hacer(a: AccionCalendario) {
    ocupar(true);
    avisar(null);
    try {
      const { mensaje } = await postJson<{ mensaje?: string }>(a.ruta, a.cuerpo);
      if (mensaje) avisar({ tipo: "ok", texto: mensaje });
    } catch (e) {
      avisar({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
    await Promise.all([datos.recargar(), recargar()]);
    ocupar(false);
  }
  const deFila = { hacer: (a: AccionCalendario) => void hacer(a), ocupado, ir };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("filtro")}>
        {FILTROS.map((f) => <button key={f} type="button" className="opcion" aria-pressed={filtro === f} onClick={() => filtrar(f)}>{t(`filtros.${f}`)}</button>)}
      </div>
      {aviso && <Aviso tipo={aviso.tipo}>{fr(aviso.texto)}</Aviso>}
      {datos.fallan.length > 0 && <Aviso tipo="alerta">{t("sinConexion", { partes: datos.fallan.map((q) => t(`filtros.${q}`)).join(", ") })}</Aviso>}
      <section className="space-y-2">
        <h3 className="font-semibold">{t("ahora")}{teToca > 0 && <span className="ml-2 text-sm font-normal text-amber-400">{t("teToca", { n: teToca })}</span>}</h3>
        {ahora.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{ahora.map((e) => <Fila key={e.id} e={e} {...deFila} />)}</ul>
          : !datos.cargando && <p className="text-sm text-tenue">{t("nadaAhora")}</p>}
        {datos.cargando && <Cargando />}
      </section>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto w-full font-semibold sm:w-auto">{t("semana", { fecha: mediodia(lunes).toLocaleDateString(idioma, { day: "numeric", month: "long" }) })}</h3>
          <button type="button" className="boton px-3 py-1" aria-label={t("anterior")} title={t("anterior")} onClick={() => mover(sumarDias(lunes, -7))}>←</button>
          <button type="button" className="boton px-3 py-1 text-sm" disabled={lunes === lunesDe(hoy)} onClick={() => mover(lunesDe(hoy))}>{t("hoy")}</button>
          <button type="button" className="boton px-3 py-1" aria-label={t("siguiente")} title={t("siguiente")} onClick={() => mover(sumarDias(lunes, 7))}>→</button>
        </div>
        {detalle && <ul><Fila e={detalle} {...deFila} cerrar={() => elegir(null)} /></ul>}
        <div className="grid gap-2 md:grid-cols-7">
          {dias.map((d) => <Dia key={d} dia={d} hoy={d === hoy} lista={delDia(d)} elegida={elegida} elegir={elegir} />)}
        </div>
        {!dias.some((d) => delDia(d).length) && <p className="text-sm text-tenue md:hidden">{t("nadaSemana")}</p>}
      </section>
    </div>
  );
}
