import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { datosEjemplo } from "@/lib/anuncios/ejemplo";
import { Afirmacion, DatosCampana } from "@/lib/anuncios/esquema";
import { construirPrompt } from "@/servicios/anuncios/ideas";
import { aplicarRespuesta, idDeHecho, importarFicha } from "@/lib/anuncios/producto-real";
import { mencionesNoHace, revisar } from "@/lib/anuncios/revision";
import { audienciaDeConsola } from "@/lib/consola-dimerso/campanas";
import { MAXIMO_BYTES_CAPTURA, MOTIVO_PREGUNTA, ficha as esquemaFicha, respuesta as esquemaRespuesta, type Ficha } from "@/lib/consola-dimerso/contenido";
import { bajarCaptura, leerFichaEnCache, pedirFicha, preguntar, rutaFicha } from "@/lib/consola-dimerso/contenido-cliente";
import { decodificarMotivo, nonceEnMemoria, verificarPedido } from "@/lib/consola-dimerso/firma";
import { promptGanchos } from "@/servicios/ganchos";
import { promptPublicacion } from "@/servicios/texto-publicacion";

const SECRETO = "c".repeat(40);
const AUDIENCIA = audienciaDeConsola("local");

function hecho(id: string, texto: string, extra: Record<string, unknown> = {}) {
  return { id, texto, tema: "funcion", fuente: { tipo: "pantalla", titulo: "Pantalla de cobros" }, verificadoEn: "2026-12-01T10:00:00Z", capturas: [], ...extra };
}

function fichaCruda(hechos = [hecho("cobro-qr", "Cobra con un código QR desde el teléfono"), hecho("reportes", "Muestra un reporte de ventas del día")]) {
  return {
    version: "1.0",
    producto: "farol",
    nombre: "Farol",
    resumen: "Farol es un sistema para cobrar y llevar las ventas de un negocio.",
    generadaEn: "2026-12-02T09:00:00Z",
    hechos,
    capturas: [{ id: "cobro", titulo: "Pantalla de cobro", descripcion: "La pantalla de cobro con dos métodos de pago", tipo: "image/png", ancho: 1080, alto: 1920, bytes: 2000, capturadaEn: "2026-12-01T10:00:00Z", datosDeDemo: true }],
    noHace: ["No emite facturas electrónicas"],
  };
}

const ficha = (h?: ReturnType<typeof hecho>[]): Ficha => esquemaFicha.parse(fichaCruda(h));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

function campana(): DatosCampana {
  const d = datosEjemplo();
  d.brief.productoDimerso = "farol";
  return DatosCampana.parse(d);
}

