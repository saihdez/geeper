import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { datosEjemplo } from "@/lib/anuncios/ejemplo";
import { DatosCampana } from "@/lib/anuncios/esquema";
import { revisar } from "@/lib/anuncios/revision";
import { ACTOR_GEEPER, RUTA_CAMPANAS, audienciaDeConsola, resumenCampanas } from "@/lib/consola-dimerso/campanas";
import { configuracionConsola, enviarResumen, leerEstado, rutaEstado } from "@/lib/consola-dimerso/enviar";
import { firmarPedido, nonceEnMemoria, verificarPedido } from "@/lib/consola-dimerso/firma";
import { armarResumen, gastoEnCentesimas, resumirCampana, type FilaCampana } from "@/lib/consola-dimerso/resumen";

const SECRETO = "s".repeat(40);
const AUDIENCIA = audienciaDeConsola("local");
const AHORA = new Date("2026-12-03T15:00:00.000Z");

function fila(id: string, datos: unknown, extra: Partial<FilaCampana> = {}): FilaCampana {
  return { id, nombre: `Campaña ${id}`, estado: "borrador", datos, actualizado: new Date("2026-12-01T10:00:00.000Z"), ...extra };
}

function resumir(f: FilaCampana) {
  const d = DatosCampana.safeParse(f.datos);
  return resumirCampana(f, revisar(d.success ? d.data : DatosCampana.parse({}), {}));
}

describe("copia del contrato", () => {
  const consola = path.join(os.homedir(), "dev", "dimerso", "platform", "consola");
  const hay = fs.existsSync(path.join(consola, ".git"));
  it.skipIf(!hay)("firma.ts y campanas.ts son iguales a los de la consola en d07a42f (salvo la cabecera)", () => {
    for (const f of ["firma", "campanas"]) {
      const original = execFileSync("git", ["-C", consola, "show", `d07a42f:packages/contrato/src/${f}.ts`], { encoding: "utf8" });
      const copia = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "consola-dimerso", `${f}.ts`), "utf8");
      expect(copia.split("\n").slice(4).join("\n")).toBe(original);
    }
  });
});

