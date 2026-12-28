import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { avisosDeVigia, certificadoPorVencer, direccionVigilable, porcentaje, siguienteEstado, toca, type EstadoPagina, type Lectura } from "@/lib/vigia";
import { cambiarVigia, leerVigia, revisarPaginas, visitar } from "@/lib/vigia-disco";

const BIEN: Lectura = { ok: true, ms: 120, codigo: 200 };
const MAL: Lectura = { ok: false, ms: 90, codigo: 503, motivo: "http" };
const T0 = Date.parse("2026-12-27T12:00:00Z");
const min = (n: number) => new Date(T0 + n * 60_000);
const seguir = (lecturas: Lectura[], desde?: EstadoPagina) => lecturas.reduce<EstadoPagina | undefined>((e, l, i) => siguienteEstado(e, l, min(i)), desde)!;
const decir = (clave: string, d: { nombre: string; minutos: number; dias: number }) => `${clave} ${d.nombre} ${d.minutos} ${d.dias}`;

describe("estado de una página", () => {
  it("una falla suelta no es una caída; a la tercera sí, y cuenta desde la primera", () => {
    expect(seguir([BIEN, MAL]).estado).toBe("dudosa");
    expect(seguir([BIEN, MAL, MAL]).estado).toBe("dudosa");
    expect(seguir([BIEN, MAL, MAL, MAL])).toMatchObject({ estado: "caida", desde: min(1).toISOString(), codigo: 503 });
    expect(seguir([BIEN, MAL, BIEN])).toMatchObject({ estado: "bien", fallos: 0 });
    expect(seguir([BIEN, MAL, BIEN]).volvio).toBeUndefined();
  });

  it("al volver recuerda cuánto duró, y otra falla empieza una cuenta nueva", () => {
    const e = seguir([BIEN, MAL, MAL, MAL, BIEN]);
    expect(e.volvio).toEqual({ desde: min(1).toISOString(), hasta: min(4).toISOString() });
    expect(siguienteEstado(e, MAL, min(9)).desde).toBe(min(9).toISOString());
  });

  it("mira cada 5 minutos, y cada minuto si hay dudas", () => {
    expect(toca(null, T0)).toBe(true);
    const bien = seguir([BIEN]);
    expect([toca(bien, T0 + 60_000), toca(bien, T0 + 300_000)]).toEqual([false, true]);
    expect(toca(siguienteEstado(bien, MAL, min(0)), T0 + 60_000)).toBe(true);
    expect(toca(bien, T0 - 60_000)).toBe(true);
  });

  it("el porcentaje no redondea hacia arriba y los días viejos se olvidan", () => {
    const e = { ...seguir([BIEN]), dias: { "2026-12-26": [9999, 10_000] as [number, number], "2026-10-01": [0, 500] as [number, number] } };
    expect(porcentaje(siguienteEstado(e, BIEN, min(1)))).toBe(99.9);
  });

  it("avisa del certificado sólo cuando falta poco", () => {
    const con = (dias: number) => ({ ...seguir([BIEN]), certVence: new Date(T0 + dias * 86_400_000).toISOString() });
    expect([con(40), con(10), con(-2)].map((e) => certificadoPorVencer(e, T0))).toEqual([null, 10, 0]);
  });

  it("la campana dice la caída y la vuelta, una vez cada una", () => {
    const con = (estado: EstadoPagina, activa = true) => avisosDeVigia({ activa, paginas: [{ url: "https://a.com/", nombre: "Tienda", propia: true, estado }] }, T0 + 600_000, decir);
    const caida = seguir([BIEN, MAL, MAL, MAL]);
    expect(con(caida)).toMatchObject([{ tipo: "error", texto: "paginaCaida Tienda 0 0" }]);
    expect(con(siguienteEstado(caida, MAL, min(9)))[0]!.id).toBe(con(caida)[0]!.id);
    expect(con(siguienteEstado(caida, BIEN, min(5)))).toMatchObject([{ tipo: "ok", texto: "paginaVolvio Tienda 4 0" }]);
    expect(con(seguir([BIEN, MAL]))).toEqual([]);
    expect(con(caida, false)).toEqual([]);
  });

  it("vigila sitios, no perfiles ni textos sueltos", () => {
    expect(direccionVigilable("mitienda.com")).toBe("https://mitienda.com/");
    expect(direccionVigilable("https://a.com/es#precios")).toBe("https://a.com/es");
    for (const no of ["-", "", "hola@a.com", "https://wa.me/50688888888", "instagram.com/a", "localhost", "ftp://a.com", "https://u:p@a.com"]) expect(direccionVigilable(no), no).toBeNull();
  });
});

