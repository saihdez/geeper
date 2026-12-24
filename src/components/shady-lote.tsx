"use client";
/** La fila de PR del tablero: su avance y los dos botones para todos los que se ven, cada uno con una confirmación. */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { Elemento } from "@/servicios/shady/github";
import type { ConQuien, LotePrs, ResultadoLote } from "@/servicios/shady/prs";
import { Aviso, pedir, postJson } from "./comun";
import { NOMBRES } from "./shady-pr";

const cual = (p: Pick<Elemento, "producto" | "numero">) => `${NOMBRES[p.producto]} #${p.numero}`;

export function useLote() {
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
    try {
      const r = await postJson<{ lote?: LotePrs }>(ruta, cuerpo);
      if (r.lote) cambiar(r.lote);
      return true;
    } catch (err) {
      fallo(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      enviar(false);
    }
  }, []);
  return { lote, error, enviando, mandar };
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
  const nombre = (c: ResultadoLote["como"]) => c === "noConviene" || c === "fallo" ? t(`como.${c}`) : tPr(c);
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

function Confirmar({ modo, prs, enviando, empezar, cerrar }: { modo: Modo; prs: Elemento[]; enviando: boolean; empezar: (con: ConQuien) => void; cerrar: () => void }) {
  const t = useTranslations("shady.lote");
  const tPr = useTranslations("shady.pr");
  const [con, elegir] = useState<ConQuien>("claude");
  return <div className="tarjeta max-w-3xl space-y-3 p-4">
    <p className="font-semibold">{t(`${modo}.titulo`, { n: prs.length })}</p>
    <p className="text-sm text-tenue">{agrupar(prs, (e) => e.producto).map(([p, l]) => `${NOMBRES[p]} ${l.length}`).join(" · ")}</p>
    <p className="text-sm">{t(`${modo}.que`)}</p>
    <p className="text-sm">{t(`${modo}.gasto`)}</p>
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

export function LoteDePrs({ grupos, control: { lote, error, enviando, mandar } }: { grupos: Record<Modo, Elemento[]>; control: ReturnType<typeof useLote> }) {
  const t = useTranslations("shady.lote");
  const fr = useFraseServidor();
  const [modo, preguntar] = useState<Modo | null>(null);

  async function empezar(con: ConQuien) {
    if (modo && await mandar("/api/shady/prs/lote", { modo, con, prs: grupos[modo].map(({ producto, numero }) => ({ producto, numero })) })) preguntar(null);
  }

  return <>
    {error && <Aviso tipo="error">{fr(error)}</Aviso>}
    {modo && grupos[modo].length > 0
      ? <Confirmar modo={modo} prs={grupos[modo]} enviando={enviando} empezar={(con) => void empezar(con)} cerrar={() => preguntar(null)} />
      : <div className="flex flex-wrap gap-2">
        {(["terminar", "integrar"] as const).map((m) => grupos[m].length > 0 && <button key={m} type="button" className="boton" onClick={() => preguntar(m)}>{t(`${m}.boton`, { n: grupos[m].length })}</button>)}
      </div>}
    {lote && <Avance lote={lote} enviando={enviando} detener={() => void mandar("/api/shady/prs/lote/detener", {})} />}
  </>;
}
