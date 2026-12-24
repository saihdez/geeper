/** Fija cómo responde la puerta HTTP del motor de ArtCraft: permisos, CORS, cuerpos rotos y JSON. */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearManejador } from "@/servicios/artcraft-motor/puerta";

let servidor: http.Server;
let puerto = 0;
const vistos: unknown[] = [];

/** Unas dependencias que no tocan nada: cualquier cosa que se pida responde vacío y se anota. */
const falso: unknown = new Proxy({}, {
  get: () => new Proxy(() => undefined, {
    get: () => async (...a: unknown[]) => { vistos.push(a); return null; },
    apply: async () => null,
  }),
});

function pedir(ruta: string, o: { metodo?: string; host?: string; cabeceras?: Record<string, string>; cuerpo?: string | Buffer } = {}) {
  return new Promise<{ estado: number; cabeceras: http.IncomingHttpHeaders; cuerpo: string }>((listo, mal) => {
    const req = http.request({ host: "127.0.0.1", port: puerto, path: ruta, method: o.metodo ?? "GET", headers: { host: o.host ?? `localhost:${puerto}`, ...o.cabeceras } }, (res) => {
      let t = "";
      res.on("data", (c) => (t += c));
      res.on("end", () => listo({ estado: res.statusCode!, cabeceras: res.headers, cuerpo: t }));
    });
    req.on("error", mal);
    if (o.cuerpo) req.write(o.cuerpo);
    req.end();
  });
}

beforeAll(async () => {
  let manejar: ReturnType<typeof crearManejador> = async () => {};
  servidor = http.createServer((req, res) => void manejar(req, res));
  await new Promise<void>((l) => servidor.listen(0, "127.0.0.1", () => l()));
  puerto = (servidor.address() as AddressInfo).port;
  manejar = crearManejador(falso as never, puerto);
});
afterAll(() => new Promise<void>((l) => servidor.close(() => l())));

describe("puerta de ArtCraft", () => {
  it("rechaza otro host, otro origen y métodos raros, sin CORS", async () => {
    const h = await pedir("/geeper", { host: "evil.com" });
    expect([h.estado, JSON.parse(h.cuerpo)]).toEqual([403, { success: false, error_message: "Host no permitido" }]);
    const o = await pedir("/geeper", { cabeceras: { origin: "https://evil.com" } });
    expect([o.estado, JSON.parse(o.cuerpo).error_message]).toEqual([403, "Origen no permitido"]);
    const m = await pedir("/geeper", { metodo: "PATCH" });
    expect([m.estado, JSON.parse(m.cuerpo).error_message]).toEqual([405, "Método no permitido"]);
  });

  it("OPTIONS responde el permiso de CORS al origen de ArtCraft", async () => {
    const r = await pedir("/v1/loquesea", { metodo: "OPTIONS", cabeceras: { origin: "tauri://localhost", "access-control-request-headers": "x-a" } });
    expect(r.estado).toBe(204);
    expect(r.cabeceras).toMatchObject({ "access-control-allow-origin": "tauri://localhost", "access-control-allow-credentials": "true", vary: "Origin", "access-control-allow-methods": "GET, HEAD, POST, PUT, DELETE", "access-control-allow-headers": "x-a", "access-control-max-age": "600" });
  });

  it("/geeper dice quién es", async () => {
    const r = await pedir("/geeper");
    expect([r.estado, r.cuerpo]).toEqual([200, JSON.stringify({ geeper: true, motor: "artcraft" })]);
  });

  it("medios: token malo o método que no va → 404 con CORS", async () => {
    const r = await pedir("/medios/malo/archivo.png", { cabeceras: { origin: "http://localhost" } });
    expect(r.estado).toBe(404);
    expect(r.cabeceras["access-control-allow-origin"]).toBe("http://localhost");
    expect((await pedir("/medios/m_0123456789abcdef0123456789abcdef/a.png", { metodo: "POST" })).estado).toBe(404);
  });

  it("un JSON roto es 400", async () => {
    const roto = await pedir("/v1/media_files/rename/x", { metodo: "POST", cabeceras: { "content-type": "application/json" }, cuerpo: "{no" });
    expect([roto.estado, JSON.parse(roto.cuerpo)]).toEqual([400, { success: false, error_message: "No se pudo leer el pedido." }]);
  });

  it("lo demás va a la API, sin caché, con las cookies de sesión si faltan y sin cuerpo en HEAD", async () => {
    const r = await pedir("/v1/no-existe/");
    expect(r.cabeceras["content-type"]).toBe("application/json");
    expect(r.cabeceras["cache-control"]).toBe("no-store");
    expect(r.cabeceras["set-cookie"]?.map((c) => c.split("=")[0])).toEqual(["session", "visitor"]);
    expect({ estado: r.estado, cuerpo: r.cuerpo }).toMatchSnapshot();
    const conSesion = await pedir("/v1/no-existe", { cabeceras: { cookie: "a=1; session=x" } });
    expect(conSesion.cabeceras["set-cookie"]).toBeUndefined();
    const head = await pedir("/v1/no-existe", { metodo: "HEAD" });
    expect([head.estado, head.cuerpo]).toEqual([r.estado, ""]);
  });
});
