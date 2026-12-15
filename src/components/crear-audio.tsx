"use client";
/**
 * «Música y voz»: crear una canción o una voz desde Geeper (src/lib/audio-estudio.ts). Todo pasa por la cola:
 * la voz rápida tarda segundos con el procesador; la música y las voces de estudio esperan la tarjeta. Lo que
 * sale queda abajo, en «Tus audios», y también en la biblioteca de ArtCraft.
 */
import Link from "next/link";
import { useId, useState } from "react";
import { Aviso, Barra, pedir, useSondeo } from "./comun";
import { haceCuanto } from "@/lib/formato";
import { MAX_LETRA, MAX_TEXTO_VOZ, nombreIdioma, SEGUNDOS_MUSICA, type OpcionVoz } from "@/lib/audio-opciones";

interface DatosAudio {
  musica: { lista: boolean; modeloBajado: boolean };
  vozRapida: boolean;
  voces: OpcionVoz[];
  animos: { id: string; nombre: string }[];
  trabajos: { id: string; estado: string; etapa: string; progreso: number; error: string | null; modo: "musica" | "voz"; nombre: string; creado: string }[];
  audios: { token: string; nombre: string; prompt: string; motor: string; creado: string; milisegundos: number | null; origen: string }[];
}

type Modo = "musica" | "voz";

const DURACIONES = [30, 60, 90, 120, 180, 240].filter((s) => s >= SEGUNDOS_MUSICA.min && s <= SEGUNDOS_MUSICA.max);
const VELOCIDADES = [
  { valor: 0.85, nombre: "Más despacio" },
  { valor: 1, nombre: "Normal" },
  { valor: 1.15, nombre: "Más rápido" },
];

const duracion = (s: number) => (s < 60 ? `${s} segundos` : s % 60 === 0 ? `${s / 60} ${s === 60 ? "minuto" : "minutos"}` : `${Math.floor(s / 60)} min ${s % 60} s`);
const largo = (ms: number | null) => (ms ? `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}` : null);

/** Las voces agrupadas para el selector: las rápidas de cada idioma, las de estudio y las tuyas. */
export function gruposDeVoces(voces: OpcionVoz[]): { titulo: string; voces: OpcionVoz[] }[] {
  const grupos: { titulo: string; voces: OpcionVoz[] }[] = [];
  const poner = (titulo: string, lista: OpcionVoz[]) => lista.length && grupos.push({ titulo, voces: lista });
  const idiomas = [...new Set(voces.map((v) => v.idioma))];
  for (const i of idiomas) poner(`${nombreIdioma(i)} · rápidas (sin tarjeta)`, voces.filter((v) => v.motor === "kokoro" && v.idioma === i));
  for (const i of idiomas) poner(`${nombreIdioma(i)} · de estudio (usa la tarjeta)`, voces.filter((v) => v.motor === "wan2gp" && v.idioma === i));
  poner("Tus voces (usa la tarjeta)", voces.filter((v) => v.motor === "voxcpm"));
  return grupos;
}

function Esquinas() {
  const cruz = "pointer-events-none absolute size-3 text-tenue/70";
  const d = "M6 0v12M0 6h12";
  return (
    <>
      {["-left-1.5 -top-1.5", "-right-1.5 -top-1.5", "-bottom-1.5 -left-1.5", "-bottom-1.5 -right-1.5"].map((p) => (
        <svg key={p} viewBox="0 0 12 12" className={`${cruz} ${p}`} aria-hidden="true"><path d={d} stroke="currentColor" strokeWidth="1" /></svg>
      ))}
    </>
  );
}

