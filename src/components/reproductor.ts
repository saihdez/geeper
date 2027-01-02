"use client";
/**
 * Lo que suena en la app «Música». Vive fuera de las pantallas (un solo <audio> para toda la ventana), por eso
 * sigue sonando al cambiar de sección. La cola, el volumen y el ecualizador quedan guardados en el navegador.
 */
import { useSyncExternalStore } from "react";
import { AJUSTES_EQ, alternarAleatorio, anterior, aplicarCambio, BANDAS, COLA_VACIA, colaNueva, margenEq, ponerDespues, quitarDeCola, siguiente, TOPE_BANDA, type Cancion, type CambioDeListas, type Cola, type DatosMusica } from "@/lib/musica";
import { ruta } from "@/lib/web";
import { pedir, postJson } from "./comun";

export interface EstadoReproductor {
  cola: Cola;
  /** Los datos de las canciones de la cola: la barra los muestra sin volver a pedir la lista entera. */
  canciones: Record<string, Cancion>;
  sonando: boolean;
  volumen: number;
  mudo: boolean;
  eq: { activo: boolean; ganancias: number[] };
  /** La canción que no se pudo tocar. */
  fallo: string | null;
  datos: DatosMusica | null;
  error: string | null;
  completa: "cerrada" | "letra" | "cola" | "sonido";
}
const CLAVE = "geeper.musica";
/** Más que esto no se escucha en un día, y deja liviano lo guardado en el navegador. */
const MAX_COLA = 500;
const INICIAL: EstadoReproductor = { cola: COLA_VACIA, canciones: {}, sonando: false, volumen: 0.8, mudo: false, eq: { activo: false, ganancias: [...AJUSTES_EQ.normal] }, fallo: null, datos: null, error: null, completa: "cerrada" };

let estado = INICIAL;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
const suscribir = (f: () => void) => (oyentes.add(f), () => void oyentes.delete(f));
function poner(p: Partial<EstadoReproductor>) {
  estado = { ...estado, ...p };
  avisar();
}
export const useReproductor = () => useSyncExternalStore(suscribir, () => estado, () => INICIAL);

// El tiempo va aparte: cambia varias veces por segundo y sólo lo miran la línea de avance y la letra.
interface Tiempo { t: number; total: number }
const SIN_TIEMPO: Tiempo = { t: 0, total: 0 };
let tiempo = SIN_TIEMPO;
const relojes = new Set<() => void>();
const suscribirReloj = (f: () => void) => (relojes.add(f), () => void relojes.delete(f));
function ponerTiempo(t: number, total: number) {
  tiempo = { t, total };
  relojes.forEach((f) => f());
}
export const useTiempo = () => useSyncExternalStore(suscribirReloj, () => tiempo, () => SIN_TIEMPO);

export const cancionActual = (e: EstadoReproductor): Cancion | null => e.canciones[e.cola.ids[e.cola.indice] ?? ""] ?? null;
export const urlCancion = (id: string, que: "archivo" | "portada" | "letra" | "usar") => `/api/musica/${encodeURIComponent(id)}/${que}`;

let audio: HTMLAudioElement | null = null;
let canal: BroadcastChannel | null = null;
/** Segundo en que se quedó al cerrar la ventana. */
let retomar = 0;
let fallosSeguidos = 0;
let anotada: string | null = null;

function guardar() {
  const { cola, canciones, volumen, mudo, eq } = estado;
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ cola, canciones, volumen, mudo, eq, t: Math.floor(audio?.currentTime || retomar) }));
  } catch {
    /* Sin sitio o en privado: sólo no se recuerda. */
  }
}

/** Lo guardado, si tiene la forma esperada. */
function recuperar() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as (Pick<EstadoReproductor, "cola" | "canciones" | "volumen" | "mudo" | "eq"> & { t: number }) | null;
    if (!g || !Array.isArray(g.cola?.ids) || !Array.isArray(g.cola.original) || typeof g.canciones !== "object") return;
    const completas = g.cola.ids.every((id) => g.canciones[id]);
    const eqBien = Array.isArray(g.eq?.ganancias) && g.eq.ganancias.length === BANDAS.length;
    retomar = completas ? Number(g.t) || 0 : 0;
    poner({ ...(completas ? { cola: g.cola, canciones: g.canciones } : {}), volumen: Math.min(1, Math.max(0, Number(g.volumen) || 0)), mudo: !!g.mudo, ...(eqBien ? { eq: g.eq } : {}) });
    const c = cancionActual(estado);
    if (c) ponerTiempo(retomar, c.segundos);
  } catch {
    /* Lo guardado no se entiende: se empieza de cero. */
  }
}

