import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { URL_NIM } from "../nemotron";

export interface RespuestaNvidia {
  estado: number;
  texto: string;
  esperaMs?: number;
}

/** No compartir sockets ociosos entre turnos. Un cierre tras [DONE] ya no pierde la respuesta. */
export function solicitarNvidia(cuerpo: unknown, clave: string, signal: AbortSignal, url = URL_NIM, intento = 0): Promise<RespuestaNvidia> {
  return new Promise((resolve, reject) => {
    const datos = Buffer.from(JSON.stringify(cuerpo));
    const transporte = url.startsWith("https:") ? https : http;
    let conectado = false;
    let recibida = false;
    const req = transporte.request(url, {
      method: "POST", agent: false, signal,
      // En un reintento rota las direcciones del mismo host. Conserva TLS y su nombre de servidor.
      ...(intento ? { lookup: rotarDirecciones(intento) } : {}),
      headers: { "content-type": "application/json", "content-length": datos.length, authorization: "Bearer " + clave },
    }, res => {
      recibida = true;
      const estado = res.statusCode ?? 0;
      const segundos = Number(res.headers["retry-after"]);
      const esperaMs = Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : undefined;
      const eventos = res.headers["content-type"]?.includes("text/event-stream");
      let texto = "";
      const terminar = () => resolve({ estado, texto, esperaMs });
      res.setEncoding("utf8");
      res.on("data", (trozo: string) => {
        texto += trozo;
        if (eventos && /(?:^|\n)data:\s*\[DONE\]\s*$/.test(texto.slice(-80))) {
          terminar();
          res.destroy();
        }
      });
      res.on("error", reject);
      res.on("end", terminar);
    });
    const conectar = setTimeout(() => req.destroy(Object.assign(new Error("Conexión"), { code: "ETIMEDOUT" })), 12_000);
    req.once("close", () => clearTimeout(conectar));
    req.on("error", error => {
      const e = error as NodeJS.ErrnoException;
      if (e.code === "ETIMEDOUT" && !recibida) e.code = conectado ? "ESPERA_NIM" : "CONEXION_NIM";
      reject(e);
    });
    // Un modelo razonando puede tardar en empezar. Una transmisión activa renueva el plazo.
    req.setTimeout(180_000, () => req.destroy(Object.assign(new Error("Inactividad de NVIDIA"), { code: "ETIMEDOUT" })));
    req.on("socket", socket => {
      socket.setKeepAlive(true, 15_000);
      socket.once(transporte === https ? "secureConnect" : "connect", () => {
        conectado = true;
        clearTimeout(conectar);
      });
    });
    req.end(datos);
  });
}

function rotarDirecciones(intento: number): import("node:net").LookupFunction {
  return (host, opciones, callback) => {
    lookup(host, { ...opciones, all: true }, (error, ips) => {
      if (error || !ips.length) return callback(error ?? Object.assign(new Error("DNS"), { code: "ENOTFOUND" }), "", 0);
      const i = intento % ips.length;
      if (opciones.all) callback(null, [...ips.slice(i), ...ips.slice(0, i)]);
      else callback(null, ips[i]!.address, ips[i]!.family);
    });
  };
}

/** Mostrar sólo categorías conocidas. Los errores de red pueden incluir datos privados. */
export function falloNvidia(error: unknown) {
  const codigo = (error as NodeJS.ErrnoException | undefined)?.code;
  switch (codigo) {
    case "ENOTFOUND": case "EAI_AGAIN": return "no se pudo resolver la dirección de NVIDIA";
    case "CONEXION_NIM": return "se agotó el tiempo de conexión con NVIDIA";
    case "ESPERA_NIM": return "NVIDIA aceptó la conexión pero no respondió a tiempo";
    case "ETIMEDOUT": return "NVIDIA dejó de enviar datos";
    case "ECONNRESET": case "EPIPE": case "ERR_STREAM_PREMATURE_CLOSE": return "se interrumpió la transmisión de NVIDIA";
    case "ENETUNREACH": case "EHOSTUNREACH": return "no hay conexión de red con NVIDIA";
    default: return "falló la conexión con NVIDIA";
  }
}
