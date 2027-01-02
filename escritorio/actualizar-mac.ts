/**
 * Actualizar Geeper en macOS sin la firma de pago de Apple (las reglas puras están en actualizar.ts).
 *
 * El actualizador de electron-updater para macOS (Squirrel.Mac) sólo acepta una app firmada con un Developer ID
 * (US$99 al año). Éste hace lo mismo a mano, con la misma forma que electron-updater para que la carcasa lo use
 * igual: mira `latest-mac.yml` en el canal, baja el .zip de la versión nueva, comprueba su huella (sha512) y
 * lo descomprime. Al cerrar Geeper, un script pequeño espera a que la app termine, la cambia por la nueva
 * (si algo falla, deja la vieja donde estaba) y, si se pidió, la vuelve a abrir. Lo bajado con Node no queda
 * «en cuarentena», así que macOS no vuelve a preguntar al abrirla.
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { esMayor, leerVersionMac, type VersionMac } from "./actualizar";

/** Espera a que la app termine, la cambia por la nueva y la abre. Las rutas llegan como argumentos ($1…$4). */
const SCRIPT_CAMBIAR = `pid="$1"; app="$2"; nueva="$3"; relanzar="$4"
i=0
while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 240 ]; do sleep 0.5; i=$((i+1)); done
viejo="$app.anterior"
rm -rf "$viejo"
if mv "$app" "$viejo"; then
  if mv "$nueva" "$app"; then rm -rf "$viejo"; else mv "$viejo" "$app"; fi
fi
xattr -dr com.apple.quarantine "$app" 2>/dev/null
[ "$relanzar" = 1 ] && open "$app"
exit 0`;

interface Resultado { isUpdateAvailable: boolean; updateInfo: { version: string } }

export class ActualizadorMac extends EventEmitter {
  // Lo que la carcasa le pone a electron-updater; aquí no hace falta (siempre baja sola y se instala al cerrar).
  logger: unknown = null;
  autoDownload = true;
  autoInstallOnAppQuit = false;
  disableDifferentialDownload = true;
  disableWebInstaller = true;
  private canal = "";
  private bajando: Promise<void> | null = null;
  private lista: string | null = null;

  constructor(private readonly op: { version: string; app: string; temporal: string; arch: string; anotar: (m: unknown) => void }) {
    super();
  }

  setFeedURL(f: { url: string }): void {
    this.canal = f.url.replace(/\/+$/, "");
  }

  async checkForUpdates(): Promise<Resultado> {
    this.emit("checking-for-update");
    try {
      const r = await fetch(`${this.canal}/latest-mac.yml`, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`No se pudo leer latest-mac.yml (${r.status}).`);
      const info = leerVersionMac(await r.text(), this.op.arch);
      if (!info) throw new Error("latest-mac.yml no trae un .zip para esta Mac.");
      if (!esMayor(info.version, this.op.version)) {
        this.emit("update-not-available", { version: info.version });
        return { isUpdateAvailable: false, updateInfo: { version: info.version } };
      }
      if (!this.bajando && !this.lista) {
        this.emit("update-available", { version: info.version });
        this.bajando = this.bajar(info)
          .catch((e: unknown) => {
            this.op.anotar(e);
            this.emit("error", e instanceof Error ? e : new Error(String(e)));
          })
          .finally(() => { this.bajando = null; });
      }
      return { isUpdateAvailable: true, updateInfo: { version: info.version } };
    } catch (e) {
      this.emit("error", e instanceof Error ? e : new Error(String(e)));
      throw e;
    }
  }

  /** Baja el .zip, comprueba la huella y lo descomprime en una carpeta temporal. */
  private async bajar(info: VersionMac): Promise<void> {
    const dir = path.join(this.op.temporal, "geeper-actualizacion");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const zip = path.join(dir, info.archivo);
    const r = await fetch(`${this.canal}/${encodeURIComponent(info.archivo)}`, { signal: AbortSignal.timeout(60 * 60_000) });
    if (!r.ok || !r.body) throw new Error(`No se pudo bajar la versión nueva (${r.status}).`);
    const total = Number(r.headers.get("content-length")) || info.tamano || 0;
    const huella = createHash("sha512");
    let recibido = 0;
    let ultimo = -1;
    const contar = new Transform({
      transform: (trozo: Buffer, _cod, listo) => {
        huella.update(trozo);
        recibido += trozo.length;
        const pct = total ? Math.min(99, Math.floor((recibido / total) * 100)) : 0;
        if (pct !== ultimo) {
          ultimo = pct;
          this.emit("download-progress", { percent: pct });
        }
        listo(null, trozo);
      },
    });
    await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), contar, fs.createWriteStream(zip));
    if (huella.digest("base64") !== info.sha512) throw new Error("La versión nueva llegó incompleta o dañada: se vuelve a intentar más tarde.");
    const destino = path.join(dir, "nueva");
    await new Promise<void>((ok, mal) => execFile("ditto", ["-x", "-k", zip, destino], { windowsHide: true }, (e) => (e ? mal(e) : ok())));
    fs.rmSync(zip, { force: true });
    const app = fs.readdirSync(destino).find((n) => n.endsWith(".app"));
    if (!app) throw new Error("El .zip de la versión nueva no trae la app.");
    this.lista = path.join(destino, app);
    this.emit("update-downloaded", { version: info.version });
  }

  /** Deja listo el cambio para cuando la app termine; quien llama cierra la app enseguida. */
  quitAndInstall(_silencioso = true, relanzar = false): void {
    if (!this.lista) return;
    const p = spawn("/bin/sh", ["-c", SCRIPT_CAMBIAR, "geeper-actualizar", String(process.pid), this.op.app, this.lista, relanzar ? "1" : "0"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    p.on("error", (e) => this.op.anotar(e));
    p.unref();
  }
}
