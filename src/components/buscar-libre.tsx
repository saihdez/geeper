"use client";
/**
 * «Buscar en internet»: fotos y sonidos libres (Wikimedia Commons y Openverse) sin salir de donde está la persona. Se abre
 * ya buscando lo sugerido; se elige mirando o escuchando, y quien la usa decide dónde va lo elegido.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { MedioLibre } from "@/lib/medios-libres";
import { componiendo } from "@/lib/teclado";
import { ruta } from "@/lib/web";
import { Aviso, numero, pedir, postJson } from "./comun";
import { Ventana } from "./ventana";

interface Cuenta { cuenta: "no" | "correo" | "lista"; quedan: number | null }
interface Respuesta { busqueda: string; buscado: string; fallo: boolean; medios: MedioLibre[]; openverse: Cuenta }
type Resultado = MedioLibre & { busqueda: string };

export interface PropsBuscarLibre {
  tipo: "imagen" | "audio";
  uso?: "musica" | "efecto";
  /** Sólo lo que no pide nombrar al autor: donde no hay lugar para escribirlo. */
  sinCredito?: boolean;
  /** Con qué se abre buscando. */
  sugerida?: string;
  /** Qué dice el botón que la abre y el de cada resultado. */
  texto: string;
  usar: string;
  ocupado?: boolean;
  elegir: (m: Resultado) => Promise<unknown>;
}

const direccion = (m: Resultado, archivo = false) => ruta(`/api/medios-libres/${m.busqueda}/${m.id}${archivo ? "?archivo" : ""}`);

/** Lo elegido como archivo, para las pantallas que suben archivos. */
export async function archivoLibre(m: Resultado): Promise<File> {
  const r = await fetch(direccion(m, true));
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "No pude bajar ese archivo. Elige otro.");
  const b = await r.blob();
  return new File([b], `${m.id}.${m.tipo === "imagen" ? "jpg" : "ogg"}`, { type: b.type });
}

export function BuscarLibre(props: PropsBuscarLibre) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className="boton" disabled={props.ocupado} aria-haspopup="dialog" onClick={() => setAbierta(true)}>{props.texto}</button>
      <Ventana abierta={abierta} cerrar={() => setAbierta(false)} titulo={props.texto} ancho="60rem">
        <Buscador {...props} cerrar={() => setAbierta(false)} />
      </Ventana>
    </>
  );
}

