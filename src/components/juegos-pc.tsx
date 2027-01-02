"use client";
/**
 * «Los juegos de tu computadora» (dentro de Juegos): Geeper revisa los juegos instalados y, en los que se
 * puede, les pone un complemento que hace que la cámara siga al mouse más rápido (servicios/juegos-pc.ts).
 */
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { JuegoPc, Veredicto } from "@/servicios/juegos-pc";
import { Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";

interface Datos { juegos: JuegoPc[]; tieneNvidia: boolean }
interface Resultado { juego: JuegoPc; faltaNvidia: boolean }

const INSTALADOR = "https://github.com/chasmlol/reflex2-framewarp-reshade/releases/latest";
/** Color de la etiqueta de cada veredicto; el texto es «juegosPc.etiqueta.<veredicto>». */
const COLOR: Record<Veredicto, string> = {
  puesto: "bg-emerald-800 text-white",
  listo: "bg-cyan-700 text-white",
  "no-sirve": "bg-slate-700 text-slate-200",
  "otro-cambio": "bg-slate-700 text-slate-200",
  "en-linea": "bg-amber-800 text-white",
  tienda: "bg-slate-700 text-slate-200",
  "sin-dlss": "bg-slate-700 text-slate-200",
};

function FaltaNvidia() {
  const t = useTranslations("escenas.juegosPc");
  return (
    <Aviso tipo="alerta">
      <details>
      <summary className="cursor-pointer font-medium">{t("faltaTitulo")}</summary>
      <p className="mt-1">{t("faltaExplica")}</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>{t("falta1")}</li>
        <li>{t.rich("falta2", { a: (c) => <a className="underline" href={INSTALADOR} target="_blank" rel="noreferrer">{c}</a> })}</li>
        <li>{t("falta3")}</li>
        <li>{t("falta4")}</li>
      </ol>
      </details>
    </Aviso>
  );
}

function Pasos() {
  const t = useTranslations("escenas.juegosPc");
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>{t("paso1")}</li>
      <li>{t("paso2")}</li>
      <li>{t("paso3")}</li>
    </ol>
  );
}

