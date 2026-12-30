"use client";
/**
 * «Música y voz»: crear una canción o una voz desde Geeper (src/servicios/audio-estudio.ts). Todo pasa por la cola:
 * la voz rápida tarda segundos con el procesador; la música y las voces de estudio esperan la tarjeta. Lo que
 * sale queda abajo, en «Tus audios», y también en la biblioteca de ArtCraft.
 */
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { rutaEditarMedio } from "./abrir-editor";
import { AjustarVoz } from "./ajustar-voz";
import { AvanceMuestras } from "./avance-muestras";
import { EnlaceDiagnostico, Aviso, Barra, pedir, useSondeo } from "./comun";
import { useDeNegocio } from "./de-negocio";
import { haceCuanto } from "@/lib/formato";
import { MAX_LETRA, MAX_TEXTO_VOZ, SEGUNDOS_MUSICA, type OpcionVoz } from "@/lib/audio-opciones";
import { MejorarAudio } from "./mejorar-audio";
import { SelectorVoz, useGruposDeVoces } from "./selector-voz";
import { TusVoces } from "./tus-voces";
import { VerEnBiblioteca } from "./ver-en-biblioteca";
import { usePaginado } from "./ventanas";

interface DatosAudio {
  musica: { lista: boolean; modeloBajado: boolean };
  vozRapida: boolean;
  voces: OpcionVoz[];
  /** Los modelos que saben decir una voz tuya, con lo que gana cada uno. */
  clonadores: { motor: string; detalle: string }[];
  animos: { id: string; nombre: string }[];
  trabajos: { id: string; estado: string; etapa: string; progreso: number; error: string | null; modo: Modo; nombre: string; creado: string }[];
  audios: { token: string; nombre: string; prompt: string; motor: string; creado: string; milisegundos: number | null; origen: string; negocioId?: string | null }[];
}

type Modo = "musica" | "voz" | "mejorar";

const DURACIONES = [30, 60, 90, 120, 180, 240].filter((s) => s >= SEGUNDOS_MUSICA.min && s <= SEGUNDOS_MUSICA.max);
const VELOCIDADES = [
  { valor: 0.85, id: "despacio" },
  { valor: 1, id: "normal" },
  { valor: 1.15, id: "rapido" },
] as const;

/** Con qué voz abre: la de estudio, más natural; sin el programa que la hace, la rápida. */
const VOZ_ESTUDIO = "wan2gp:zonos3:Ximena_es_F_1";
const VOZ_RAPIDA = "kokoro:ef_dora";

const largo = (ms: number | null) => (ms ? `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}` : null);