export function CrearAudio() {
  const { datos, error, recargar } = useSondeo<DatosAudio>("/api/audio", (d) => (d?.trabajos.some((t) => t.estado === "pendiente" || t.estado === "corriendo") ? 2000 : 15_000), ["trabajos"], { recordar: true });
  const [modo, setModo] = useState<Modo>("musica");
  const [texto, setTexto] = useState("");
  const [animo, setAnimo] = useState("upbeat");
  const [conLetra, setConLetra] = useState(false);
  const [letra, setLetra] = useState("");
  const [segundos, setSegundos] = useState<number>(SEGUNDOS_MUSICA.porDefecto);
  const [voz, setVoz] = useState("kokoro:ef_dora");
  const [velocidad, setVelocidad] = useState(1);
  const [ajustes, setAjustes] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const idTexto = useId();
  const idAjustes = useId();

  const vozElegida = datos?.voces.find((v) => v.id === voz);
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
      ? { modo, texto, voz, velocidad, clave }
      : { modo, descripcion: texto, animo, letra: conLetra ? letra : "", segundos, clave };
    try {
      await pedir("/api/audio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      setTexto("");
      setAviso({ tipo: "ok", texto: modo === "voz" && vozElegida && !vozElegida.tarjeta ? "Listo el pedido: la voz sale en unos segundos, abajo." : "Listo el pedido: espera su turno de la tarjeta y aparece abajo cuando termine." });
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
    if (!confirm(`¿Quitar «${nombre}» de tus audios?\n\nTambién sale de la biblioteca de ArtCraft.`)) return;
    try {
      await pedir(`/api/audio/${token}`, { method: "DELETE" });
      await recargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    }
  }

  const enCurso = datos?.trabajos ?? [];
  return (
    <section className="mx-auto max-w-4xl space-y-8">
      <header className="relative border border-borde px-6 py-10 sm:px-10 sm:py-14">
        <Esquinas />
        <h1 className="text-balance text-4xl font-extrabold leading-[1.05] tracking-[-.02em] sm:text-5xl">Crear audio</h1>
        <p className="mt-3 text-tenue">Una canción para tus videos o una voz que lee tu texto. Se hace en esta computadora, gratis.</p>
      </header>

      <form onSubmit={(e) => void crear(e)} className="space-y-4 rounded-[4px] border border-borde bg-panel p-4">
        <div role="tablist" aria-label="Qué crear" className="flex">
          {([["musica", "Música"], ["voz", "Voz"]] as const).map(([valor, nombre]) => (
            <button key={valor} type="button" role="tab" aria-selected={modo === valor} onClick={() => { setModo(valor); setAviso(null); }}
              className={`border px-4 py-2 font-mono text-[11px] uppercase tracking-[.14em] transition-colors first:rounded-l-[3px] last:rounded-r-[3px] ${modo === valor ? "border-white bg-white text-black" : "border-borde text-tenue hover:text-white"}`}>
              {nombre}
            </button>
          ))}
        </div>

        <label htmlFor={idTexto} className="sr-only">{modo === "voz" ? "Lo que dirá la voz" : "Cómo quieres la música"}</label>
        <textarea id={idTexto} value={texto} onChange={(e) => setTexto(e.target.value)} rows={modo === "voz" ? 5 : 3}
          maxLength={modo === "voz" ? MAX_TEXTO_VOZ : 300}
          placeholder={modo === "voz" ? "Escribe lo que va a decir la voz…" : "Describe la música que quieres: «con guitarra y tambores, para un video de cocina»…"}
          className="w-full resize-y bg-transparent text-base leading-relaxed outline-none placeholder:text-tenue sm:text-[15px]" />

        {modo === "musica" && (
          <div className="space-y-2">
            <p className="text-sm text-tenue">¿Qué ánimo?</p>
            <div className="flex flex-wrap gap-2">
              {(datos?.animos ?? []).map((a) => (
                <button key={a.id} type="button" className="opcion" aria-pressed={animo === a.id} onClick={() => setAnimo(a.id)}>{a.nombre}</button>
              ))}
            </div>
          </div>
        )}

        {ajustes && (
          <div id={idAjustes} className="grid gap-3 border-t border-borde pt-4 sm:grid-cols-2">
            {modo === "musica" ? (
              <>
                <label className="block">
                  <span className="etiqueta">Cuánto dura</span>
                  <select className="campo" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
                    {DURACIONES.map((s) => <option key={s} value={s}>{duracion(s)}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" checked={conLetra} onChange={(e) => setConLetra(e.target.checked)} />
                  Que lleve letra cantada
                </label>
                {conLetra && (
                  <label className="block sm:col-span-2">
                    <span className="etiqueta">La letra (en el idioma que quieras)</span>
                    <textarea className="campo" rows={5} maxLength={MAX_LETRA} value={letra} onChange={(e) => setLetra(e.target.value)}
                      placeholder={"[verse]\nHoy abrimos temprano…\n[chorus]\n…"} />
                  </label>
                )}
              </>
            ) : (
              <label className="block">
                <span className="etiqueta">Velocidad</span>
                <select className="campo" value={velocidad} onChange={(e) => setVelocidad(Number(e.target.value))}>
                  {VELOCIDADES.map((v) => <option key={v.valor} value={v.valor}>{v.nombre}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          {modo === "voz" ? (
            <label className="min-w-0 flex-1 sm:flex-none">
              <span className="sr-only">Qué voz</span>
              <select className="h-10 w-full rounded-[3px] border border-borde bg-[#1a1f2b] px-2 text-base sm:w-72 sm:text-sm" value={voz} onChange={(e) => setVoz(e.target.value)}>
                {gruposDeVoces(datos?.voces ?? []).map((g) => (
                  <optgroup key={g.titulo} label={g.titulo}>
                    {g.voces.map((v) => <option key={v.id} value={v.id}>{v.nombre} · {v.detalle}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          ) : (
            <span className="inline-flex h-10 items-center rounded-[3px] border border-borde px-3 text-sm text-tenue">ACE-Step · música en esta PC</span>
          )}
          <button type="button" className="inline-flex h-10 items-center gap-2 rounded-[3px] border border-borde px-3 text-sm hover:border-white/30" aria-expanded={ajustes} aria-controls={idAjustes} onClick={() => setAjustes((x) => !x)}>
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4" /></svg>
            Ajustes
          </button>
          <button type="submit" disabled={enviando || vacio || bloqueado} aria-label={modo === "voz" ? "Crear la voz" : "Crear la música"}
            className="ml-auto grid size-10 place-items-center rounded-full bg-sky-600 text-white transition-[background-color,transform] duration-150 hover:bg-sky-500 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-tenue motion-reduce:active:scale-100">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          </button>
        </div>

        {modo === "musica" && datos && !datos.musica.lista && (
          <Aviso tipo="alerta">Para crear música falta un programa: ve a <Link className="underline" href="/sistema">Sistema</Link> y en «Wan2GP (animar escenas)» pulsa «Instalar con un clic».</Aviso>
        )}
        {modo === "musica" && datos?.musica.lista && !datos.musica.modeloBajado && (
          <p className="text-xs text-tenue">La primera canción tarda más: antes baja el modelo de música (una sola vez).</p>
        )}
        {modo === "musica" && datos?.musica.lista && <p className="text-xs text-tenue">La música usa la tarjeta de video: espera su turno si hay otro trabajo.</p>}
        {modo === "voz" && vozElegida?.tarjeta && <p className="text-xs text-tenue">Esta voz usa la tarjeta de video: espera su turno si hay otro trabajo. Las «rápidas» salen en segundos.</p>}
        {modo === "voz" && datos?.vozRapida === false && vozElegida?.motor === "kokoro" && (
          <Aviso tipo="alerta">Las voces rápidas todavía no están instaladas. Ve a <Link className="underline" href="/sistema">Sistema</Link> para prepararlas.</Aviso>
        )}
      </form>

      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {error && <Aviso tipo="error">No se pudo leer cómo van tus audios: {error}</Aviso>}

      {enCurso.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-mono text-[11px] uppercase tracking-[.18em] text-tenue">Haciéndose ahora</h2>
          <ul className="space-y-2">
            {enCurso.map((t) => (
              <li key={t.id} className="space-y-2 rounded-[4px] border border-borde bg-panel p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium">{t.nombre}</p>
                  {(t.estado === "pendiente" || t.estado === "corriendo") && (
                    <button type="button" className="shrink-0 text-xs text-tenue hover:text-red-200" onClick={() => void cancelar(t.id)}>Cancelar</button>
                  )}
                </div>
                {t.estado === "fallido" || t.estado === "interrumpido" ? (
                  <p className="text-xs text-amber-300">{t.estado === "fallido" ? `No se pudo hacer: ${t.error ?? "error sin detalle"}` : "Se cortó a la mitad. Vuelve a pedirlo cuando quieras."}</p>
                ) : (
                  <>
                    <p className="text-xs text-sky-200">{t.estado === "pendiente" ? "En la fila, esperando su turno" : t.etapa}</p>
                    <Barra valor={t.progreso} etiqueta={`Avance de «${t.nombre}»`} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[.18em] text-tenue">Tus audios</h2>
        {!datos && !error && <p className="text-sm text-tenue" role="status">Cargando tus audios…</p>}
        {datos && datos.audios.length === 0 && (
          <p className="text-sm text-tenue">Todavía no creaste ninguno. Lo que crees aquí o en ArtCraft aparece en esta lista.</p>
        )}
        {datos && datos.audios.length > 0 && (
          <ul className="divide-y divide-borde rounded-[4px] border border-borde">
            {datos.audios.map((a) => (
              <li key={a.token} className="space-y-2 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 font-medium">{a.nombre}</p>
                  <p className="text-xs text-tenue">{[a.motor, largo(a.milisegundos), haceCuanto(a.creado)].filter(Boolean).join(" · ")}</p>
                </div>
                <audio controls preload="none" src={`/api/audio/${a.token}`} className="h-9 w-full">Tu navegador no puede reproducir este audio.</audio>
                <div className="flex gap-3 text-xs">
                  <a className="text-acento underline" href={`/api/audio/${a.token}?descargar`} download>Descargar</a>
                  <button type="button" className="text-tenue hover:text-red-200" onClick={() => void quitar(a.token, a.nombre)}>Quitar</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