export function JuegosPc() {
  const t = useTranslations("escenas.juegosPc");
  const { datos, error, recargar } = useSondeo<Datos>("/api/juegos-pc", 120_000, undefined, { recordar: true });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [buscando, setBuscando] = useState(false);

  async function hacer(j: JuegoPc, accion: "poner" | "quitar") {
    setOcupado(j.id);
    setMsg(null);
    try {
      await postJson<Resultado>("/api/juegos-pc", { id: j.id, accion });
      setMsg({ tipo: "ok", texto: t(accion === "poner" ? "okPuesto" : "okQuitado", { nombre: j.nombre }) });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : t("errorHacer") });
    }
    await recargar();
    setOcupado(null);
  }

  async function buscar() {
    setBuscando(true);
    setMsg(null);
    await pedir<Datos>("/api/juegos-pc?fresco=1").catch(() => null);
    await recargar();
    setBuscando(false);
  }

  const puestos = datos?.juegos.filter((j) => j.veredicto === "puesto") ?? [];
  const faltaNvidia = puestos.some((j) => j.faltaNvidia);
  const { pagina, botones } = usePaginado(datos?.juegos ?? [], [6, 3]);

  return (
    <div className="space-y-3 lg:space-y-5">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos">{t("volver")}</Link></p>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue max-sm:hidden">
          {t("intro")}
        </p>
      </div>
      {error && <Aviso tipo="error">{t("errorLista", { error })}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {!datos && !error && <Cargando>{t("buscando")}</Cargando>}
      {datos && faltaNvidia && <FaltaNvidia />}
      {datos && puestos.length > 0 && (
        <details className="tarjeta space-y-2 p-3">
          <summary className="cursor-pointer font-medium">{t("queHacer")}</summary>
          <Pasos />
        </details>
      )}
      {datos && (
        <section aria-labelledby="titulo-lista" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="titulo-lista" className="font-medium">{t("tusJuegos")}</h2>
            <button type="button" className="boton" disabled={buscando} onClick={() => void buscar()}>{buscando ? t("buscandoBoton") : t("buscarOtraVez")}</button>
          </div>
          {datos.juegos.length === 0 && <p className="text-sm text-tenue">{t("sinJuegos")}</p>}
          <ul className="grid gap-2 lg:grid-cols-2">
            {pagina.map((j) => {
              return (
                <li key={j.id} className="tarjeta flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium">{j.nombre}</span>
                      <span className={`rounded px-1.5 py-0.5 text-xs ${COLOR[j.veredicto]}`}>{t(`etiqueta.${j.veredicto}`)}</span>
                    </p>
                    <p className="mt-1 text-sm text-tenue max-sm:line-clamp-3">{t(`motivo.${j.veredicto}`)}</p>
                    {(j.veredicto === "listo" || j.veredicto === "puesto") && !j.probado && (
                      <p className="mt-1 text-xs text-tenue">
                        {t(j.enPruebas ? "enPruebas" : "soloCyberpunk")}
                      </p>
                    )}
                  </div>
                  {j.veredicto === "listo" && (
                    <button type="button" className="boton boton-primario" disabled={ocupado !== null} onClick={() => void hacer(j, "poner")}>
                      {ocupado === j.id ? t("poniendo") : t("poner")}
                    </button>
                  )}
                  {j.veredicto === "puesto" && (
                    <button type="button" className="boton" disabled={ocupado !== null} onClick={() => void hacer(j, "quitar")}>
                      {ocupado === j.id ? t("quitando") : t("quitar")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {botones}
          <p className="text-xs text-tenue">{t("cierraElJuego")}</p>
        </section>
      )}
    </div>
  );
}

// --- En la biblioteca de Juegos: los instalados --------------------------------------------------

interface Ideas { nombre: string; tipo: string; mecanicas: string[]; ideas: { titulo: string; descripcion: string }[] }

/**
 * Los juegos instalados, dentro de «Juegos»: abrirlos y sacar de ellos ideas para un juego propio.
 * `alElegirIdea` lleva la idea al creador de juegos; sin él (falta preparar Juegos) las ideas sólo se leen.
 */
export function JuegosInstalados({ alElegirIdea }: { alElegirIdea?: (texto: string) => void }) {
  const t = useTranslations("escenas.juegosPc");
  const { datos, error } = useSondeo<Datos>("/api/juegos-pc", 300_000, undefined, { recordar: true });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ideas, setIdeas] = useState<(Ideas & { id: string }) | null>(null);
  const { pagina, botones } = usePaginado(datos?.juegos ?? [], [9, 6]);

  async function abrir(j: JuegoPc) {
    setOcupado(`abrir:${j.id}`);
    setMsg(null);
    try {
      await postJson("/api/juegos-pc", { id: j.id, accion: "abrir" });
      setMsg({ tipo: "ok", texto: t("abriendoOk", { nombre: j.nombre }) });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : t("errorAbrir") });
    }
    setOcupado(null);
  }

  async function pedirIdeas(j: JuegoPc) {
    setOcupado(`ideas:${j.id}`);
    setMsg(null);
    setIdeas(null);
    try {
      setIdeas({ ...(await postJson<Ideas>("/api/juegos-pc", { id: j.id, accion: "ideas" })), id: j.id });
    } catch (e) {
      setMsg({ tipo: "error", texto: e instanceof Error ? e.message : t("errorIdeas") });
    }
    setOcupado(null);
  }

  return (
    <section aria-labelledby="titulo-instalados" className="space-y-2">
      <h2 id="titulo-instalados" className="scroll-mt-4 font-medium max-sm:sr-only">{t("instalados")}</h2>
      <p className="max-w-3xl text-sm text-tenue max-sm:hidden">
        {t("instaladosIntro")}
      </p>
      {error && <Aviso tipo="error">{t("errorLista", { error })}</Aviso>}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {!datos && !error && <div className="min-h-24"><Cargando>{t("buscandoInstalados")}</Cargando></div>}
      {datos && datos.juegos.length === 0 && <p className="text-sm text-tenue">{t("sinJuegos")}</p>}
      {datos && datos.juegos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
          {pagina.map((j) => (
            <li key={j.id} className={`tarjeta flex min-w-0 flex-col gap-2 p-3 max-sm:gap-1${ideas?.id === j.id ? " max-sm:col-span-2" : ""}`}>
              <p className="break-words font-medium max-sm:line-clamp-2 max-sm:text-sm">{j.nombre}</p>
              <p className="text-xs text-tenue">
                {t(`tienda.${j.tienda}`)}
                {j.veredicto === "puesto" && <> · <Link className="underline" href="/juegos/pc">{t("camaraPuesta")}</Link></>}
                {j.veredicto === "listo" && <> · <Link className="underline" href="/juegos/pc">{t("camaraSePuede")}</Link></>}
              </p>
              <div className="mt-auto flex flex-wrap gap-2 max-sm:gap-1">
                {j.sePuedeAbrir
                  ? <button type="button" className="boton boton-primario text-sm max-sm:text-xs" disabled={ocupado !== null} onClick={() => void abrir(j)}>{ocupado === `abrir:${j.id}` ? t("abriendo") : t("abrir")}</button>
                  : <span className="text-xs text-tenue">{t("seAbreXbox")}</span>}
                <button type="button" className="boton text-sm max-sm:text-xs" disabled={ocupado !== null} onClick={() => void pedirIdeas(j)}>
                  {ocupado === `ideas:${j.id}` ? t("pensando") : t("ideasBoton")}
                </button>
              </div>
              {ocupado === `ideas:${j.id}` && <p className="text-xs text-tenue" role="status">{t("despertando")}</p>}
              {ideas?.id === j.id && (
                <div className="space-y-2 border-t border-slate-700 pt-2 text-sm">
                  <p><span className="text-tenue">{t("es")}</span> {ideas.tipo}</p>
                  {ideas.mecanicas.length > 0 && <p className="text-xs text-tenue">{ideas.mecanicas.join(" · ")}</p>}
                  <ul className="space-y-2">
                    {ideas.ideas.map((i) => (
                      <li key={i.titulo} className="rounded border border-slate-700 p-2">
                        <p className="font-medium">{i.titulo}</p>
                        <p className="mt-1 text-xs">{i.descripcion}</p>
                        {alElegirIdea && <button type="button" className="boton mt-2 text-xs" onClick={() => alElegirIdea(i.descripcion)}>{t("usarIdea")}</button>}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-tenue">{t("juegosNuevos")}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {botones}
    </section>
  );
}
