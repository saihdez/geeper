"use client";
/** La fila de PR del tablero: su avance y los dos botones para todos los que se ven, cada uno con una confirmación. */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { nombreDeProducto } from "@/lib/productos";
import type { Elemento, RepoSeguido } from "@/servicios/shady/github";
import { leerLote, MAX_A_LA_VEZ, notaDeRepo, type ConQuien, type LotePrs, type ResultadoLote } from "@/servicios/shady/prs";
import { VERSION_SHADY } from "@/servicios/shady/texto";
import { Aviso, pedir, postJson } from "./comun";
import type { Tarea } from "./shady-detalle";

/** Los repos del tablero, para nombrar cada PR de la fila. */
const Productos = createContext<RepoSeguido[]>([]);
function useNombres() {
  const lista = useContext(Productos);
  const nombre = (producto: string) => lista.find((p) => p.producto === producto)?.nombre ?? nombreDeProducto(producto);
  return { nombre, cual: (p: Pick<Elemento, "producto" | "numero">) => `${nombre(p.producto)} #${p.numero}` };
}

type Ocupado = { tareas: Tarea[]; lote: LotePrs | null };
type Freno = Ocupado & { ruta: string; cuerpo: object };

const traerLote = async () => { const { lote } = await pedir<{ lote: LotePrs | null }>("/api/shady/prs/lote"); return lote && leerLote(lote); };

/** ShadyAI corre una versión anterior y no se puede actualizar mientras trabaja: qué lo ocupa, para que la persona decida. */
async function queFrena(): Promise<Ocupado | null> {
  const { version, trabajando } = await pedir<{ version?: number; trabajando?: boolean }>("/api/shady/estado");
  if (!trabajando || (version ?? 1) >= VERSION_SHADY) return null;
  const [{ tareas }, lote] = await Promise.all([pedir<{ tareas: Tarea[] }>("/api/shady/tareas"), traerLote()]);
  return { tareas: tareas.filter((x) => x.estado === "trabajando"), lote: lote?.estado === "trabajando" ? lote : null };
}