function Buscador({ tipo, uso, sinCredito, sugerida = "", usar, elegir, cerrar }: PropsBuscarLibre & { cerrar: () => void }) {
  const t = useTranslations("mediosLibres");
  const [q, setQ] = useState(sugerida);
  const [r, setR] = useState<{ de: string; pagina: number; medios: Resultado[]; hayMas: boolean; openverse: Cuenta } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const corte = useRef<AbortController | null>(null);

  async function buscar(texto: string, pagina = 1) {
    if (texto.trim().length < 2) return;
    corte.current?.abort();
    const c = (corte.current = new AbortController());
    setBuscando(true);
    setError(null);
    try {
      const p = new URLSearchParams({ q: texto.trim(), tipo, pagina: String(pagina), ...(uso && { uso }), ...(sinCredito && { sinCredito: "1" }) });
      const d = await pedir<Respuesta>(`/api/medios-libres?${p}`, { signal: c.signal });
      const nuevos = d.medios.map((m) => ({ ...m, busqueda: d.busqueda }));
      setR((antes) => {
        const previos = pagina > 1 && antes ? antes.medios : [];
        const vistos = new Set(previos.map((m) => m.id));
        return { de: texto.trim(), pagina, medios: [...previos, ...nuevos.filter((m) => !vistos.has(m.id))], hayMas: nuevos.length > 0 && pagina < 8, openverse: d.openverse };
      });
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message);
    } finally {
      if (corte.current === c) setBuscando(false);
    }
  }
  const primera = useRef(buscar);
  useEffect(() => {
    void primera.current(sugerida);
    return () => corte.current?.abort();
  }, [sugerida]);

  async function poner(m: Resultado) {
    setPoniendo(m.id);
    setError(null);
    try {
      await elegir(m);
      cerrar();
    } catch (e) {
      setError((e as Error).message);
      setPoniendo(null);
    }
  }

  const credito = (m: Resultado) => (
    <a href={m.pagina} target="_blank" rel="noreferrer" className="block truncate text-xs text-tenue underline-offset-2 hover:underline" title={m.titulo}>
      {m.licencia === "by" ? t("pideCredito", { autor: m.autor ?? t("sinNombre") }) : t("sinCredito")} · {m.fuente}
    </a>
  );
  const boton = (m: Resultado) => (
    <button type="button" className="boton shrink-0" disabled={!!poniendo} aria-label={`${usar}: ${m.titulo || t("sinTitulo")}`} onClick={() => void poner(m)}>
      {poniendo === m.id ? t("poniendo") : usar}
    </button>
  );
  const vacio = r && !buscando && !r.medios.length;

  return (
    <div className="space-y-4">
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); void buscar(q); }}>
        <input type="search" className="campo min-w-0 flex-1" value={q} maxLength={120} autoFocus aria-label={t(tipo === "imagen" ? "buscaFoto" : "buscaSonido")}
          placeholder={t(uso === "musica" ? "ejemploMusica" : tipo === "imagen" ? "ejemploFoto" : "ejemploSonido")}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && componiendo(e)) e.preventDefault(); }} />
        <button type="submit" className="boton boton-primario" disabled={q.trim().length < 2}>{t("buscar")}</button>
      </form>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <p className="sr-only" role="status">{buscando ? t("buscando") : r ? t("resultados", { n: r.medios.length }) : ""}</p>
      {vacio && <p className="py-8 text-center text-sm text-tenue">{t("nada", { q: r.de })}</p>}

      {tipo === "imagen" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy={buscando}>
          {r?.medios.map((m) => (
            <li key={`${m.busqueda}-${m.id}`} className="min-w-0 space-y-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura que baja Geeper, ya achicada */}
              <img src={direccion(m)} alt={m.titulo || t("sinTitulo")} loading="lazy" className="aspect-[4/3] w-full rounded-lg bg-elevado object-cover" />
              {credito(m)}
              {boton(m)}
            </li>
          ))}
          {buscando && Array.from({ length: 8 }, (_, i) => <li key={i} aria-hidden="true" className="tarjeta aspect-[4/3] motion-safe:animate-pulse" />)}
        </ul>
      ) : (
        <ul className="space-y-3" aria-busy={buscando}>
          {r?.medios.map((m) => (
            <li key={`${m.busqueda}-${m.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm">{m.titulo || t("sinTitulo")}{m.segundos !== null && <span className="text-tenue"> · {t("dura", { s: numero(m.segundos, m.segundos < 10 ? 1 : 0) })}</span>}</p>
                {credito(m)}
              </div>
              <audio controls preload="none" src={direccion(m, true)} className="h-8 w-56 max-w-full" aria-label={t("escuchar", { titulo: m.titulo || t("sinTitulo") })} />
              {boton(m)}
            </li>
          ))}
          {buscando && Array.from({ length: 5 }, (_, i) => <li key={i} aria-hidden="true" className="tarjeta h-12 motion-safe:animate-pulse" />)}
        </ul>
      )}

      {r?.hayMas && !buscando && <button type="button" className="boton w-full" onClick={() => void buscar(r.de, r.pagina + 1)}>{t("verMas")}</button>}

      <div className="space-y-2 border-t border-borde pt-3 text-xs text-tenue">
        <p>{t("nota")}</p>
        {tipo === "imagen" && <p>{t("personas")}</p>}
        {r && <CuentaOpenverse key={r.openverse.cuenta} inicial={r.openverse} alConectar={() => void buscar(r.de)} />}
      </div>
    </div>
  );
}

/** Openverse deja buscar poco sin cuenta: la cuenta es gratis y la crea la persona con su correo. */
function CuentaOpenverse({ inicial, alConectar }: { inicial: Cuenta; alConectar: () => void }) {
  const t = useTranslations("mediosLibres.cuenta");
  const [c, setC] = useState(inicial);
  const [correo, setCorreo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function hacer(f: () => Promise<Cuenta>, despues?: (c: Cuenta) => void) {
    setEnviando(true);
    setMsg(null);
    try {
      const n = await f();
      setC(n);
      despues?.(n);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  const borrar = () => hacer(() => pedir<Cuenta>("/api/medios-libres/cuenta", { method: "DELETE" }));

  return (
    <details open={c.cuenta === "correo"}>
      <summary className="cursor-pointer">{c.cuenta === "lista" ? t("lista") : c.cuenta === "correo" ? t("faltaCorreo") : t("titulo", { n: c.quedan ?? 0 })}</summary>
      <div className="mt-2 space-y-2">
        {c.cuenta === "no" && (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void hacer(() => postJson<Cuenta>("/api/medios-libres/cuenta", { correo })); }}>
            <p>{t("explica")}</p>
            <div className="flex flex-wrap gap-2">
              <input type="email" required className="campo min-w-0 flex-1 basis-52" autoComplete="email" maxLength={200} value={correo} aria-label={t("correo")} placeholder={t("correo")} onChange={(e) => setCorreo(e.target.value)} />
              <button type="submit" className="boton" disabled={enviando || !correo.trim()}>{enviando ? t("creando") : t("crear")}</button>
            </div>
          </form>
        )}
        {c.cuenta === "correo" && (
          <>
            <p>{t("revisa")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton" disabled={enviando}
                onClick={() => void hacer(() => pedir<Cuenta>("/api/medios-libres/cuenta"), (n) => { if (n.cuenta === "lista") alConectar(); else setMsg(t("todavia")); })}>{t("yaConfirme")}</button>
              <button type="button" className="boton" disabled={enviando} onClick={() => void borrar()}>{t("otroCorreo")}</button>
            </div>
          </>
        )}
        {c.cuenta === "lista" && <button type="button" className="boton" disabled={enviando} onClick={() => void borrar()}>{t("quitar")}</button>}
        {msg && <p role="alert" className="text-amber-200">{msg}</p>}
      </div>
    </details>
  );
}