describe("resumen de campañas", () => {
  it("una campaña guardada antes de los campos nuevos sigue cargando, sin producto ni gasto", () => {
    const vieja = datosEjemplo() as unknown as { brief: Record<string, unknown>; prueba: Record<string, unknown> };
    delete vieja.brief.productoDimerso;
    delete vieja.prueba.gasto;
    delete vieja.prueba.moneda;
    const d = DatosCampana.parse(vieja);
    expect(d.brief.productoDimerso).toBeNull();
    expect(d.prueba.gasto).toBeNull();
    expect(d.prueba.moneda).toBe("USD");
    const c = resumir(fila("vieja1", vieja));
    expect(c.producto).toBeNull();
    expect(c.gasto).toBeNull();
    expect(() => armarResumen([c], AHORA)).not.toThrow();
  });

  it("arma el resumen con lo que el contrato pide y lo valida", () => {
    const d = datosEjemplo();
    d.brief.productoDimerso = "booka";
    const c = resumir(fila("cmabc123", d, { estado: "activa" }));
    expect(c).toMatchObject({
      id: "cmabc123",
      estado: "activa",
      producto: "booka",
      marca: "Café Aurora (marca ficticia)",
      objetivo: "Ventas",
      ubicaciones: ["Instagram Reels", "TikTok In-Feed", "YouTube Shorts"],
      ideas: 2,
      videos: 0,
      gasto: { monto: 18000, moneda: "USD" },
      actualizado: "2026-12-01T10:00:00.000Z",
    });
    expect(c.etapa).toBe(3); // sin videos todavía
    expect(c.siguientePaso).toContain("Haz el video");
    expect(c.revision.fallan).toBeGreaterThan(0);
    expect(c.prueba.metrica).toBe("Clics en «Comprar»");
    expect(c.prueba.variantes).toEqual([
      { nombre: "Tres minutos tuyos", control: true, unidades: 24000, conversiones: 288 },
      { nombre: "¿Sabe a nada?", control: false, unidades: 24000, conversiones: 372 },
    ]);
    const r = armarResumen([c, resumir(fila("otra", {}))], AHORA);
    expect(r.version).toBe(1);
    expect(r.origen).toBe("geeper");
    expect(r.generado).toBe(AHORA.toISOString());
    expect(resumenCampanas.safeParse(r).success).toBe(true);
  });

  it("no deja salir nada del brief ni de los guiones", () => {
    const d = datosEjemplo();
    const SECRETOS = {
      producto: "PRODUCTO-PRIVADO-1",
      audiencia: "AUDIENCIA-PRIVADA-2",
      oferta: "OFERTA-PRIVADA-3",
      notas: "NOTAS-PRIVADAS-4",
      destino: "https://privado-5.example.com",
    };
    Object.assign(d.brief, SECRETOS);
    d.brief.afirmaciones[0]!.texto = "AFIRMACION-PRIVADA-6";
    d.brief.afirmaciones[0]!.prueba = "PRUEBA-PRIVADA-7";
    d.conceptos[0]!.guion = "GUION-PRIVADO-8 ".repeat(3);
    d.conceptos[0]!.insight = "INSIGHT-PRIVADO-9";
    d.conceptos[0]!.gancho = "GANCHO-PRIVADO-10";
    d.prueba.hipotesis = "HIPOTESIS-PRIVADA-11";
    d.prueba.guardarrailes = "GUARDARRAIL-PRIVADO-12";
    d.prueba.decision = "DECISION-PRIVADA-13";
    const texto = JSON.stringify(armarResumen([resumir(fila("fuga", d))], AHORA));
    for (const marca of ["PRIVAD", "privado-5"]) expect(texto).not.toContain(marca);
    expect(texto).not.toContain("af-tueste");
  });

  it("el gasto viaja en centésimas, redondeado", () => {
    expect(gastoEnCentesimas(12.345, "USD")).toEqual({ monto: 1235, moneda: "USD" });
    expect(gastoEnCentesimas(0.1 + 0.2, "EUR")).toEqual({ monto: 30, moneda: "EUR" });
    expect(gastoEnCentesimas(1500, "JPY")).toEqual({ monto: 150000, moneda: "JPY" });
    expect(gastoEnCentesimas(25000.5, "CRC")).toEqual({ monto: 2500050, moneda: "CRC" });
    expect(gastoEnCentesimas(0, "CLP")).toEqual({ monto: 0, moneda: "CLP" });
    expect(gastoEnCentesimas(null, "USD")).toBeNull();
    expect(gastoEnCentesimas(10_000_000, "USD")!.monto).toBe(1_000_000_000);
  });

  it("el estado de la prueba: sin prueba, sin datos, corriendo y terminada", () => {
    const base = datosEjemplo();
    const variar = (f: (d: DatosCampana) => void) => {
      const d = structuredClone(base);
      f(d);
      return resumir(fila("p", d)).prueba;
    };
    expect(variar((d) => { d.prueba.control = null; })).toMatchObject({ estado: "sin-prueba", veredicto: "" });
    expect(variar((d) => { d.prueba.resultados = {}; })).toMatchObject({ estado: "sin-datos", veredicto: "" });
    const corriendo = variar((d) => { d.prueba.resultados = { "c-ritual": { unidades: 1000, conversiones: 12 }, "c-frio": { unidades: 1000, conversiones: 15 } }; });
    expect(corriendo.estado).toBe("corriendo");
    expect(corriendo.veredicto).toContain("Déjala seguir");
    const falta = variar((d) => { d.prueba.resultados = { "c-ritual": { unidades: 30000, conversiones: 360 } }; });
    expect(falta.estado).toBe("corriendo");
    const terminada = variar((d) => { d.prueba.resultados = { "c-ritual": { unidades: 60000, conversiones: 720 }, "c-frio": { unidades: 60000, conversiones: 960 } }; });
    expect(terminada.estado).toBe("terminada");
    expect(terminada.veredicto).toContain("Ganó «¿Sabe a nada?»");
  });

  it("recorta lo que el contrato no admite en vez de fallar", () => {
    const d = DatosCampana.parse({});
    const largo = "x".repeat(80);
    d.conceptos = Array.from({ length: 12 }, (_, i) => ({ ...datosEjemplo().conceptos[0]!, id: `c-${i}`, nombre: `${largo}`.slice(0, 80 - String(i).length) + i }));
    d.prueba.control = "c-0";
    d.prueba.tratamientos = d.conceptos.slice(1).map((c) => c.id);
    d.prueba.resultados = { "c-0": { unidades: 5_000_000_000, conversiones: 1 } };
    const c = resumir(fila("muchas", d, { nombre: "y".repeat(120), estado: "inventado" }));
    expect(c.estado).toBe("borrador");
    expect(c.prueba.variantes).toHaveLength(10);
    expect(c.prueba.variantes[0]!.unidades).toBe(1_000_000_000);
    expect(resumenCampanas.safeParse(armarResumen([c], AHORA)).success).toBe(true);
  });
});