export function CrearAudio() {
  const t = useTranslations("voces.crearAudio");
  const { datos, error, recargar } = useSondeo<DatosAudio>("/api/audio", (d) => (d?.trabajos.some((x) => x.estado === "pendiente" || x.estado === "corriendo") ? 2000 : 15_000), ["trabajos"], { recordar: true });
  const { visibles, barra, vacio: nadaSuyo } = useDeNegocio(datos?.audios);
  const { pagina, botones } = usePaginado(visibles ?? [], [10, 6], "", undefined, "geeper:por-ventana:audio");
  const [modo, setModo] = useState<Modo>("musica");
  const [texto, setTexto] = useState("");
  const [animo, setAnimo] = useState("upbeat");
  const [conLetra, setConLetra] = useState(false);
  const [letra, setLetra] = useState("");
  const [segundos, setSegundos] = useState<number>(SEGUNDOS_MUSICA.porDefecto);
  const [voz, ponerVoz] = useState("");
  /** La voz elegida con otros ajustes, o dicha por otro modelo («zonos3:…~a1», «indextts:<id>»). */
  const [cambiada, setCambiada] = useState<string | null>(null);
  const setVoz = (id: string) => { ponerVoz(id); setCambiada(null); };
  const [velocidad, setVelocidad] = useState(1);
  const [ajustes, setAjustes] = useState(false);
  const [tusVoces, setTusVoces] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const idTexto = useId();
  const idAjustes = useId();
  const idTusVoces = useId();
  const grupos = useGruposDeVoces(datos?.voces);
  const duracion = (s: number) => (s < 60 ? t("duracionSegundos", { n: s }) : s % 60 === 0 ? t("duracionMinutos", { n: s / 60 }) : t("duracionMixta", { m: Math.floor(s / 60), s: s % 60 }));

  // Sin elegir todavía, o si la elegida se quitó: la de partida.
  const vozPartida = datos?.musica.lista ? VOZ_ESTUDIO : VOZ_RAPIDA;
  const vozElegida = datos?.voces.find((v) => v.id === voz) ?? datos?.voces.find((v) => v.id === vozPartida);
  const deEstudio = vozElegida?.estudio ?? (vozElegida?.motor === "wan2gp" ? vozElegida.id.slice("wan2gp:".length) : null);
  const puedeMusica = datos?.musica.lista ?? true;
  const vacio = modo === "voz" ? !texto.trim() : !texto.trim() && !(conLetra && letra.trim()) && !animo;
  const bloqueado = modo === "musica" ? !puedeMusica : !!vozElegida && vozElegida.motor === "kokoro" && datos?.vozRapida === false;

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (enviando || vacio || bloqueado) return;
    setEnviando(true);
    setAviso(null);
    const clave = crypto.randomUUID();
    const cuerpo = modo === "voz"
      ? { modo, texto, voz: cambiada && cambiada !== deEstudio ? `wan2gp:${cambiada}` : vozElegida?.id ?? VOZ_RAPIDA, velocidad, clave }
      : { modo, descripcion: texto, animo, letra: conLetra ? letra : "", segundos, clave };
    try {
      await pedir("/api/audio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      setTexto("");
      setAviso({ tipo: "ok", texto: modo === "voz" && vozElegida && !vozElegida.tarjeta ? t("pedidoVozRapida") : t("pedidoEspera") });
      await recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  async function cancelar(id: string) {
    try {
      await pedir(`/api/audio?trabajo=${encodeURIComponent(id)}`, { method: "DELETE" });
      await recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    }
  }

  async function quitar(token: string, nombre: string) {
    if (!confirm(t("confirmarQuitar", { nombre }))) return;
    try {
      await pedir(`/api/audio/${token}`, { method: "DELETE" });
      await recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    }
  }

  const enCurso = datos?.trabajos ?? [];

  function ajustesAudio() {
    return (
      ajustes && (
        <div id={idAjustes} className="grid gap-3 border-t border-borde pt-4 sm:grid-cols-2">
          {modo === "musica" ? (
            <>
              <label className="block">
                <span className="etiqueta">{t("cuantoDura")}</span>
                <select className="campo" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
                  {DURACIONES.map((s) => <option key={s} value={s}>{duracion(s)}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={conLetra} onChange={(e) => setConLetra(e.target.checked)} />
                {t("conLetra")}
              </label>
              {conLetra && (
                <label className="block sm:col-span-2">
                  <span className="etiqueta">{t("laLetra")}</span>
                  <textarea className="campo" rows={5} maxLength={MAX_LETRA} value={letra} onChange={(e) => setLetra(e.target.value)}
                    placeholder={t("placeholderLetra")} />
                </label>
              )}
            </>
          ) : (
            <label className="block">
              <span className="etiqueta">{t("velocidad")}</span>
              <select className="campo" value={velocidad} onChange={(e) => setVelocidad(Number(e.target.value))}>
                {VELOCIDADES.map((v) => <option key={v.valor} value={v.valor}>{t(`velocidades.${v.id}`)}</option>)}
              </select>
            </label>
          )}
          {modo === "voz" && vozElegida?.motor === "voxcpm" && !deEstudio && datos?.musica.lista && (
            <label className="block">
              <span className="etiqueta">{t("comoLaDice")}</span>
              <select className="campo" value={cambiada ?? ""} onChange={(e) => setCambiada(e.target.value || null)}>
                <option value="">{t("comoSiempre")}</option>
                {datos.clonadores.map((c) => <option key={c.motor} value={`${c.motor}:${vozElegida.id.slice("voxcpm:".length)}`}>{c.detalle.replace(/^./, (x) => x.toUpperCase())}</option>)}
              </select>
            </label>
          )}
          {modo === "voz" && vozElegida && deEstudio && datos?.musica.lista && (
            <AjustarVoz key={vozElegida.id} voz={cambiada ?? deEstudio} original={deEstudio} idioma={vozElegida.idioma} cambiar={setCambiada}
              alGuardar={async (v) => {
                await recargar();
                setVoz(`voxcpm:${v.id}`);
                setAviso({ tipo: "ok", texto: t("vozGuardada", { nombre: v.nombre }) });
              }} />
          )}
        </div>
      )
    );
  }

  function controlesCreacion() {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
        {modo === "voz" ? (
          <SelectorVoz etiqueta={t("queVoz")} elegida={vozElegida} elegir={setVoz} alCrearMuestras={() => void recargar()}
            grupos={grupos} />
        ) : (
          <span className="inline-flex h-10 items-center rounded-[10px] border border-borde px-3 text-sm text-tenue">{t("motorMusica")}</span>
        )}
        {modo === "voz" && (
          <button type="button" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-borde px-3 text-sm hover:border-white/30" aria-expanded={tusVoces} aria-controls={idTusVoces} onClick={() => setTusVoces((x) => !x)}>
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            {t("tusVoces")}
          </button>
        )}
        <button type="button" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-borde px-3 text-sm hover:border-white/30" aria-expanded={ajustes} aria-controls={idAjustes} onClick={() => setAjustes((x) => !x)}>
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4" /></svg>
          {modo === "voz" && (deEstudio || vozElegida?.motor === "voxcpm") ? t("ajustarVoz") : t("ajustes")}
        </button>
        <button type="submit" disabled={enviando || vacio || bloqueado} aria-label={modo === "voz" ? t("crearLaVoz") : t("crearLaMusica")}
          className="ml-auto grid size-10 place-items-center rounded-full bg-sky-600 text-white transition-[background-color,transform] duration-150 hover:bg-sky-500 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-tenue motion-reduce:active:scale-100">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </div>
    );
  }

  function trabajosEnCurso() {
    return (
      enCurso.length > 0 && (
        <div className="space-y-2">
          <h2 className="titulo-grupo">{t("haciendose")}</h2>
          <ul className="space-y-2">
            {enCurso.map((trabajo) => (
              <li key={trabajo.id} className="space-y-2 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium">{trabajo.nombre}</p>
                  {(trabajo.estado === "pendiente" || trabajo.estado === "corriendo") && (
                    <button type="button" className="shrink-0 text-xs text-tenue hover:text-red-200" onClick={() => void cancelar(trabajo.id)}>{t("cancelar")}</button>
                  )}
                </div>
                {trabajo.estado === "fallido" || trabajo.estado === "interrumpido" ? (
                  <p className="text-xs text-amber-300">{trabajo.estado === "fallido" ? t("noSePudoHacer", { error: trabajo.error ?? t("errorSinDetalle") }) : t("seCorto")}</p>
                ) : (
                  <>
                    <p className="text-xs text-sky-200">{trabajo.estado === "pendiente" ? t("enLaFila") : trabajo.etapa}</p>
                    <Barra valor={trabajo.progreso} etiqueta={t("avanceDe", { nombre: trabajo.nombre })} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )
    );
  }

  function bibliotecaAudio() {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="titulo-grupo">{t("tusAudios")}</h2><VerEnBiblioteca categoria="audio" /></div>
        {!datos && !error && <p className="text-sm text-tenue" role="status">{t("cargando")}</p>}
        {datos && datos.audios.length === 0 && (
          <p className="text-sm text-tenue">{t("ninguno")}</p>
        )}
        {barra}
        {nadaSuyo}
        {!!visibles?.length && (
          <ul className="divide-y divide-borde rounded-[10px] border border-borde">
            {pagina.map((a) => (
              <li key={a.token} className="space-y-2 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 font-medium">{a.nombre}</p>
                  <p className="text-xs text-tenue">{[a.motor, largo(a.milisegundos), haceCuanto(a.creado)].filter(Boolean).join(" · ")}</p>
                </div>
                <audio controls preload="none" src={`/api/audio/${a.token}`} className="h-9 w-full">{t("sinReproductor")}</audio>
                <div className="flex gap-3 text-xs">
                  <a className="text-acento underline" href={`/api/audio/${a.token}?descargar`} download>{t("descargar")}</a>
                  <Link className="text-acento underline" href={rutaEditarMedio(a.token, a.nombre)}>{t("abrirSoundcraft")}</Link>
                  <button type="button" className="text-tenue hover:text-red-200" onClick={() => void quitar(a.token, a.nombre)}>{t("quitar")}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {botones}
      </div>
    );
  }

  function selectorAnimo() {
    return (
      modo === "musica" && (
        <div className="space-y-2">
          <p className="text-sm text-tenue">{t("queAnimo")}</p>
          <div className="flex flex-wrap gap-2">
            {(datos?.animos ?? []).map((a) => (
              <button key={a.id} type="button" className="opcion" aria-pressed={animo === a.id} onClick={() => setAnimo(a.id)}>{a.nombre}</button>
            ))}
          </div>
        </div>
      )
    );
  }

  function selectorVocesPropias() {
    return (
      modo === "voz" && tusVoces && (
        <div id={idTusVoces} className="space-y-2 border-t border-borde pt-4">
          <p className="text-sm text-tenue">{t("tusVocesAyuda")}</p>
          <TusVoces elegida={voz.startsWith("voxcpm:") ? voz.slice("voxcpm:".length) : null} alCambiar={() => void recargar()}
            elegir={(v) => setVoz(`voxcpm:${v.id}`)} />
        </div>
      )
    );
  }

  function formularioAudio() {
    return (
      <div className="space-y-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
        <div role="tablist" aria-label={t("queCrear")} className="segmentado">
          {([["musica", t("musica")], ["voz", t("voz")], ["mejorar", t("mejorar")]] as const).map(([valor, nombre]) => (
            <button key={valor} type="button" role="tab" aria-selected={modo === valor} onClick={() => { setModo(valor); setAviso(null); }}
              className="segmento min-w-24">
              {nombre}
            </button>
          ))}
        </div>
        {modo === "mejorar" ? <MejorarAudio alPedir={() => { setAviso({ tipo: "ok", texto: t("mejorarPedido") }); void recargar(); }} /> : (
        <form onSubmit={(e) => void crear(e)} className="space-y-4">
        <label htmlFor={idTexto} className="sr-only">{modo === "voz" ? t("loQueDira") : t("comoQuieresMusica")}</label>
        <textarea id={idTexto} value={texto} onChange={(e) => setTexto(e.target.value)} rows={modo === "voz" ? 5 : 3}
          maxLength={modo === "voz" ? MAX_TEXTO_VOZ : 300}
          placeholder={modo === "voz" ? t("placeholderVoz") : t("placeholderMusica")}
          className="w-full resize-y bg-transparent text-base leading-relaxed outline-none placeholder:text-tenue sm:text-[15px]" />

        {selectorAnimo()}

        {ajustesAudio()}

        {controlesCreacion()}

        {modo === "voz" && <AvanceMuestras alTerminar={() => void recargar()} />}

        {selectorVocesPropias()}

        {modo === "musica" && datos && !datos.musica.lista && (
          <Aviso tipo="alerta">{t.rich("faltaProgramaMusica", { enlace: (c) => <EnlaceDiagnostico>{c}</EnlaceDiagnostico> })}</Aviso>
        )}
        {modo === "musica" && datos?.musica.lista && !datos.musica.modeloBajado && (
          <p className="text-xs text-tenue">{t("primeraCancion")}</p>
        )}
        {modo === "musica" && datos?.musica.lista && <p className="text-xs text-tenue">{t("musicaUsaTarjeta")}</p>}
        {modo === "voz" && vozElegida?.tarjeta && <p className="text-xs text-tenue">{t("vozUsaTarjeta")}</p>}
        {modo === "voz" && datos?.vozRapida === false && vozElegida?.motor === "kokoro" && (
          <Aviso tipo="alerta">{t.rich("faltanVocesRapidas", { enlace: (c) => <EnlaceDiagnostico>{c}</EnlaceDiagnostico> })}</Aviso>
        )}
        </form>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-8 max-lg:space-y-4">
      <header>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p>{t("descripcion")}</p>
        <EnlaceWorkflows categoria="Audio y música" />
      </header>

      {formularioAudio()}

      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}

      {trabajosEnCurso()}

      {bibliotecaAudio()}
    </section>
  );
}
