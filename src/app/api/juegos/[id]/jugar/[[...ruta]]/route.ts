import fs from "node:fs/promises";
import { manejar } from "@/lib/http";
import { archivoDeJuego, tipoMime } from "@/servicios/juegos";
import { IdJuego } from "@/lib/juegos-texto";

export const dynamic = "force-dynamic";

/**
 * Lo que se mete al principio del juego para grabar partidas: graba el lienzo (y el sonido que el juego manda
 * a los parlantes) con MediaRecorder cuando la página de Geeper lo pide, y le devuelve el WebM. El juego
 * corre aislado (sin acceso a Geeper), así que se hablan sólo por mensajes.
 */
const GRABADOR = `(() => {
  const destinos = new WeakMap();
  let mezcla = null;
  try {
    const conectar = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destino, ...resto) {
      const r = conectar.call(this, destino, ...resto);
      try {
        if (typeof AudioDestinationNode !== "undefined" && destino instanceof AudioDestinationNode) {
          let m = destinos.get(destino.context);
          if (!m) { m = destino.context.createMediaStreamDestination(); destinos.set(destino.context, m); mezcla = m; }
          conectar.call(this, m);
        }
      } catch (e) {}
      return r;
    };
  } catch (e) {}
  let rec = null;
  let partes = [];
  const avisar = (d) => parent.postMessage(Object.assign({ geeper: true }, d), "*");
  addEventListener("message", (e) => {
    if (e.source !== parent || !e.data || e.data.geeper !== true) return;
    if (e.data.pide === "grabar") {
      const lienzo = document.querySelector("canvas");
      if (!lienzo || !lienzo.captureStream || typeof MediaRecorder === "undefined") return avisar({ estado: "no-se-puede" });
      const flujo = lienzo.captureStream(30);
      if (mezcla) for (const pista of mezcla.stream.getAudioTracks()) flujo.addTrack(pista);
      const tipo = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      partes = [];
      rec = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 12000000 });
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
      rec.onstop = () => avisar({ estado: "grabado", video: new Blob(partes, { type: "video/webm" }) });
      rec.start(1000);
      avisar({ estado: "grabando", lienzo: { ancho: lienzo.width, alto: lienzo.height } });
    } else if (e.data.pide === "parar" && rec && rec.state !== "inactive") rec.stop();
  });
  addEventListener("load", () => avisar({ estado: "listo" }));
})();`;

/**
 * El juego armado (`codigo/dist`) para jugarlo dentro de Geeper. Va aislado con `sandbox` (origen propio,
 * sin cookies ni acceso a la página de Geeper ni a su API: el proxy rechaza lo que no sea GET de un origen
 * opaco) y sin internet (CSP): es código escrito por un modelo.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; ruta?: string[] }> }) {
  return manejar(async () => {
    const { id: crudo, ruta = [] } = await ctx.params;
    const id = IdJuego.parse(crudo);
    const rel = ruta.join("/");
    const cabeceras: Record<string, string> = {
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      // También a lo que no es la página: un SVG (u otro documento) escrito por el modelo y abierto directo
      // no corre con el origen de Geeper.
      "content-security-policy": "sandbox allow-scripts allow-pointer-lock",
    };
    if (rel === "__geeper/grabador.js") return new Response(GRABADOR, { headers: { ...cabeceras, "content-type": "text/javascript; charset=utf-8" } });
    let abs: string;
    try {
      abs = await archivoDeJuego(id, rel, "dist");
    } catch {
      return new Response("No existe", { status: 404, headers: cabeceras });
    }
    const st = await fs.stat(abs).catch(() => null);
    if (!st?.isFile()) return new Response("No existe", { status: 404, headers: cabeceras });
    const tipo = tipoMime(abs);
    if (tipo.startsWith("text/html")) {
      const base = `/api/juegos/${id}/jugar/`;
      const html = (await fs.readFile(abs, "utf8")).replace(/<head([^>]*)>/i, `<head$1><base href="${base}"><script src="${base}__geeper/grabador.js"></script>`);
      return new Response(html, {
        headers: {
          ...cabeceras,
          "content-type": tipo,
          "content-security-policy": [
            "sandbox allow-scripts allow-pointer-lock",
            "default-src 'self' data: blob:",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "media-src 'self' data: blob:",
            "connect-src 'self' data: blob:",
            "font-src 'self' data:",
            "worker-src 'self' blob:",
            "form-action 'none'",
            "frame-ancestors 'self'",
          ].join("; "),
        },
      });
    }
    return new Response(new Uint8Array(await fs.readFile(abs)), { headers: { ...cabeceras, "content-type": tipo, "content-length": String(st.size) } });
  });
}