describe("firma", () => {
  it("lo que firma Geeper lo verifica la consola", async () => {
    const cuerpo = JSON.stringify(armarResumen([], AHORA));
    const cabeceras = firmarPedido({
      metodo: "PUT", audiencia: AUDIENCIA, ruta: RUTA_CAMPANAS, cuerpo, actor: ACTOR_GEEPER,
      motivo: { codigo: "sincronizacion", texto: "Resumen de campañas de Geeper" }, idempotencia: "a".repeat(24),
      secreto: { id: "k1", valor: SECRETO }, ahora: AHORA,
    });
    const v = await verificarPedido({
      metodo: "PUT", ruta: RUTA_CAMPANAS, cuerpo, cabecera: (n) => cabeceras[n.toLowerCase()], audiencia: AUDIENCIA,
      secretos: [{ id: "k1", valor: SECRETO }], reclamarNonce: nonceEnMemoria(), ahora: AHORA,
    });
    expect(v).toMatchObject({ ok: true, pedido: { actor: ACTOR_GEEPER } });
    const otro = await verificarPedido({
      metodo: "PUT", ruta: RUTA_CAMPANAS, cuerpo: `${cuerpo} `, cabecera: (n) => cabeceras[n.toLowerCase()], audiencia: AUDIENCIA,
      secretos: [{ id: "k1", valor: SECRETO }], reclamarNonce: nonceEnMemoria(), ahora: AHORA,
    });
    expect(otro).toMatchObject({ ok: false, codigo: "invalid_signature" });
  });
});

describe("configuración", () => {
  const env = { GEEPER_CONSOLA_URL: "http://127.0.0.1:3400", GEEPER_CONSOLA_AUDIENCIA: AUDIENCIA, GEEPER_CONSOLA_SECRETO: SECRETO };
  it("con las variables completas queda configurada (llave k1 por defecto)", () => {
    const c = configuracionConsola(env)!;
    expect(c.url.href).toBe(`http://127.0.0.1:3400${RUTA_CAMPANAS}`);
    expect(c.secreto.id).toBe("k1");
    expect(configuracionConsola({ ...env, GEEPER_CONSOLA_URL: "https://consola.example.com/base/", GEEPER_CONSOLA_LLAVE: "k2" })!.url.pathname).toBe(`/base${RUTA_CAMPANAS}`);
  });
  it.each([
    ["sin URL", { GEEPER_CONSOLA_URL: undefined }],
    ["sin audiencia", { GEEPER_CONSOLA_AUDIENCIA: undefined }],
    ["sin secreto", { GEEPER_CONSOLA_SECRETO: undefined }],
    ["secreto corto", { GEEPER_CONSOLA_SECRETO: "corto" }],
    ["URL que no es http", { GEEPER_CONSOLA_URL: "file:///etc/passwd" }],
    ["URL con usuario", { GEEPER_CONSOLA_URL: "http://yo:clave@127.0.0.1:3400" }],
    ["audiencia rara", { GEEPER_CONSOLA_AUDIENCIA: "Consola" }],
  ])("%s: no configurada", (_n, cambio) => {
    expect(configuracionConsola({ ...env, ...cambio })).toBeNull();
  });
});

