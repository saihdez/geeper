/**
 * La imagen y el sonido de la tele para verla en el navegador (`/tv/tele`). Los saca el servidor de scrcpy (Apache 2.0),
 * que corre dentro de Android; Geeper lo baja una vez con su huella fijada. Una sola pestaña a la vez: dos quitan fluidez.
 */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { adbTele, bajarComprobado, CASA, type CasaTele, esperarAndroid, lanzarAdb, subirVolumen } from "./tele-emulador";
import { CANAL, codificarOrden, envolver, type Orden } from "./tele-flujo";

const VERSION = "5.2";
const SCRCPY = {
  url: `https://github.com/Genymobile/scrcpy/releases/download/v${VERSION}/scrcpy-server-v${VERSION}`,
  sha256: "24c077cb675b72adfa759e9d46a561585201a999fba172e196de85c71aae7e56",
};
const EN_TELE = "/data/local/tmp/geeper-ver.jar";

interface Sesion { control: net.Socket | null; cerrar: (porOtra?: boolean) => void }
// En globalThis: la imagen y el control son rutas distintas, y Next carga cada una por separado.
const g = globalThis as unknown as { __verTele?: Sesion | null };

async function servidor(c: CasaTele): Promise<string> {
  const f = path.join(c.dir, `ver-${VERSION}.jar`);
  if (!existsSync(f)) {
    const tmp = `${f}.${process.pid}`;
    try {
      await bajarComprobado(SCRCPY, tmp);
      await fs.rename(tmp, f);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  return f;
}

const conectar = (puerto: number) => new Promise<net.Socket>((ok, no) => {
  const s = net.connect(puerto, "127.0.0.1", () => ok(s));
  s.once("error", no);
  s.setNoDelay(true);
});

/** adb acepta la conexión aunque adentro no haya nadie todavía: el primer byte dice que el servidor ya atiende. */
async function primera(puerto: number, sigue: () => boolean): Promise<net.Socket> {
  for (const limite = Date.now() + 20_000; Date.now() < limite && sigue(); await new Promise((r) => setTimeout(r, 100))) {
    const s = await conectar(puerto).catch(() => null);
    if (!s) continue;
    const llego = await new Promise<boolean>((ok) => {
      s.once("readable", () => ok(s.read(1) !== null)).once("close", () => ok(false)).once("error", () => ok(false));
    });
    if (llego) return s;
    s.destroy();
  }
  throw new Error("La tele no mandó su imagen");
}

/** La respuesta que lee la página: imagen y sonido juntos. Al cortarla se cierra todo lo de adentro. */
export function flujoTele(c: CasaTele = CASA): ReadableStream<Uint8Array> {
  g.__verTele?.cerrar(true);
  const abiertos: { destroy: () => void }[] = [];
  let puerto = 0;
  let vivo = true;
  let salida!: ReadableStreamDefaultController<Uint8Array>;
  const canales: net.Socket[] = [];
  const sesion: Sesion = {
    control: null,
    cerrar(porOtra = false) {
      if (!vivo) return;
      vivo = false;
      if (g.__verTele === sesion) g.__verTele = null;
      for (const a of abiertos) a.destroy();
      if (puerto) void adbTele(c, ["forward", "--remove", `tcp:${puerto}`]).catch(() => undefined);
      try {
        if (porOtra) salida.enqueue(envolver(CANAL.otraPestana, new Uint8Array(0)));
        salida.close();
      } catch { /* la página ya se había ido */ }
    },
  };
  g.__verTele = sesion;

  async function empezar() {
    await esperarAndroid(c, 240_000, () => vivo);
    const jar = await servidor(c);
    if (!vivo) return;
    const puesto = await adbTele(c, ["push", jar, EN_TELE], 30_000);
    if (puesto.codigo !== 0) throw new Error(puesto.stderr);
    const id = randomInt(1, 0x7fffffff).toString(16).padStart(8, "0");
    puerto = Number((await adbTele(c, ["forward", "tcp:0", `localabstract:scrcpy_${id}`])).stdout.trim());
    if (!puerto) throw new Error("adb no dio un puerto");
    if (!vivo) return void adbTele(c, ["forward", "--remove", `tcp:${puerto}`]).catch(() => undefined);
    const p = lanzarAdb(c, ["shell", `CLASSPATH=${EN_TELE} app_process / com.genymobile.scrcpy.Server ${VERSION} scid=${id} log_level=warn tunnel_forward=true send_device_meta=false cleanup=false clipboard_autosync=false video_codec=h264 video_bit_rate=10000000 max_fps=60 audio_codec=raw`]);
    abiertos.push({ destroy: () => p.kill() });
    p.once("exit", () => sesion.cerrar()).once("error", () => sesion.cerrar());

    // El orden importa: imagen, sonido y control.
    for (const canal of [CANAL.imagen, CANAL.sonido, null]) {
      const s = canal === CANAL.imagen ? await primera(puerto, () => vivo) : await conectar(puerto);
      abiertos.push(s);
      if (!vivo) return void s.destroy();
      s.on("error", () => sesion.cerrar()).on("close", () => sesion.cerrar());
      if (canal === null) {
        s.resume();
        sesion.control = s;
        continue;
      }
      canales.push(s);
      // Android recuerda un volumen por cada salida: el de ésta sólo se puede subir cuando su sonido ya sale por aquí.
      if (canal === CANAL.sonido) s.once("data", () => void subirVolumen(c).catch((e: unknown) => console.error("[tele] El volumen", e)));
      s.on("data", (d: Buffer) => {
        if (!vivo) return;
        salida.enqueue(envolver(canal, d));
        // Si la página se atrasa, se espera: guardar aquí lo que no alcanza a leer sólo suma retraso.
        if ((salida.desiredSize ?? 0) <= 0) for (const x of canales) x.pause();
      });
    }
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      salida = controller;
      void empezar().catch((e: unknown) => {
        if (vivo) console.error("[tele] ver", e);
        sesion.cerrar();
      });
    },
    pull() { for (const x of canales) x.resume(); },
    cancel() { sesion.cerrar(); },
  }, new ByteLengthQueuingStrategy({ highWaterMark: 4 * 2 ** 20 }));
}

/** Manda una orden del control; false si nadie está viendo la tele. */
export function mandarATele(o: Orden): boolean {
  return g.__verTele?.control ? (g.__verTele.control.write(codificarOrden(o)), true) : false;
}
