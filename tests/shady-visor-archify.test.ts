import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET } from "../src/app/archify/[pieza]/route";
import { servirVisorArchify } from "../scripts/shady/mapas";

const pedirAShady = vi.hoisted(() => vi.fn());
vi.mock("@/servicios/shady/cliente", () => ({ pedirAShady, ShadyApagado: class extends Error {} }));

const raiz = mkdtempSync(path.join(os.tmpdir(), "visor-archify-"));
const overlay = path.join(raiz, "modules", "code-analysis", "overlay");
let servidor: http.Server;
let base = "";

beforeAll(async () => {
  vi.stubEnv("ARCHIFY_CLI", path.join(raiz, "bin", "archify.mjs"));
  mkdirSync(path.join(overlay, "client"), { recursive: true });
  mkdirSync(path.join(overlay, "vendor"));
  writeFileSync(path.join(overlay, "client", "atlas3d.js"), "visor");
  writeFileSync(path.join(overlay, "vendor", "three.min.js"), "tres");
  writeFileSync(path.join(overlay, "client", "privado.js"), "no");
  servidor = http.createServer((req, res) => {
    if (!servirVisorArchify(req, res)) res.writeHead(418).end();
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((listo) => servidor.close(listo));
  vi.unstubAllEnvs();
  rmSync(raiz, { recursive: true, force: true });
});

it("entrega las piezas del visor desde el Archify instalado", async () => {
  const js = await fetch(`${base}/visor-archify/atlas3d.js`);
  expect(js.headers.get("content-type")).toContain("text/javascript");
  expect(await js.text()).toBe("visor");
  expect(await (await fetch(`${base}/visor-archify/three.min.js`)).text()).toBe("tres");
});

it("no entrega otros archivos y avisa si falta una pieza", async () => {
  for (const pieza of ["privado.js", "constructor", "..%2Fclient%2Fprivado.js", "atlas3d.css"]) {
    expect((await fetch(`${base}/visor-archify/${pieza}`)).status).toBe(404);
  }
});

it("deja pasar lo que no es suyo", async () => {
  expect((await fetch(`${base}/mapas`)).status).toBe(418);
  expect((await fetch(`${base}/visor-archify/atlas3d.js`, { method: "POST" })).status).toBe(418);
});

it("Geeper lee la pieza del Archify de este equipo sin depender del servicio, y si no está se la pide", async () => {
  const pedir = (pieza: string) => GET(new Request("http://x"), { params: Promise.resolve({ pieza }) });
  const js = await pedir("atlas3d.js");
  expect(js.headers.get("content-type")).toContain("text/javascript");
  expect(await js.text()).toBe("visor");
  expect(pedirAShady).not.toHaveBeenCalled();
  pedirAShady.mockResolvedValueOnce(new Response("estilo", { headers: { "content-type": "text/css" } }));
  expect(await (await pedir("atlas3d.css")).text()).toBe("estilo");
  expect(pedirAShady).toHaveBeenCalledWith("/visor-archify/atlas3d.css", { method: "GET" });
  expect((await pedir("privado.js")).status).toBe(404);
});
