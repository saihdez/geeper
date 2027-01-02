/** Las imágenes dibujadas en la Mac: lo que se baja, retomar una descarga cortada y lo que se le pide al motor. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASEO_MAXIMO } from "@/lib/con-vida";
import { AMPLIACION_MAX } from "@/lib/qc";
import { argsImagen, bajarPieza, TAMANO, imagenLocalLista, imagenLocalPosible, MOTOR, PESOS } from "@/lib/imagen-local";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper imagen "));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

it("todo se baja por https, de una versión fija y con su huella", () => {
  for (const p of [MOTOR, ...Object.values(PESOS)]) {
    expect(p.url).toMatch(/^https:\/\/(github\.com\/.+\/releases\/download\/|huggingface\.co\/.+\/resolve\/[a-f0-9]{40}\/)/);
    expect(p.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(p.bytes).toBeGreaterThan(1e6);
  }
});

it("sólo en una Mac con chip de Apple y memoria de sobra", () => {
  expect(imagenLocalPosible("darwin-arm64", 16 * 2 ** 30)).toBe(true);
  expect(imagenLocalPosible("darwin-arm64", 8 * 2 ** 30)).toBe(false);
  expect(imagenLocalPosible("linux-x64", 64 * 2 ** 30)).toBe(false);
  expect(imagenLocalLista(dir)).toBe(false);
});

it("la imagen tiene la forma del video", () => {
  const lado = (f: "9:16" | "16:9" | "1:1", l: string) => { const a = argsImagen("x", f, 7, "/s.png"); return Number(a[a.indexOf(l) + 1]); };
  expect(lado("9:16", "-W") / lado("9:16", "-H")).toBeCloseTo(9 / 16, 1);
  expect(lado("16:9", "-W") / lado("16:9", "-H")).toBeCloseTo(16 / 9, 1);
  expect(lado("1:1", "-W")).toBe(lado("1:1", "-H"));
});

it("ni con el mayor acercamiento se estira a más del doble: el control de calidad lo rechazaría", () => {
  for (const [f, [w, h]] of Object.entries({ "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080] } as const)) {
    const [iw, ih] = TAMANO[f as keyof typeof TAMANO];
    expect(Math.max(w / iw, h / ih) * PASEO_MAXIMO).toBeLessThanOrEqual(AMPLIACION_MAX);
    expect([iw % 16, ih % 16]).toEqual([0, 0]);
  }
});

describe("bajar una pieza", () => {
  const datos = Buffer.from("una imagen vale más que mil palabras");
  const sha256 = createHash("sha256").update(datos).digest("hex");
  const rangos: (string | undefined)[] = [];
  let url = "";
  let cortar = false;
  const servidor = http.createServer((req, res) => {
    rangos.push(req.headers.range);
    const desde = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
    if (desde >= datos.length) return void res.writeHead(416).end();
    res.writeHead(desde ? 206 : 200, { "content-length": datos.length - desde });
    if (!cortar) return void res.end(datos.subarray(desde));
    cortar = false;
    res.write(datos.subarray(desde, desde + 10), () => setTimeout(() => res.destroy(), 50));
  });
  beforeAll(async () => {
    await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`;
  });
  afterAll(() => { servidor.close(); });

  it("si se corta, sigue desde donde quedó", async () => {
    const destino = path.join(dir, "cortada");
    cortar = true;
    await bajarPieza({ url, sha256 }, destino, () => undefined, undefined, 3, 5);
    expect(fs.readFileSync(destino)).toEqual(datos);
    expect(rangos).toEqual([undefined, "bytes=10-"]);
    expect(fs.existsSync(`${destino}.parte`)).toBe(false);
  });

  it("si ya estaba entera, sólo la comprueba", async () => {
    const destino = path.join(dir, "entera");
    fs.writeFileSync(`${destino}.parte`, datos);
    await bajarPieza({ url, sha256 }, destino, () => undefined, undefined, 1, 5);
    expect(fs.readFileSync(destino)).toEqual(datos);
  });

  it("si no es lo esperado, no la deja en su lugar", async () => {
    const destino = path.join(dir, "mala");
    await expect(bajarPieza({ url, sha256: "0".repeat(64) }, destino, () => undefined, undefined, 1, 5)).rejects.toThrow(/dañada/);
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("mala"))).toEqual([]);
  });
});