export function useLote() {
  const [freno, frenar] = useState<Freno | null>(null);
  const [lote, cambiar] = useState<LotePrs | null>(null);
  const [error, fallo] = useState("");
  const [enviando, enviar] = useState(false);
  useEffect(() => {
    let vivo = true;
    const traer = () => { if (!document.hidden) traerLote().then((l) => { if (vivo) cambiar(l); }, () => { /* ShadyAI apagado o de antes: el tablero se ve igual */ }); };
    traer();
    const intervalo = setInterval(traer, 5000);
    return () => { vivo = false; clearInterval(intervalo); };
  }, []);
  const mandar = useCallback(async (ruta: string, cuerpo: object) => {
    enviar(true);
    fallo("");
    frenar(null);
    try {
      const r = await postJson<{ lote?: LotePrs }>(ruta, cuerpo);
      if (r.lote) cambiar(leerLote(r.lote));
      return true;
    } catch (err) {
      const ocupado = await queFrena().catch(() => null);
      if (ocupado) frenar({ ...ocupado, ruta, cuerpo });
      else fallo(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      enviar(false);
    }
  }, []);
  /** Pausa lo que frena la actualización, espera a que ShadyAI vuelva, repite lo pedido y sigue con la fila y los PR que iban. */
  async function liberar({ tareas, lote: fila, ruta, cuerpo }: Freno) {
    enviar(true);
    try {
      if (fila) await postJson("/api/shady/prs/lote/detener", {});
      // La que ya terminó, o la que detuvo la fila, responde que no hay nada que detener.
      for (const { id } of tareas) await postJson(`/api/shady/tareas/${id}/detener`, {}).catch(() => {});
      // Leer el estado ya lo actualiza en cuanto queda libre.
      let ocupado = true;
      for (let i = 0; i < 30 && (ocupado = await queFrena().then((o) => !!o, () => true)); i++) await new Promise((r) => setTimeout(r, 1000));
      // Sin actualizar tampoco conoce «seguir»: lo pausado queda a la vista y se avisa.
      if (await mandar(ruta, cuerpo) && !ocupado) {
        if (fila) await mandar("/api/shady/prs/lote/seguir", {});
        const enFila = ({ pr }: Tarea) => !!fila?.actuales.some((x) => x.producto === pr!.producto && x.numero === pr!.numero);
        for (const x of tareas) if (x.pr && !enFila(x)) await mandar(`/api/shady/prs/${x.id}/arreglar`, { con: x.modelo === "opus" ? "opus" : x.modelo === "chatgpt:gpt-6.3-astra" ? "astra" : x.modelo?.startsWith("chatgpt") ? "chatgpt" : "claude" });
      }
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
      enviar(false);
    }
  }
  return { lote, error, freno, enviando, mandar, liberar };
}

type Modo = "terminar" | "integrar";

/** Integrar en estos repos publica algo por su cuenta: se avisa antes. */
const notasDe = (prs: Elemento[]) => [
  ...(prs.some((e) => notaDeRepo({ ...e, base: "main" }) === "booka") ? ["booka" as const] : []),
  ...(prs.some((e) => e.producto === "geeper") ? ["geeper" as const] : []),
];

/** Junta por clave, en el orden en que aparecen. */
function agrupar<T, K>(lista: T[], clave: (x: T) => K) {
  const grupos = new Map<K, T[]>();
  for (const x of lista) grupos.set(clave(x), [...grupos.get(clave(x)) ?? [], x]);
  return [...grupos];
}

/** Cuántos quedaron en cada situación, y el motivo de los que lo tienen. */
function Resultados({ resultados }: { resultados: ResultadoLote[] }) {
  const t = useTranslations("shady.lote");
  const tPr = useTranslations("shady.pr.insignias");
  const fr = useFraseServidor();
  const { cual } = useNombres();
  const nombre = (c: ResultadoLote["como"]) => c === "noConviene" || c === "cerrado" || c === "fallo" ? t(`como.${c}`) : tPr(c);
  const avisos = resultados.filter((r) => r.nota);
  return <>
    {!!resultados.length && <ul className="flex flex-wrap gap-2">
      {agrupar(resultados, (r) => r.como).map(([c, l]) => <li key={c} className="pastilla-sutil text-xs" title={l.map(cual).join(", ")}>{nombre(c)} · {l.length}</li>)}
    </ul>}
    {!!avisos.length && <details><summary className="cursor-pointer text-sm text-enlace">{t("avisos")}</summary>
      <ul className="mt-2 space-y-1 text-sm">{avisos.map((r) => <li key={cual(r)} className="break-words"><b>{cual(r)}</b>: {fr(r.nota!)}</li>)}</ul>
    </details>}
  </>;
}

function Avance({ lote, enviando, detener }: { lote: LotePrs; enviando: boolean; detener: () => void }) {
  const t = useTranslations("shady.lote");
  const { cual } = useNombres();
  const { actuales, resultados } = lote;
  const faltan = lote.pendientes.length + actuales.length;
  const que = (p: LotePrs["actuales"][number]) => ({ que: t(`va.${p.modo}`), cual: cual(p) });
  if (!resultados.length && !faltan) return null;
  return <div className="tarjeta space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="status">
        {lote.estado === "trabajando"
          ? <>
            {actuales.length === 1 && <p className="font-medium">{t("avance", { ...que(actuales[0]!), n: resultados.length + 1, total: resultados.length + faltan })}</p>}
            {actuales.length > 1 && <>
              <p className="font-medium">{t("varios", { n: actuales.length, hechos: resultados.length, total: resultados.length + faltan })}</p>
              <ul className="my-1 space-y-0.5 text-sm">{actuales.map((p) => <li key={cual(p)}>{t("uno", que(p))}</li>)}</ul>
            </>}
            <p className="text-sm text-tenue">{t(lote.sinMemoria ? "sinMemoria" : "sola")}</p>
          </>
          : <p className="font-medium">{t(`corte.${lote.estado}`)}{faltan > 0 && ` ${t("faltaron", { n: faltan })}`}</p>}
      </div>
      {lote.estado === "trabajando" && <button type="button" className="boton" disabled={enviando} onClick={detener}>{t("detener")}</button>}
    </div>
    <Resultados resultados={resultados} />
  </div>;
}

/** Cuántos PR de la fila van a la vez. Se puede cambiar mientras trabaja. */
function ALaVez({ lote, enviando, elegir }: { lote: LotePrs | null; enviando: boolean; elegir: (aLaVez: number) => void }) {
  const t = useTranslations("shady.lote.aLaVez");
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <label className="flex items-center gap-2">{t("cuantos")}
      <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-base tabular-nums sm:text-sm" value={lote?.aLaVez ?? 1} disabled={enviando} onChange={(ev) => elegir(Number(ev.target.value))}>
        {Array.from({ length: MAX_A_LA_VEZ }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select>
    </label>
    <span className="text-tenue">{t("nota")}</span>
  </div>;
}

function Confirmar({ modo, prs, cierra, enviando, empezar, cerrar }: { modo: Modo; prs: Elemento[]; cierra: Elemento[]; enviando: boolean; empezar: (con: ConQuien) => void; cerrar: () => void }) {
  const t = useTranslations("shady.lote");
  const tPr = useTranslations("shady.pr");
  const { nombre, cual } = useNombres();
  const [con, elegir] = useState<ConQuien>("claude");
  return <div className="tarjeta max-w-3xl space-y-3 p-4">
    <p className="font-semibold">{t(`${modo}.titulo`, { n: prs.length })}</p>
    <p className="text-sm text-tenue">{agrupar(prs, (e) => e.producto).map(([p, l]) => `${nombre(p)} ${l.length}`).join(" · ")}</p>
    {prs.length > 0 && <><p className="text-sm">{t(`${modo}.que`)}</p><p className="text-sm">{t(`${modo}.gasto`)}</p></>}
    {cierra.length > 0 && <p className="text-sm">{t("cierra", { n: cierra.length, cuales: cierra.map(cual).join(", ") })}</p>}
    {modo === "integrar" && notasDe(prs).map((p) => <p key={p} className="text-sm text-amber-400">{t(`notas.${p}`)}</p>)}
    <label className="flex flex-wrap items-center gap-2 text-sm text-tenue">{tPr("quien")}
      <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" value={con} onChange={(ev) => elegir(ev.target.value as ConQuien)}>
        <option value="claude">{tPr("claude")}</option><option value="chatgpt">ChatGPT</option>
        <option value="opus">Claude Opus 5.6</option><option value="astra">GPT 6.3 Astra</option>
      </select>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => empezar(con)}>{t(`${modo}.si`)}</button>
      <button type="button" className="boton" onClick={cerrar}>{t("no")}</button>
    </div>
  </div>;
}

export function LoteDePrs({ productos, grupos, cierra, control: { lote, error, freno, enviando, mandar, liberar } }: { productos: RepoSeguido[]; grupos: Record<Modo, Elemento[]>; /** Los que el plan dice que no conviene integrar: «Integrar todo» los cierra. */ cierra: Elemento[]; control: ReturnType<typeof useLote> }) {
  const t = useTranslations("shady.lote");
  const fr = useFraseServidor();
  const [modo, preguntar] = useState<Modo | null>(null);

  const cierran = (m: Modo) => m === "integrar" ? cierra : [];
  const mandarFila = (que: Modo | "cerrar", con: ConQuien, prs: Elemento[]) =>
    !prs.length || mandar("/api/shady/prs/lote", { modo: que, con, prs: prs.map(({ producto, numero }) => ({ producto, numero })) });
  async function empezar(con: ConQuien) {
    if (modo && await mandarFila(modo, con, grupos[modo]) && await mandarFila("cerrar", con, cierran(modo))) preguntar(null);
  }

  return <Productos value={productos}>
    {error && <Aviso tipo="error">{fr(error)}</Aviso>}
    {freno && <div className="tarjeta max-w-3xl space-y-3 p-4" role="alert">
      <p className="font-semibold">{t("freno.titulo")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">{freno.lote && <li>{t("freno.fila", { n: freno.lote.actuales.length + freno.lote.pendientes.length })}</li>}{freno.tareas.map((x) => <li key={x.id}><span className="line-clamp-2 break-words">{x.pedido}</span></li>)}</ul>
      <p className="text-sm text-tenue">{t("freno.que")}</p>
      <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => void liberar(freno)}>{t(enviando ? "freno.espera" : "freno.boton")}</button>
    </div>}
    {modo && grupos[modo].length + cierran(modo).length > 0
      ? <Confirmar modo={modo} prs={grupos[modo]} cierra={cierran(modo)} enviando={enviando} empezar={(con) => void empezar(con)} cerrar={() => preguntar(null)} />
      : <div className="flex flex-wrap gap-2">
        {(["terminar", "integrar"] as const).map((m) => grupos[m].length + cierran(m).length > 0 && <button key={m} type="button" className="boton" onClick={() => preguntar(m)}>{t(`${m}.boton`, { n: grupos[m].length + cierran(m).length })}</button>)}
      </div>}
    <ALaVez lote={lote} enviando={enviando} elegir={(aLaVez) => void mandar("/api/shady/prs/lote/cuantos", { aLaVez })} />
    {lote && <Avance lote={lote} enviando={enviando} detener={() => void mandar("/api/shady/prs/lote/detener", {})} />}
  </Productos>;;
}