describe("vigía en disco", () => {
  const antes = process.env.GEEPER_DATA;
  let dir = "";
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vigia-"));
    process.env.GEEPER_DATA = dir;
  });
  afterEach(() => {
    if (antes === undefined) delete process.env.GEEPER_DATA; else process.env.GEEPER_DATA = antes;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("suma varias de una vez, las quita y rechaza lo que no es una página", () => {
    cambiarVigia({ accion: "sumar", texto: "a.com, https://b.com/salud\na.com" });
    expect(leerVigia().paginas.map((p) => [p.url, p.nombre])).toEqual([["https://a.com/", "a.com"], ["https://b.com/salud", "b.com"]]);
    expect(() => cambiarVigia({ accion: "sumar", texto: "c.com hola" })).toThrow("«hola»");
    cambiarVigia({ accion: "quitar", url: "https://a.com/" });
    expect(leerVigia().paginas).toHaveLength(1);
  });

  it("sin internet en esta PC no culpa a las páginas", async () => {
    cambiarVigia({ accion: "sumar", texto: "a.com" });
    expect(await revisarPaginas({ mirar: async () => MAL, internet: async () => false })).toEqual({ sinInternet: true, cambios: [] });
    expect(leerVigia().paginas[0]!.estado).toBeNull();
  });

  it("cuenta el cambio una vez y apagada no visita nada", async () => {
    cambiarVigia({ accion: "sumar", texto: "a.com" });
    let n = 0;
    const ronda = (l: Lectura) => revisarPaginas({ mirar: async () => l, internet: async () => true, ahora: () => min(5 * n++) });
    const cambios = [];
    for (const l of [MAL, MAL, MAL, MAL, BIEN]) cambios.push((await ronda(l)).cambios.map((c) => c.estado));
    expect(cambios).toEqual([[], [], ["caida"], [], ["bien"]]);
    cambiarVigia({ accion: "activar", activa: false });
    let visitas = 0;
    await revisarPaginas({ mirar: async () => { visitas++; return BIEN; }, ahora: () => min(500) });
    expect(visitas).toBe(0);
  });

  it("sigue redirecciones, entiende los códigos y no entra a direcciones locales", async () => {
    const servidor = http.createServer((q, r) => {
      if (q.url === "/salta") r.writeHead(302, { location: "/bien" });
      else if (q.url === "/bucle") r.writeHead(302, { location: "/bucle" });
      else r.statusCode = q.url === "/bien" ? 200 : q.url === "/entrar" ? 403 : 503;
      r.end("x");
    });
    await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
    const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    const libre = async () => {};
    try {
      expect(await visitar(`${base}/salta`, libre)).toMatchObject({ ok: true, codigo: 200 });
      expect(await visitar(`${base}/entrar`, libre)).toMatchObject({ ok: true, codigo: 403 });
      expect(await visitar(`${base}/roto`, libre)).toMatchObject({ ok: false, codigo: 503, motivo: "http" });
      expect(await visitar(`${base}/bucle`, libre)).toMatchObject({ ok: false });
      expect(await visitar(`${base}/bien`)).toMatchObject({ ok: false });
    } finally {
      servidor.close();
    }
  });
});
