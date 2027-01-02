import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { coloresBarraTitulo } from "../escritorio/reglas";
import { pedirAlControl } from "@/lib/actualizar-app";

describe("barra de título de la app", () => {
  it("sigue el color del tema y elige botones que se vean", () => {
    expect(coloresBarraTitulo("#161618")).toEqual({ color: "#161618", symbolColor: "#f2f2f7", height: 52 });
    expect(coloresBarraTitulo("#f6f6f8").symbolColor).toBe("#1c1c1e");
  });
  it("sin color o con uno raro, queda oscura", () => {
    expect(coloresBarraTitulo(null).color).toBe("#161618");
    expect(coloresBarraTitulo("red").color).toBe("#161618");
  });
});

describe("actualizar la app desde Configuración", () => {
  let servidor: http.Server | null = null;
  afterEach(() => new Promise<void>((ok) => (servidor ? servidor.close(() => ok()) : ok())));

  async function control(): Promise<{ url: string; pedidos: string[] }> {
    const pedidos: string[] = [];
    servidor = http.createServer((req, res) => {
      pedidos.push(`${req.method} ${req.url}`);
      const ok = req.headers["x-geeper-clave"] === "clave";
      res.writeHead(ok ? 200 : 403, { "content-type": "application/json" });
      res.end(JSON.stringify(ok ? { version: "0.1.88", sePuede: true, fase: "al-dia" } : { error: "clave" }));
    });
    await new Promise<void>((ok) => servidor!.listen(0, "127.0.0.1", () => ok()));
    const dir = servidor.address() as { port: number };
    return { url: `http://127.0.0.1:${dir.port}`, pedidos };
  }

  it("fuera de la app no hay nada que actualizar", async () => {
    expect(await pedirAlControl(undefined, {})).toEqual({ disponible: false });
  });
  it("sólo habla con un control en 127.0.0.1", async () => {
    expect(await pedirAlControl(undefined, { GEEPER_CONTROL_URL: "http://ejemplo.com:80", GEEPER_CONTROL_CLAVE: "clave" })).toEqual({ disponible: false });
  });
  it("lee el estado y pide buscar con la clave", async () => {
    const { url, pedidos } = await control();
    const env = { GEEPER_CONTROL_URL: url, GEEPER_CONTROL_CLAVE: "clave" };
    expect(await pedirAlControl(undefined, env)).toMatchObject({ disponible: true, version: "0.1.88", fase: "al-dia" });
    await pedirAlControl("buscar", env);
    expect(pedidos).toEqual(["GET /actualizacion", "POST /actualizacion/buscar"]);
  });
  it("con otra clave, avisa del error", async () => {
    const { url } = await control();
    await expect(pedirAlControl(undefined, { GEEPER_CONTROL_URL: url, GEEPER_CONTROL_CLAVE: "otra" })).rejects.toThrow(/clave/);
  });
});