describe("envío", () => {
  type Respuesta = { status: number; cuerpo?: string } | "colgar" | { redirigir: string };
  let servidor: http.Server;
  let url = "";
  let responder: Respuesta = { status: 204 };
  const recibidos: { ok: boolean; codigo?: string; cuerpoValido: boolean }[] = [];
  const nonces = nonceEnMemoria();
  let datos: string;
  const datosAntes = process.env.GEEPER_DATA;

  beforeAll(async () => {
    datos = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-consola-"));
    process.env.GEEPER_DATA = datos;
    servidor = http.createServer((req, res) => {
      const trozos: Buffer[] = [];
      req.on("data", (t: Buffer) => trozos.push(t));
      req.on("end", async () => {
        const cuerpo = Buffer.concat(trozos);
        const u = new URL(req.url ?? "/", "http://x");
        const v = await verificarPedido({
          metodo: req.method ?? "", ruta: u.pathname, query: u.search, cuerpo,
          cabecera: (n) => { const x = req.headers[n.toLowerCase()]; return Array.isArray(x) ? x[0] : x; },
          audiencia: AUDIENCIA, secretos: [{ id: "k1", valor: SECRETO }], reclamarNonce: nonces,
        });
        let cuerpoValido = false;
        try {
          cuerpoValido = resumenCampanas.safeParse(JSON.parse(cuerpo.toString("utf8"))).success;
        } catch { /* queda en false */ }
        recibidos.push({ ok: v.ok, codigo: v.ok ? undefined : v.codigo, cuerpoValido });
        const r = responder;
        if (r === "colgar") return; // nunca responde
        if ("redirigir" in r) {
          res.writeHead(307, { location: r.redirigir }).end();
          return;
        }
        res.writeHead(r.status, r.cuerpo ? { "content-type": "application/json" } : {}).end(r.cuerpo);
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    servidor.closeAllConnections();
    await new Promise((ok) => servidor.close(ok));
    if (datosAntes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = datosAntes;
    fs.rmSync(datos, { recursive: true, force: true });
  });

  beforeEach(() => {
    recibidos.length = 0;
    fs.rmSync(rutaEstado(), { force: true });
  });

  const env = () => ({ GEEPER_CONSOLA_URL: url, GEEPER_CONSOLA_AUDIENCIA: AUDIENCIA, GEEPER_CONSOLA_SECRETO: SECRETO });
  const resumen = () => armarResumen([resumir(fila("cm1", datosEjemplo()))], new Date());

  it("204: la consola verifica la firma y el cuerpo, y queda «enviado»", async () => {
    responder = { status: 204 };
    const e = await enviarResumen(resumen(), { env: env() });
    expect(e).toMatchObject({ ok: true, mensaje: "" });
    expect(recibidos).toEqual([{ ok: true, codigo: undefined, cuerpoValido: true }]);
    expect(await leerEstado()).toEqual(e);
  });

  it("409 version_conflict no es un error", async () => {
    responder = { status: 409, cuerpo: JSON.stringify({ error: { code: "version_conflict" } }) };
    const e = await enviarResumen(resumen(), { env: env() });
    expect(e?.ok).toBe(true);
    expect(e?.mensaje).toContain("más nuevo");
  });

  it("401: queda el error en palabras simples", async () => {
    responder = { status: 401, cuerpo: JSON.stringify({ error: { code: "invalid_signature" } }) };
    const e = await enviarResumen(resumen(), { env: env() });
    expect(e).toMatchObject({ ok: false, mensaje: "La consola no reconoció a Geeper: revisen la clave compartida." });
    expect((await leerEstado())?.ok).toBe(false);
  });

  it("si no responde, corta a tiempo", async () => {
    responder = "colgar";
    const t0 = Date.now();
    const e = await enviarResumen(resumen(), { env: env(), tiempoLimiteMs: 300 });
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(e).toMatchObject({ ok: false, mensaje: "La consola no respondió a tiempo." });
  });

  it("no sigue redirecciones", async () => {
    responder = { redirigir: `${url}/otro` };
    const e = await enviarResumen(resumen(), { env: env() });
    expect(e?.ok).toBe(false);
    expect(recibidos).toHaveLength(1);
  });

  it("sin configuración no hace nada", async () => {
    responder = { status: 204 };
    const e = await enviarResumen(resumen(), { env: { GEEPER_CONSOLA_URL: url } });
    expect(e).toBeNull();
    expect(recibidos).toHaveLength(0);
    expect(fs.existsSync(rutaEstado())).toBe(false);
    expect(await leerEstado()).toBeNull();
  });
});
