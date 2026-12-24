"use client";
/** La fila de PR del tablero: su avance y los dos botones para todos los que se ven, cada uno con una confirmación. */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { Elemento } from "@/servicios/shady/github";
import type { ConQuien, LotePrs, ResultadoLote } from "@/servicios/shady/prs";
import { VERSION_SHADY } from "@/servicios/shady/texto";
import { Aviso, pedir, postJson } from "./comun";
import type { Tarea } from "./shady-detalle";
import { NOMBRES } from "./shady-pr";

const cual = (p: Pick<Elemento, "producto" | "numero">) => `${NOMBRES[p.producto]} #${p.numero}`;

type Freno = { tareas: Pick<Tarea, "id" | "pedido">[]; ruta: string; cuerpo: object };

/** ShadyAI corre una versión anterior y no se puede actualizar mientras trabaja: qué lo ocupa, para que la persona decida. */
async function queFrena(): Promise<Freno["tareas"]> {
  const { version, trabajando } = await pedir<{ version?: number; trabajando?: boolean }>("/api/shady/estado");
  if (!trabajando || (version ?? 1) >= VERSION_SHADY) return [];
  return (await pedir<{ tareas: Tarea[] }>("/api/shady/tareas")).tareas.filter((x) => x.estado === "trabajando");
}

export function useLote() {
  const [freno, frenar] = useState<Freno | null>(null);
  const [lote, cambiar] = useState<LotePrs | null>(null);
  const [error, fallo] = useState("");
  const [enviando, enviar] = useState(false);
  useEffect(() => {
    let vivo = true;
    const traer = () => { if (!document.hidden) pedir<{ lote: LotePrs | null }>("/api/shady/prs/lote").then((r) => { if (vivo) cambiar(r.lote); }, () => { /* ShadyAI apagado o de antes: el tablero se ve igual */ }); };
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
      if (r.lote) cambiar(r.lote);
      return true;
    } catch (err) {
      const tareas = await queFrena().catch(() => []);
      if (tareas.length) frenar({ tareas, ruta, cuerpo });
      else fallo(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      enviar(false);
    }
  }, []);
  /** Detiene lo que frena la actualización, espera a que ShadyAI vuelva y repite lo que se había pedido. */
  async function liberar({ tareas, ruta, cuerpo }: Freno) {
    enviar(true);
    try {
      for (const { id } of tareas) await postJson(`/api/shady/tareas/${id}/detener`, {});
      // Leer el estado ya lo actualiza en cuanto queda libre.
      for (let i = 0; i < 30 && (await queFrena().catch(() => tareas)).length; i++) await new Promise((r) => setTimeout(r, 1000));
      await mandar(ruta, cuerpo);
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
      enviar(false);
    }
  }
  return { lote, error, freno, enviando, mandar, liberar };
}

type Modo = "terminar" | "integrar";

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
  const { actual, resultados } = lote;
  const faltan = lote.pendientes.length + (actual ? 1 : 0);
  return <div className="tarjeta space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="status">
        {lote.estado === "trabajando"
          ? <>{actual && <p className="font-medium">{t("avance", { que: t(`va.${actual.modo}`), cual: cual(actual), n: resultados.length + 1, total: resultados.length + faltan })}</p>}<p className="text-sm text-tenue">{t("sola")}</p></>
          : <p className="font-medium">{t(`corte.${lote.estado}`)}{faltan > 0 && ` ${t("faltaron", { n: faltan })}`}</p>}
      </div>
      {lote.estado === "trabajando" && <button type="button" className="boton" disabled={enviando} onClick={detener}>{t("detener")}</button>}
    </div>
    <Resultados resultados={resultados} />
  </div>;
}

