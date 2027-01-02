/** Muestra en un lienzo lo que manda `/api/tele/ver`: el navegador descifra la imagen (WebCodecs) y el sonido llega sin comprimir. */
import { CANAL, codecH264, LectorScrcpy, Separador, separarSonido } from "./tele-flujo";

export const puedeVerTele = () => "VideoDecoder" in globalThis;

const HZ = 48_000;
/** El sonido espera esto antes de salir: absorbe tirones sin que se note el desfase con la imagen. */
const COLCHON = 0.06;

export type Fin = "cortada" | "otra";
export interface Reproductor { cerrar: () => void; sonido: AudioContext; volumen: GainNode }

export function reproducirTele(cuerpo: ReadableStream<Uint8Array>, lienzo: HTMLCanvasElement, avisar: { imagen: () => void; fin: (f: Fin) => void }): Reproductor {
  const sonido = new AudioContext({ sampleRate: HZ, latencyHint: "interactive" });
  const volumen = sonido.createGain();
  // Al reforzar el sonido, lo más fuerte se frena en vez de distorsionarse.
  const tope = new DynamicsCompressorNode(sonido, { threshold: -2, knee: 0, ratio: 20, attack: 0.002, release: 0.15 });
  volumen.connect(tope).connect(sonido.destination);
  const pintor = lienzo.getContext("2d", { alpha: false })!;
  const lector = cuerpo.getReader();
  let vivo = true;
  let hayImagen = false;
  let cuadro: VideoFrame | null = null;
  let pintando = 0;
  let cuando = 0;
  let config: Uint8Array | null = null;

  const terminar = (f?: Fin) => {
    if (!vivo) return;
    vivo = false;
    cancelAnimationFrame(pintando);
    cuadro?.close();
    void lector.cancel().catch(() => undefined);
    if (video.state !== "closed") video.close();
    void sonido.close();
    if (f) avisar.fin(f);
  };

  const video = new VideoDecoder({
    error: () => terminar("cortada"),
    output(f) {
      // Sólo importa el último: si la pantalla va más lenta que la tele, los de en medio no se pintan.
      cuadro?.close();
      cuadro = f;
      pintando ||= requestAnimationFrame(() => {
        pintando = 0;
        if (!cuadro) return;
        if (lienzo.width !== cuadro.displayWidth || lienzo.height !== cuadro.displayHeight) {
          lienzo.width = cuadro.displayWidth;
          lienzo.height = cuadro.displayHeight;
        }
        pintor.drawImage(cuadro, 0, 0);
        cuadro.close();
        cuadro = null;
        if (!hayImagen) avisar.imagen();
        hayImagen = true;
      });
    },
  });
  function sonar(datos: Uint8Array) {
    if (sonido.state !== "running" || datos.length < 4) return;
    const lados = separarSonido(datos);
    const b = sonido.createBuffer(2, lados[0].length, HZ);
    lados.forEach((l, n) => b.copyToChannel(l, n));
    // Tras un silencio o un tirón se vuelve a empezar; si se juntó mucho, se salta para no quedar atrás de la imagen.
    if (cuando < sonido.currentTime) cuando = sonido.currentTime + COLCHON;
    if (cuando >= sonido.currentTime + COLCHON * 4) return;
    const s = sonido.createBufferSource();
    s.buffer = b;
    s.connect(volumen);
    s.start(cuando);
    cuando += b.duration;
  }

  const imagenes = new LectorScrcpy();
  const sonidos = new LectorScrcpy();
  function recibir(canal: number, datos: Uint8Array) {
    if (canal === CANAL.otraPestana) return terminar("otra");
    for (const p of (canal === CANAL.imagen ? imagenes : sonidos).leer(datos)) {
      if (!vivo) return;
      if (canal === CANAL.sonido) {
        // Un sonido comprimido tocado como si no lo fuera es puro ruido: mejor callar.
        if (p.tipo === "cuadro" && sonidos.formato === "raw") sonar(p.datos);
      } else if (p.tipo === "config") {
        config = p.datos;
        video.configure({ codec: codecH264(config), optimizeForLatency: true });
      } else if (p.tipo === "cuadro" && config) {
        let data = p.datos;
        if (p.clave) {
          data = new Uint8Array(config.length + p.datos.length);
          data.set(config);
          data.set(p.datos, config.length);
        }
        video.decode(new EncodedVideoChunk({ type: p.clave ? "key" : "delta", timestamp: p.us, data }));
      }
    }
  }

  void (async () => {
    const separador = new Separador();
    while (vivo) {
      const { done, value } = await lector.read();
      if (done) break;
      for (const { canal, datos } of separador.leer(value)) recibir(canal, datos);
    }
    terminar("cortada");
  })().catch(() => terminar("cortada"));

  return { cerrar: () => terminar(), sonido, volumen };
}
