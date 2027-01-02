"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import type { Informe, Novedad } from "@/lib/novedades";
import { Aviso, fecha, pedir, useSondeo } from "./comun";
import { useRecordar } from "./use-recordar";
import { usePaginado } from "./ventanas";

const QUE_HACER = ["web", "binario", "codigo", "servicio"] as const;

/** Lo que Claude tiene que hacer con una fuente: la frase para pegarle. */
const pedido = (n: Novedad) => `/novedades ${n.id}`;

/** Novedades de los repos de los que salió Geeper (docs/fuentes.json): versiones nuevas y commits desde la última revisión. */
export function Novedades() {
  const t = useTranslations("ajustes.novedades");
  const { datos, error, recargar } = useSondeo<Informe>("/api/novedades", 60_000, undefined, { recordar: true });
  // Oculta de entrada: es de mantenimiento. Se recuerda si la persona la muestra.
  const [ver, setVer] = useRecordar("geeper:novedades:ver", false);
  const [buscando, setBuscando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  async function buscarAhora() {
    setBuscando(true);
    setMsg(null);
    try {
      await pedir("/api/novedades?ahora=1");
      await recargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBuscando(false);
    }
  }

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(t);
    } catch {
      setCopiado(null);
    }
  }

  const { con, enEspera, errores } = repartir(datos);
  const { pagina, botones } = usePaginado(con, [6, 3]);

  return (
    <section aria-labelledby="titulo-novedades" className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 id="titulo-novedades" className="font-medium">{t("titulo")}</h2>
        {datos && <span className="text-xs text-tenue">{t("revisado", { fecha: fecha(datos.fecha) })}</span>}
        {!ver && con.length > 0 && <span className="text-xs text-tenue">{t("cuantas", { n: con.length })}</span>}
        <button type="button" className="boton ml-auto py-1 text-xs" aria-expanded={ver} aria-controls="lista-novedades" onClick={() => setVer(!ver)}>{ver ? t("ocultar") : t("mostrar")}</button>
        {ver && <button type="button" className="boton py-1 text-xs" disabled={buscando} onClick={() => void buscarAhora()}>{buscando ? t("buscando") : t("buscarAhora")}</button>}
      </div>
      {ver && <div id="lista-novedades" className="space-y-3">
      <p className="text-sm text-tenue">
        {t.rich("intro", { media: (c) => <Link href="/media" className="underline">{c}</Link> })}
      </p>
      {error && <Aviso tipo="error">{t("errorLeer", { error })}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {datos && !con.length && <Aviso tipo="ok">{t("alDia")}</Aviso>}
      <ul className="space-y-2">
        {pagina.map((n) => <FilaNovedad key={n.id} n={n} copiado={copiado === pedido(n)} alCopiar={() => void copiar(pedido(n))} />)}
      </ul>
      {botones}
      <SinRevisar enEspera={enEspera} errores={errores} limiteHasta={datos?.limiteHasta} />
      </div>}
    </section>
  );
}

/** Lo que hay que contar: las fuentes con algo nuevo, cuántas esperan a GitHub y las que no se pudieron revisar. */
function repartir(datos: Informe | null) {
  const todas = datos?.novedades ?? [];
  return {
    con: todas.filter((n) => n.nuevas.length || n.commits.length),
    enEspera: todas.filter((n) => n.enEspera).length,
    errores: todas.filter((n) => n.error && !n.enEspera),
  };
}

function FilaNovedad({ n, copiado, alCopiar }: { n: Novedad; copiado: boolean; alCopiar: () => void }) {
  const t = useTranslations("ajustes.novedades");
  const soloWeb = n.como.length === 1 && n.como[0] === "web";
  return (
    <li className="tarjeta space-y-1.5 p-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <a href={`https://github.com/${n.repo}`} target="_blank" rel="noreferrer" className="font-medium underline">{n.repo}</a>
        {n.nuevas[0] && <span className="rounded bg-sky-900 px-1.5 text-xs">{t("nueva", { version: n.nuevas[0].version })}{n.base.version ? t("usamos", { version: n.base.version }) : ""}</span>}
        {n.commits.length > 0 && <span className="rounded bg-slate-700 px-1.5 text-xs">{t("cambiosDesde", { n: n.commits.length, mas: n.masCommits ? "+" : "", fecha: n.base.revisado })}</span>}
      </div>
      <p className="text-xs text-tenue">{t("enGeeper", { que: n.que })}</p>
      <p className="text-xs">{n.como.filter((c): c is (typeof QUE_HACER)[number] => (QUE_HACER as readonly string[]).includes(c)).map((c) => t(`queHacer.${c}`)).join(" ")}</p>
      <NotasVersiones nuevas={n.nuevas} />
      <CambiosCodigo commits={n.commits} />
      {soloWeb ? (
        <Link href="/media" className="inline-block text-xs underline">{t("actualizarMedia")}</Link>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-tenue">{t("pideleClaude")}</span>
          <code className="rounded bg-black/40 px-1.5 py-0.5">{pedido(n)}</code>
          <button type="button" className="underline" onClick={alCopiar}>{copiado ? t("copiado") : t("copiar")}</button>
        </div>
      )}
    </li>
  );
}

function NotasVersiones({ nuevas }: { nuevas: Novedad["nuevas"] }) {
  const t = useTranslations("ajustes.novedades");
  if (!nuevas.length) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-tenue">{t("notasDe", { n: nuevas.length })}</summary>
      {nuevas.slice(0, 5).map((r) => (
        <div key={r.version} className="mt-2">
          <a href={r.url} target="_blank" rel="noreferrer" className="font-medium underline">{r.version}</a> <span className="text-tenue">{r.fecha}</span>
          {r.notas && <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2 font-sans">{r.notas.slice(0, 1500)}</pre>}
        </div>
      ))}
    </details>
  );
}

function CambiosCodigo({ commits }: { commits: Novedad["commits"] }) {
  const t = useTranslations("ajustes.novedades");
  if (!commits.length) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-tenue">{t("cambiosCodigo")}</summary>
      <ul className="mt-1 space-y-0.5">
        {commits.slice(0, 15).map((c) => (
          <li key={c.sha}><a href={c.url} target="_blank" rel="noreferrer" className="font-mono underline">{c.sha}</a> <span className="text-tenue">{c.fecha}</span> {c.mensaje}</li>
        ))}
      </ul>
    </details>
  );
}

/** Las fuentes que GitHub no dejó revisar, por falta de cupo o por un error. */
function SinRevisar({ enEspera, errores, limiteHasta }: { enEspera: number; errores: Novedad[]; limiteHasta?: string }) {
  const t = useTranslations("ajustes.novedades");
  const fr = useFraseServidor();
  return (
    <>
      {enEspera > 0 && <p className="text-xs text-tenue">{t("enEspera", { n: enEspera, hora: limiteHasta ? fecha(limiteHasta) : "" })}</p>}
      {errores.length > 0 && <p className="text-xs text-amber-200">{t("noRevisar", { lista: errores.map((n) => `${n.repo} (${fr(n.error ?? "", true)})`).join("; ") })}</p>}
    </>
  );
}