/** Prepara el sonido una sola vez; lo llama la barra al aparecer. */
export function iniciarReproductor() {
  if (audio) return;
  audio = new Audio();
  audio.preload = "auto";
  recuperar();
  audio.volume = estado.volumen;
  audio.muted = estado.mudo;
  const a = audio;
  a.addEventListener("play", () => { poner({ sonando: true }); canal?.postMessage("suena"); sesion(); });
  a.addEventListener("pause", () => { poner({ sonando: false }); guardar(); sesion(); });
  a.addEventListener("ended", () => pasar(true));
  const total = () => (Number.isFinite(a.duration) && a.duration > 0 ? a.duration : (cancionActual(estado)?.segundos ?? 0));
  a.addEventListener("loadedmetadata", () => {
    if (retomar > 0 && retomar < total() - 3) a.currentTime = retomar;
    retomar = 0;
    ponerTiempo(a.currentTime, total());
  });
  a.addEventListener("timeupdate", () => {
    if (!a.src) return;
    ponerTiempo(a.currentTime, total());
    const c = cancionActual(estado);
    if (c && a.currentTime > 3 && anotada !== c.id) {
      anotada = c.id;
      fallosSeguidos = 0;
      void cambiarMusica({ tipo: "sono", cancion: c.id }).catch(() => undefined);
    }
  });
  a.addEventListener("error", () => {
    const c = cancionActual(estado);
    if (!a.src || !c) return;
    poner({ fallo: c.titulo, sonando: false });
    // Un archivo que se movió no corta la música; si fallan varios seguidos, se para.
    if (++fallosSeguidos < 3 && estado.cola.ids.length > 1) pasar(true);
  });
  window.addEventListener("pagehide", guardar);
  // Un video o una voz de Geeper que empieza a sonar calla la música.
  document.addEventListener("play", (e) => {
    const m = e.target;
    if (m instanceof HTMLMediaElement && !m.muted && m.volume > 0) a.pause();
  }, true);
  // Y otra pestaña de Geeper que empieza a tocar, también.
  if ("BroadcastChannel" in window) {
    canal = new BroadcastChannel(CLAVE);
    canal.onmessage = () => a.pause();
  }
}

/** Los botones de música del teclado, del reloj o de la pantalla bloqueada. */
function sesion() {
  if (!("mediaSession" in navigator)) return;
  const c = cancionActual(estado);
  const s = navigator.mediaSession;
  s.playbackState = !c ? "none" : estado.sonando ? "playing" : "paused";
  if (!c) return void (s.metadata = null);
  s.metadata = new MediaMetadata({ title: c.titulo, artist: c.artista || "Geeper", album: c.album, ...(c.portada ? { artwork: [{ src: ruta(urlCancion(c.id, "portada")), sizes: "480x480", type: "image/jpeg" }] } : {}) });
  const con = (que: MediaSessionAction, f: MediaSessionActionHandler) => { try { s.setActionHandler(que, f); } catch { /* este navegador no lo tiene */ } };
  con("play", () => void tocar());
  con("pause", () => audio?.pause());
  con("nexttrack", () => pasar());
  con("previoustrack", () => volver());
  con("seekto", (d) => d.seekTime !== undefined && irA(d.seekTime));
}

async function tocar() {
  const c = cancionActual(estado);
  if (!audio || !c) return;
  const src = new URL(ruta(urlCancion(c.id, "archivo")), location.href).href;
  if (audio.src !== src) {
    audio.src = src;
    anotada = null;
    if (!retomar) ponerTiempo(0, c.segundos);
  }
  if (estado.eq.activo) conectarEq();
  try {
    await audio.play();
  } catch {
    // El navegador no dejó empezar, o se cambió de canción antes de que cargara: queda en pausa.
  }
}

function ponerCola(cola: Cola, mas: readonly Cancion[] = []) {
  const todas = { ...estado.canciones, ...Object.fromEntries(mas.map((c) => [c.id, c])) };
  poner({ cola, canciones: Object.fromEntries(cola.ids.flatMap((id) => (todas[id] ? [[id, todas[id]]] : []))) });
}