function Confirmar({ modo, prs, cierra, enviando, empezar, cerrar }: { modo: Modo; prs: Elemento[]; cierra: Elemento[]; enviando: boolean; empezar: (con: ConQuien) => void; cerrar: () => void }) {
  const t = useTranslations("shady.lote");
  const tPr = useTranslations("shady.pr");
  const [con, elegir] = useState<ConQuien>("claude");
  return <div className="tarjeta max-w-3xl space-y-3 p-4">
    <p className="font-semibold">{t(`${modo}.titulo`, { n: prs.length })}</p>
    <p className="text-sm text-tenue">{agrupar(prs, (e) => e.producto).map(([p, l]) => `${NOMBRES[p]} ${l.length}`).join(" · ")}</p>
    {prs.length > 0 && <><p className="text-sm">{t(`${modo}.que`)}</p><p className="text-sm">{t(`${modo}.gasto`)}</p></>}
    {cierra.length > 0 && <p className="text-sm">{t("cierra", { n: cierra.length, cuales: cierra.map(cual).join(", ") })}</p>}
    {modo === "integrar" && (["booka", "geeper"] as const).filter((p) => prs.some((e) => e.producto === p)).map((p) => <p key={p} className="text-sm text-amber-400">{t(`notas.${p}`)}</p>)}
    <label className="flex flex-wrap items-center gap-2 text-sm text-tenue">{tPr("quien")}
      <select className="rounded-lg border border-current/15 bg-fondo px-3 py-2 text-sm" value={con} onChange={(ev) => elegir(ev.target.value as ConQuien)}>
        <option value="claude">{tPr("claude")}</option><option value="chatgpt">ChatGPT</option>
      </select>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => empezar(con)}>{t(`${modo}.si`)}</button>
      <button type="button" className="boton" onClick={cerrar}>{t("no")}</button>
    </div>
  </div>;
}

export function LoteDePrs({ grupos, cierra, control: { lote, error, freno, enviando, mandar, liberar } }: { grupos: Record<Modo, Elemento[]>; /** Los que el plan dice que no conviene integrar: «Integrar todo» los cierra. */ cierra: Elemento[]; control: ReturnType<typeof useLote> }) {
  const t = useTranslations("shady.lote");
  const fr = useFraseServidor();
  const [modo, preguntar] = useState<Modo | null>(null);

  const cierran = (m: Modo) => m === "integrar" ? cierra : [];
  const mandarFila = (que: Modo | "cerrar", con: ConQuien, prs: Elemento[]) =>
    !prs.length || mandar("/api/shady/prs/lote", { modo: que, con, prs: prs.map(({ producto, numero }) => ({ producto, numero })) });
  async function empezar(con: ConQuien) {
    if (modo && await mandarFila(modo, con, grupos[modo]) && await mandarFila("cerrar", con, cierran(modo))) preguntar(null);
  }

  return <>
    {error && <Aviso tipo="error">{fr(error)}</Aviso>}
    {freno && <div className="tarjeta max-w-3xl space-y-3 p-4" role="alert">
      <p className="font-semibold">{t("freno.titulo")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">{freno.tareas.map((x) => <li key={x.id} className="line-clamp-2 break-words">{x.pedido}</li>)}</ul>
      <p className="text-sm text-tenue">{t("freno.que")}</p>
      <button type="button" className="boton boton-primario" disabled={enviando} onClick={() => void liberar(freno)}>{t(enviando ? "freno.espera" : "freno.boton")}</button>
    </div>}
    {modo && grupos[modo].length + cierran(modo).length > 0
      ? <Confirmar modo={modo} prs={grupos[modo]} cierra={cierran(modo)} enviando={enviando} empezar={(con) => void empezar(con)} cerrar={() => preguntar(null)} />
      : <div className="flex flex-wrap gap-2">
        {(["terminar", "integrar"] as const).map((m) => grupos[m].length + cierran(m).length > 0 && <button key={m} type="button" className="boton" onClick={() => preguntar(m)}>{t(`${m}.boton`, { n: grupos[m].length + cierran(m).length })}</button>)}
      </div>}
    {lote && <Avance lote={lote} enviando={enviando} detener={() => void mandar("/api/shady/prs/lote/detener", {})} />}
  </>;
}