describe("cliente de content/v1", () => {
  type Respuesta = { status: number; cuerpo?: string | Buffer; tipo?: string; largo?: number };
  let servidor: http.Server;
  let url = "";
  const respuestas = new Map<string, Respuesta>();
  const recibidos: { metodo: string; ruta: string; firmaOk: boolean; motivo: string | null; idempotencia: string | null; cuerpo: string }[] = [];
  const nonces = nonceEnMemoria();
  let datos: string;
  const datosAntes = process.env.GEEPER_DATA;

  beforeAll(async () => {
    datos = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-contenido-"));
    process.env.GEEPER_DATA = datos;
    servidor = http.createServer((req, res) => {
      const trozos: Buffer[] = [];
      req.on("data", (t: Buffer) => trozos.push(t));
      req.on("end", async () => {
        const cuerpo = Buffer.concat(trozos);
        const u = new URL(req.url ?? "/", "http://x");
        const cabecera = (n: string) => { const x = req.headers[n.toLowerCase()]; return Array.isArray(x) ? x[0] : x; };
        const v = await verificarPedido({ metodo: req.method ?? "", ruta: u.pathname, query: u.search, cuerpo, cabecera, audiencia: AUDIENCIA, secretos: [{ id: "k1", valor: SECRETO }], reclamarNonce: nonces });
        const motivo = cabecera("x-console-reason");
        recibidos.push({ metodo: req.method ?? "", ruta: u.pathname, firmaOk: v.ok, motivo: motivo ? (decodificarMotivo(motivo)?.codigo ?? null) : null, idempotencia: cabecera("idempotency-key") ?? null, cuerpo: cuerpo.toString("utf8") });
        const r = respuestas.get(`${req.method} ${u.pathname}`) ?? { status: 404, cuerpo: JSON.stringify({ error: { code: "not_found" } }) };
        const cab: Record<string, string> = { "content-type": r.tipo ?? "application/json" };
        if (r.largo !== undefined) cab["content-length"] = String(r.largo);
        res.writeHead(r.status, cab);
        res.end(r.largo !== undefined ? undefined : r.cuerpo);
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
    respuestas.clear();
    fs.rmSync(path.join(datos, "productos"), { recursive: true, force: true });
  });

  const env = () => ({ GEEPER_CONSOLA_URL: url, GEEPER_CONSOLA_AUDIENCIA: AUDIENCIA, GEEPER_CONSOLA_SECRETO: SECRETO });
  const FICHA = "GET /api/content/v1/farol/facts";
  const CAPTURA = "GET /api/content/v1/farol/screenshots/cobro";
  const PREGUNTA = "POST /api/content/v1/farol/questions";

  it("pide la ficha firmada, la valida y la guarda en caché", async () => {
    respuestas.set(FICHA, { status: 200, cuerpo: JSON.stringify(fichaCruda()) });
    const r = await pedirFicha("farol", { env: env() });
    expect(r.ok).toBe(true);
    expect(recibidos).toEqual([expect.objectContaining({ metodo: "GET", ruta: "/api/content/v1/farol/facts", firmaOk: true, motivo: null })]);
    expect((await leerFichaEnCache("farol"))?.hechos).toHaveLength(2);
    expect(fs.readdirSync(path.dirname(rutaFicha("farol")))).toEqual(["ficha.json"]); // sin temporales
  });

  it("una ficha con otra forma no se usa ni pisa la caché", async () => {
    respuestas.set(FICHA, { status: 200, cuerpo: JSON.stringify(fichaCruda()) });
    await pedirFicha("farol", { env: env() });
    const mala = { ...fichaCruda(), capturas: [{ ...fichaCruda().capturas[0], datosDeDemo: false }] };
    respuestas.set(FICHA, { status: 200, cuerpo: JSON.stringify(mala) });
    const r = await pedirFicha("farol", { env: env() });
    expect(r).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
    expect((await leerFichaEnCache("farol"))?.capturas[0]?.datosDeDemo).toBe(true);
    respuestas.set(FICHA, { status: 200, cuerpo: JSON.stringify({ ...fichaCruda(), producto: "booka" }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
    respuestas.set(FICHA, { status: 200, cuerpo: "esto no es json" });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
  });

  it("explica en palabras simples si el producto no comparte contenido o la clave no coincide", async () => {
    respuestas.set(FICHA, { status: 404, cuerpo: JSON.stringify({ error: { code: "not_supported" } }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, mensaje: "Farol todavía no comparte su contenido con Geeper." });
    respuestas.set(FICHA, { status: 401, cuerpo: JSON.stringify({ error: { code: "invalid_signature" } }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, codigo: "sin_permiso" });
    respuestas.set(FICHA, { status: 503, cuerpo: JSON.stringify({ error: { code: "not_configured" } }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, mensaje: "La consola todavía no está conectada con Farol." });
    respuestas.set(FICHA, { status: 502, cuerpo: JSON.stringify({ error: { code: "upstream_error" } }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, mensaje: "Farol no respondió bien; prueba más tarde." });
    respuestas.set(FICHA, { status: 504, cuerpo: JSON.stringify({ error: { code: "upstream_timeout" } }) });
    expect(await pedirFicha("farol", { env: env() })).toMatchObject({ ok: false, mensaje: "Farol no respondió bien; prueba más tarde." });
  });

  it("sin configuración no pide nada", async () => {
    expect(await pedirFicha("farol", { env: { GEEPER_CONSOLA_URL: url } })).toMatchObject({ ok: false, codigo: "sin_configurar" });
    expect(recibidos).toHaveLength(0);
  });

  it("un producto o una captura con nombre raro no llega a la red ni al disco", async () => {
    expect(await pedirFicha("../farol", { env: env() })).toMatchObject({ ok: false, codigo: "invalido" });
    expect(await bajarCaptura("farol", "../../geeper", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "invalido" });
    expect(recibidos).toHaveLength(0);
  });

  it("baja una captura válida y la guarda", async () => {
    respuestas.set(CAPTURA, { status: 200, cuerpo: PNG, tipo: "image/png" });
    const r = await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() });
    expect(r).toMatchObject({ ok: true, valor: { ruta: path.join("productos", "farol", "capturas", "cobro.png") } });
    expect(fs.readFileSync(path.join(datos, "productos", "farol", "capturas", "cobro.png"))).toEqual(PNG);
    expect(recibidos[0]).toMatchObject({ firmaOk: true });
    // Ya guardada: no se vuelve a pedir.
    await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() });
    expect(recibidos).toHaveLength(1);
  });

  it("rechaza una captura demasiado grande", async () => {
    respuestas.set(CAPTURA, { status: 200, tipo: "image/png", largo: MAXIMO_BYTES_CAPTURA + 1 });
    expect(await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "demasiado_grande" });
    respuestas.set(CAPTURA, { status: 200, tipo: "image/png", cuerpo: Buffer.concat([PNG, Buffer.alloc(MAXIMO_BYTES_CAPTURA)]) });
    expect(await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "demasiado_grande" });
    expect(fs.existsSync(path.join(datos, "productos", "farol", "capturas"))).toBe(false);
  });

  it("rechaza una captura de un tipo raro o que no es la imagen que dice", async () => {
    respuestas.set(CAPTURA, { status: 200, tipo: "text/html", cuerpo: "<script>alert(1)</script>" });
    expect(await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
    respuestas.set(CAPTURA, { status: 200, tipo: "image/png", cuerpo: Buffer.from("<svg></svg>") });
    expect(await bajarCaptura("farol", "cobro", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
  });

  it("una captura que no está en la ficha no se pide", async () => {
    expect(await bajarCaptura("farol", "otra", { env: env(), fichaActual: ficha() })).toMatchObject({ ok: false, codigo: "no_existe" });
    expect(recibidos).toHaveLength(0);
  });

  it("pregunta con motivo e Idempotency-Key y valida la respuesta", async () => {
    respuestas.set(PREGUNTA, { status: 200, cuerpo: JSON.stringify({ estado: "no_se", respondidaEn: "2026-12-03T10:00:00Z" }) });
    const r = await preguntar("farol", { pregunta: "¿Cobra con QR?" }, { env: env() });
    expect(r).toMatchObject({ ok: true, valor: { estado: "no_se" } });
    expect(recibidos[0]).toMatchObject({ metodo: "POST", firmaOk: true, motivo: MOTIVO_PREGUNTA.codigo });
    expect(recibidos[0]!.idempotencia).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(JSON.parse(recibidos[0]!.cuerpo)).toEqual({ pregunta: "¿Cobra con QR?" });
    // «respondida» sin citar hechos no cumple el contrato.
    respuestas.set(PREGUNTA, { status: 200, cuerpo: JSON.stringify({ estado: "respondida", respuesta: "Sí", respondidaEn: "2026-12-03T10:00:00Z" }) });
    expect(await preguntar("farol", { pregunta: "¿Cobra con QR?" }, { env: env() })).toMatchObject({ ok: false, codigo: "respuesta_invalida" });
  });
});

describe("traer lo real a la campaña", () => {
  it("importa los hechos como datos aprobados con su prueba, y repetirlo no duplica", () => {
    const f = ficha();
    const a = importarFicha(campana(), f, "farol", "Farol");
    const p = a.datos.brief.afirmaciones.filter((x) => x.id.startsWith("p-"));
    expect(p).toEqual([
      expect.objectContaining({ id: "p-cobro-qr", texto: "Cobra con un código QR desde el teléfono", aprobada: true, prueba: "Farol · Pantalla de cobros · verificado 1 dic 2026" }),
      expect.objectContaining({ id: "p-reportes", aprobada: true }),
    ]);
    expect(a).toMatchObject({ nuevas: 2, actualizadas: 0, retiradas: 0 });
    expect(a.datos.productoReal).toMatchObject({ producto: "farol", hechos: 2, noHace: ["No emite facturas electrónicas"] });
    const b = importarFicha(a.datos, f, "farol", "Farol");
    expect(b).toMatchObject({ nuevas: 0, actualizadas: 0, retiradas: 0 });
    expect(b.datos.brief.afirmaciones).toHaveLength(a.datos.brief.afirmaciones.length);
    expect(() => DatosCampana.parse(b.datos)).not.toThrow();
  });

  it("lo que desaparece de la ficha queda sin aprobar; lo que cambia se actualiza", () => {
    const a = importarFicha(campana(), ficha(), "farol", "Farol");
    const b = importarFicha(a.datos, ficha([hecho("cobro-qr", "Cobra con código QR o con tarjeta")]), "farol", "Farol");
    expect(b).toMatchObject({ nuevas: 0, actualizadas: 1, retiradas: 1 });
    expect(b.datos.brief.afirmaciones.find((x) => x.id === "p-reportes")).toMatchObject({ aprobada: false });
    expect(b.datos.brief.afirmaciones.find((x) => x.id === "p-cobro-qr")).toMatchObject({ aprobada: true, texto: "Cobra con código QR o con tarjeta" });
    // Las de la persona no se tocan.
    expect(b.datos.brief.afirmaciones.find((x) => x.id === "af-envio")).toMatchObject({ aprobada: true });
  });

  it("un id de hecho largo da un id de afirmación válido y estable", () => {
    const largo = `h-${"x".repeat(60)}`;
    expect(idDeHecho(largo)).toBe(idDeHecho(largo));
    expect(Afirmacion.shape.id.safeParse(idDeHecho(largo)).success).toBe(true);
    expect(idDeHecho(largo)).not.toBe(idDeHecho(`${largo.slice(0, -1)}y`));
  });

  it("una campaña guardada antes de esto sigue cargando", () => {
    const vieja = datosEjemplo() as unknown as Record<string, unknown>;
    delete vieja.productoReal;
    const d = DatosCampana.parse(vieja);
    expect(d.productoReal).toBeNull();
    expect(d.brief.afirmaciones[0]!.consulta).toBeUndefined();
  });
});

describe("preguntarle al producto", () => {
  const respuesta = (r: Record<string, unknown>) => esquemaRespuesta.parse({ respondidaEn: "2026-12-03T10:00:00Z", ...r });
  const conDato = () => {
    const d = campana();
    d.brief.afirmaciones.push({ id: "af-qr", texto: "Cobra con QR", prueba: "", aprobada: false });
    return d;
  };

  it("respondida con hechos de la ficha: queda aprobada citándolos", () => {
    const r = aplicarRespuesta(conDato(), "af-qr", respuesta({ estado: "respondida", respuesta: "Sí, con QR desde el teléfono.", hechos: ["cobro-qr"] }), ficha(), "Farol");
    expect(r.aprobada).toBe(true);
    const a = r.datos.brief.afirmaciones.find((x) => x.id === "af-qr")!;
    expect(a).toMatchObject({ aprobada: true, texto: "Cobra con QR", consulta: { estado: "respondida", hechos: ["cobro-qr"] } });
    expect(a.prueba).toContain("«Cobra con un código QR desde el teléfono» (Pantalla de cobros)");
    // Si el hecho citado desaparece de la ficha, deja de estar aprobada.
    const b = importarFicha(r.datos, ficha([hecho("reportes", "Muestra un reporte de ventas del día")]), "farol", "Farol");
    expect(b.datos.brief.afirmaciones.find((x) => x.id === "af-qr")).toMatchObject({ aprobada: false });
  });

  it.each([
    ["no_se", { estado: "no_se" }, "Farol no lo sabe: no se usa."],
    ["no_existe", { estado: "no_existe" }, "Farol no tiene eso: no se usa."],
    ["respondida citando un hecho que no está", { estado: "respondida", respuesta: "Sí.", hechos: ["cobro-qr", "inventado"] }, "Farol respondió sin citar hechos de su ficha: no se usa."],
    ["estado desconocido", { estado: "quizas" }, "Farol dio una respuesta que Geeper no entiende: no se usa."],
  ])("%s: queda sin aprobar", (_n, r, aviso) => {
    const res = aplicarRespuesta(conDato(), "af-qr", respuesta(r), ficha(), "Farol");
    expect(res).toMatchObject({ aprobada: false, aviso });
    expect(res.datos.brief.afirmaciones.find((x) => x.id === "af-qr")).toMatchObject({ aprobada: false, texto: "Cobra con QR" });
  });
});

describe("reglas del modelo con lo real del producto", () => {
  it("las ideas llevan los hechos, lo que no hace y la regla", () => {
    const { sistema, usuario } = construirPrompt(campana(), [], null, ficha());
    expect(usuario).toContain("hechos_del_producto");
    expect(usuario).toContain("Cobra con un código QR desde el teléfono");
    expect(usuario).toContain("el_producto_no_hace");
    expect(usuario).toContain("No emite facturas electrónicas");
    expect(sistema).toContain("Nunca digas ni des a entender nada de «el_producto_no_hace»");
    expect(sistema).toContain("Ninguna cifra, precio, plan, función, integración ni resultado que no esté ahí");
    expect(sistema).toContain("afirmaciones_nuevas");
  });

  it("sin ficha, o con la de otro producto, no se agrega nada", () => {
    expect(construirPrompt(campana()).usuario).not.toContain("hechos_del_producto");
    const otra = campana();
    otra.brief.productoDimerso = "booka";
    const p = construirPrompt(otra, [], null, ficha());
    expect(p.usuario).not.toContain("hechos_del_producto");
    expect(p.sistema).not.toContain("el_producto_no_hace");
  });

  it("«Sugiéreme 3» y el texto de la publicación también", () => {
    const g = promptGanchos({ texto: "Hola", canal: null, idioma: "es", react: false, ficha: ficha() });
    expect(g).toContain("hechos_del_producto");
    expect(g).toContain("el_producto_no_hace");
    expect(g).toContain("Si necesitas otro hecho, no lo uses.");
    expect(promptGanchos({ texto: "Hola", canal: null, idioma: "es", react: false })).not.toContain("hechos_del_producto");
    const t = promptPublicacion({ red: "tiktok", guion: "Hola", nombre: "Video", duracion: 30, ficha: ficha() });
    expect(t).toContain("el_producto_no_hace");
  });
});

describe("revisión: lo que el producto no hace", () => {
  it("menciona literal → falla; negado → no", () => {
    expect(mencionesNoHace("Y además emite facturas electrónicas al instante.", ["No emite facturas electrónicas"])).toEqual(["No emite facturas electrónicas"]);
    expect(mencionesNoHace("Ojo: no emite facturas electrónicas.", ["No emite facturas electrónicas"])).toEqual([]);
    expect(mencionesNoHace("Cobra con QR.", ["No emite facturas electrónicas", "No app"])).toEqual([]);
  });

  it("el chequeo aparece en la revisión de la idea", () => {
    const d = importarFicha(campana(), ficha(), "farol", "Farol").datos;
    d.conceptos[0]!.guion = `${d.conceptos[0]!.guion} Y emite facturas electrónicas.`;
    const ch = revisar(d, {}).conceptos[0]!.copy.find((c) => c.id === "no-hace");
    expect(ch).toMatchObject({ estado: "fail" });
    const ok = revisar(importarFicha(campana(), ficha(), "farol", "Farol").datos, {}).conceptos[0]!.copy.find((c) => c.id === "no-hace");
    expect(ok).toMatchObject({ estado: "pass" });
    expect(revisar(campana(), {}).conceptos[0]!.copy.find((c) => c.id === "no-hace")).toBeUndefined();
  });
});