/** Toca una lista desde la canción elegida; sin elegida y con `mezclada`, en cualquier orden. */
export function tocarLista(lista: readonly Cancion[], id?: string, mezclada?: boolean) {
  if (!lista.length) return;
  const desde = Math.max(0, Math.min(lista.findIndex((c) => c.id === id), lista.length - MAX_COLA));
  const parte = lista.slice(desde, desde + MAX_COLA);
  const base = mezclada === undefined ? estado.cola : { ...estado.cola, aleatorio: mezclada };
  retomar = 0;
  fallosSeguidos = 0;
  poner({ fallo: null });
  ponerCola(colaNueva(base, parte.map((c) => c.id), id), parte);
  if (audio) audio.currentTime = 0;
  void tocar();
  guardar();
}
export function alternar() {
  if (estado.sonando) audio?.pause();
  else void tocar();
}
export function pasar(sola = false) {
  const c = siguiente(estado.cola, sola);
  if (!c) {
    audio?.pause();
    if (audio?.src) audio.currentTime = 0;
    return;
  }
  const misma = c.ids[c.indice] === estado.cola.ids[estado.cola.indice];
  retomar = 0;
  poner({ cola: c });
  if (misma && audio) audio.currentTime = 0;
  void tocar();
  guardar();
}
/** A los pocos segundos vuelve al comienzo; antes, a la canción anterior. */
export function volver() {
  const c = anterior(estado.cola);
  if (tiempo.t > 3 || c === estado.cola) return irA(0);
  retomar = 0;
  poner({ cola: c });
  void tocar();
  guardar();
}
export function irA(t: number) {
  if (!audio) return;
  if (audio.readyState > 0) audio.currentTime = t;
  else retomar = t;
  ponerTiempo(t, tiempo.total);
}
export function saltarA(id: string) {
  retomar = 0;
  poner({ cola: { ...estado.cola, indice: estado.cola.ids.indexOf(id) }, fallo: null });
  void tocar();
  guardar();
}
export function despues(c: Cancion) {
  const vacia = estado.cola.indice < 0;
  ponerCola(ponerDespues(estado.cola, c.id), [c]);
  if (vacia) void tocar();
  guardar();
}
export function quitar(id: string) { ponerCola(quitarDeCola(estado.cola, id)); guardar(); }
export function aleatorio() { poner({ cola: alternarAleatorio(estado.cola) }); guardar(); }
export function repetir() {
  const sigue = { no: "todas", todas: "una", una: "no" } as const;
  poner({ cola: { ...estado.cola, repetir: sigue[estado.cola.repetir] } });
  guardar();
}
export function volumen(v: number) {
  if (audio) { audio.volume = v; audio.muted = false; }
  poner({ volumen: v, mudo: false });
  guardar();
}
export function silenciar() {
  const mudo = !estado.mudo;
  if (audio) audio.muted = mudo;
  poner({ mudo });
  guardar();
}
export const verCompleta = (completa: EstadoReproductor["completa"]) => poner({ completa });
/** Para todo y guarda la barra hasta la próxima canción. */
export function cerrarReproductor() {
  audio?.pause();
  audio?.removeAttribute("src");
  audio?.load();
  retomar = 0;
  ponerTiempo(0, 0);
  poner({ cola: { ...COLA_VACIA, aleatorio: estado.cola.aleatorio, repetir: estado.cola.repetir }, canciones: {}, sonando: false, completa: "cerrada", fallo: null });
  guardar();
  sesion();
}

// ---- Ecualizador: se conecta la primera vez que se usa; sin él, el sonido va directo. ----
let cadena: { ctx: AudioContext; entrada: GainNode; bandas: BiquadFilterNode[] } | null = null;
function conectarEq() {
  if (!audio) return;
  if (!cadena) {
    const ctx = new AudioContext();
    const entrada = ctx.createGain();
    const bandas = BANDAS.map((hz, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? "lowshelf" : i === BANDAS.length - 1 ? "highshelf" : "peaking";
      // El último es una repisa: desde más abajo, para que se oiga.
      f.frequency.value = i === BANDAS.length - 1 ? 8000 : hz;
      f.Q.value = 1;
      return f;
    });
    ctx.createMediaElementSource(audio).connect(entrada);
    [entrada, ...bandas].reduce<AudioNode>((a, b) => (a === b ? a : a.connect(b)), entrada).connect(ctx.destination);
    cadena = { ctx, entrada, bandas };
  }
  void cadena.ctx.resume();
  const g = estado.eq.activo ? estado.eq.ganancias : BANDAS.map(() => 0);
  const ahora = cadena.ctx.currentTime;
  cadena.entrada.gain.setTargetAtTime(margenEq(g), ahora, 0.03);
  cadena.bandas.forEach((f, i) => f.gain.setTargetAtTime(g[i]!, ahora, 0.03));
}
export function ecualizar(ganancias: readonly number[], activo = true) {
  poner({ eq: { activo, ganancias: ganancias.map((g) => Math.max(-TOPE_BANDA, Math.min(TOPE_BANDA, g))) } });
  conectarEq();
  guardar();
}

// ---- La biblioteca: una sola copia para la página y la barra ----
let cargando: Promise<void> | null = null;
let otraVez: ReturnType<typeof setTimeout> | undefined;
export function cargarMusica(): Promise<void> {
  cargando ??= pedir<DatosMusica>("/api/musica").then((datos) => {
    poner({ datos, error: null });
    // Mientras se leen los títulos, se vuelve a mirar para irlos mostrando.
    clearTimeout(otraVez);
    if (datos.leyendo) otraVez = setTimeout(() => void cargarMusica(), 2000);
  }, (e: unknown) => poner({ error: e instanceof Error ? e.message : String(e) })).finally(() => { cargando = null; });
  return cargando;
}
/** Un cambio en listas o favoritas: se ve enseguida y, si no se pudo guardar, vuelve a como estaba. */
export async function cambiarMusica(c: CambioDeListas): Promise<string | undefined> {
  if (c.tipo !== "crearLista" && estado.datos) poner({ datos: aplicarCambio(estado.datos, c, "") });
  try {
    const { lista } = await postJson<{ lista?: string }>("/api/musica", c);
    if (c.tipo === "crearLista" && estado.datos) poner({ datos: aplicarCambio(estado.datos, c, lista!) });
    return lista;
  } catch (e) {
    await cargarMusica();
    throw e;
  }
}
export async function cambiarCarpetas(c: { tipo: "agregarCarpeta"; ruta: string } | { tipo: "quitarCarpeta"; carpeta: string }) {
  await postJson("/api/musica", c);
  await cargarMusica();
}
