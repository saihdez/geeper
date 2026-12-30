/** Muestra en un lienzo lo que manda `/api/tele/ver`: el navegador descifra la imagen y el sonido (WebCodecs). */
import { CANAL, codecH264, LectorScrcpy, Separador } from "./tele-flujo";

export const puedeVerTele = () => "VideoDecoder" in globalThis && "AudioDecoder" in globalThis;

const HZ = 48_000;
/** El sonido espera esto antes de salir: absorbe tirones sin que se note el desfase con la imagen. */
const COLCHON = 0.06;

export type Fin = "cortada" | "otra";
export interface Reproductor { cerrar: () => void; sonido: AudioContext; volumen: GainNode }

export function reproducirTele(cuerpo: ReadableStream<Uint8Array>, lienzo: HTMLCanvasElement, avisar: { imagen: () => void; fin: (f: Fin) => void }): Reproductor {
  const sonido = new AudioContext({ sampleRate: HZ, latencyHint: "interactive" });
  const volumen = sonido.createGain();
  volumen.connect(sonido.destination);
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
    if (audio.state !== "closed") audio.close();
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
  const audio = new AudioDecoder({
    error: () => terminar("cortada"),
    output(d) {
      if (sonido.state === "running") {
        const b = sonido.createBuffer(d.numberOfChannels, d.numberOfFrames, d.sampleRate);
        for (let c = 0; c < d.numberOfChannels; c++) d.copyTo(b.getChannelData(c), { planeIndex: c, format: "f32-planar" });
        // Tras un silencio o un tirón se vuelve a empezar; si se juntó mucho, se salta para no quedar atrás de la imagen.
        if (cuando < sonido.currentTime) cuando = sonido.currentTime + COLCHON;
        if (cuando < sonido.currentTime + COLCHON * 4) {
          const s = sonido.createBufferSource();
          s.buffer = b;
          s.connect(volumen);
          s.start(cuando);
          cuando += b.duration;
        }
      }
      d.close();
    },
  });
  audio.configure({ codec: "opus", sampleRate: HZ, numberOfChannels: 2 });

  const imagenes = new LectorScrcpy();
  const sonidos = new LectorScrcpy();
  function recibir(canal: number, datos: Uint8Array) {
    if (canal === CANAL.otraPestana) return terminar("otra");
    for (const p of (canal === CANAL.imagen ? imagenes : sonidos).leer(datos)) {
      if (!vivo) return;
      if (canal === CANAL.sonido) {
        if (p.tipo === "cuadro") audio.decode(new EncodedAudioChunk({ type: "key", timestamp: p.us, data: p.datos }));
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
