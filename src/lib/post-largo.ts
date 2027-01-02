import http from "node:http";
import https from "node:https";

/** POST sin el tope de 5 minutos de `fetch`: un modelo de esta PC puede tardar más en empezar a responder. */
export function enviar(url: string, cuerpo: unknown, signal: AbortSignal, cabeceras: Record<string, string> = {}): Promise<{ estado: number; texto: string }> {
  return new Promise((ok, mal) => {
    const datos = Buffer.from(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo));
    const p = (url.startsWith("https:") ? https : http).request(
      url,
      { method: "POST", signal, headers: { "content-type": "application/json", "content-length": datos.length, ...cabeceras } },
      (r) => {
        const partes: Buffer[] = [];
        r.on("data", (d: Buffer) => partes.push(d));
        r.on("end", () => ok({ estado: r.statusCode ?? 0, texto: Buffer.concat(partes).toString("utf8") }));
        r.on("error", mal);
      },
    );
    p.on("error", mal);
    p.end(datos);
  });
}

export async function postLargo(url: string, init: { method: "POST"; body: string; signal: AbortSignal; headers?: Record<string, string> }): Promise<Response> {
  const { texto, estado } = await enviar(url, init.body, init.signal, init.headers);
  return new Response(texto, { status: estado, headers: { "content-type": "application/json" } });
}
