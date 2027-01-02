"use client";
/** Sistema → «En línea»: las páginas de la persona, si abren y desde cuándo no (src/lib/vigia.ts). */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { idiomaFormato } from "@/lib/formato";
import { certificadoPorVencer, porcentaje, type EstadoPagina, type PaginaVigilada, type Vigia } from "@/lib/vigia";
import { Aviso, Cargando, haceCuanto, postJson, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";

type Respuesta = Vigia & { sinInternet: boolean };
const PUNTO = { bien: "bg-emerald-400", dudosa: "bg-amber-300", caida: "bg-red-400", nueva: "bg-slate-500" } as const;

function Historia({ e }: { e: EstadoPagina }) {
  const t = useTranslations("ajustes.enLinea");
  return (
    <span role="img" aria-label={t("historia", { n: e.ultimas.length, bien: e.ultimas.filter(Boolean).length })} className="flex h-5 w-[148px] shrink-0 items-end justify-end gap-0.5 max-sm:hidden">
      {e.ultimas.map((ok, i) => <span key={i} className={`w-[3px] rounded-sm ${ok ? "h-3 bg-emerald-400/70" : "h-5 bg-red-400"}`} />)}
    </span>
  );
}

function Pagina({ p, quitar, ocupado }: { p: PaginaVigilada; quitar: () => void; ocupado: boolean }) {
  const t = useTranslations("ajustes.enLinea");
  const [ahora] = useState(() => Date.now());
  const e = p.estado;
  const cual = e?.estado ?? "nueva";
  const dias = e ? certificadoPorVencer(e, ahora) : null;
  return (
    <li className="tarjeta flex items-center gap-3 p-3 text-sm">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${PUNTO[cual]}`} />
      <div className="min-w-0 grow space-y-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium [overflow-wrap:anywhere]">{p.nombre}</span>
          <span className={cual === "caida" ? "text-red-400" : "text-tenue"}>{t(`estado.${cual}`)}</span>
        </p>
        <a href={p.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-tenue underline">{p.url.replace(/^https?:\/\/(www\.)?|\/$/g, "")}</a>
        {e && e.estado !== "bien" && e.motivo && (
          <p className="text-xs">{t(`motivo.${e.motivo}`, { codigo: e.codigo ?? 0 })}{e.desde && ` ${t("desde", { cuando: haceCuanto(e.desde) })}.`}</p>
        )}
        {e?.estado === "bien" && e.ms !== undefined && (
          <p className="text-xs tabular-nums text-tenue">{t("detalle", { porcentaje: porcentaje(e).toLocaleString(idiomaFormato()), tiempo: (e.ms / 1000).toLocaleString(idiomaFormato(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</p>
        )}
        {dias !== null && <p className="text-xs text-amber-300">{t("certificado", { dias })}</p>}
      </div>
      {e && <Historia e={e} />}
      <button type="button" className="boton h-10 w-10 shrink-0 justify-center p-0!" aria-label={t("quitar", { nombre: p.nombre })} title={t("quitar", { nombre: p.nombre })} disabled={ocupado} onClick={quitar}>
        <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m4 4 8 8M12 4l-8 8" /></svg>
      </button>
    </li>
  );
}

const GRAVEDAD = { caida: 0, dudosa: 1, nueva: 2, bien: 3 } as const;

export function EnLinea() {
  const t = useTranslations("ajustes.enLinea");
  const { datos: sondeo, error: errorSondeo, recargar } = useSondeo<Respuesta>("/api/sistema/vigia", 30_000);
  const [texto, setTexto] = useState("");
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paginas = [...(sondeo?.paginas ?? [])].sort((a, b) => GRAVEDAD[a.estado?.estado ?? "nueva"] - GRAVEDAD[b.estado?.estado ?? "nueva"]);
  const { pagina, botones } = usePaginado(paginas, [5, 3]);
  const caidas = paginas.filter((p) => p.estado?.estado === "caida");
  const todasBien = paginas.length > 0 && paginas.every((p) => p.estado?.estado === "bien");

  async function pedirCambio(cuerpo: { accion: string } & Record<string, unknown>) {
    setHaciendo(cuerpo.accion);
    setError(null);
    try {
      const r = await postJson<Respuesta>("/api/sistema/vigia", cuerpo);
      if (r.sinInternet) setError(t("sinInternet"));
      await recargar();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setHaciendo(null);
    }
  }
  async function sumar(e: React.FormEvent) {
    e.preventDefault();
    if (!(await pedirCambio({ accion: "sumar", texto }))) return;
    setTexto("");
    await pedirCambio({ accion: "revisar" });
  }

  if (!sondeo) return errorSondeo ? <Aviso tipo="error">{errorSondeo}</Aviso> : <Cargando>{t("cargando")}</Cargando>;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">{t("titulo")}</h2>
          <p className="text-sm text-tenue">{t("ayuda")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={sondeo.activa} disabled={haciendo !== null} onChange={(e) => void pedirCambio({ accion: "activar", activa: e.target.checked })} />
            {t("vigilar")}
          </label>
          {paginas.length > 0 && (
            <button type="button" className="boton" disabled={haciendo !== null} onClick={() => void pedirCambio({ accion: "revisar" })}>{haciendo === "revisar" ? t("revisando") : t("revisar")}</button>
          )}
        </div>
      </div>
      <div role="status">
        {caidas.length > 0 ? <Aviso tipo="error">{t("caidas", { n: caidas.length, lista: caidas.map((p) => p.nombre).join(", ") })}</Aviso>
          : !sondeo.activa && paginas.length > 0 ? <Aviso tipo="alerta">{t("pausada")}</Aviso>
          : todasBien ? <Aviso tipo="ok">{t("todas")}</Aviso> : null}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {paginas.length === 0 && <p className="text-sm">{t("vacio")}</p>}
      <ul className="space-y-2">
        {pagina.map((p) => <Pagina key={p.url} p={p} ocupado={haciendo !== null} quitar={() => void pedirCambio({ accion: "quitar", url: p.url })} />)}
      </ul>
      {botones}
      <form onSubmit={(e) => void sumar(e)} className="flex flex-wrap items-center gap-2">
        <input className="campo min-w-0 grow sm:max-w-md" aria-label={t("direccion")} aria-describedby="en-linea-ayuda" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={t("ejemplo")} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="boton boton-primario" disabled={!texto.trim() || haciendo !== null}>{t("sumar")}</button>
        <span id="en-linea-ayuda" className="text-xs text-tenue max-sm:basis-full">{t("ayudaSumar")}</span>
      </form>
    </section>
  );
}
