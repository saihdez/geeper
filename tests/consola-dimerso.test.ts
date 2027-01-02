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
import { ACTOR_GEEPER, MAXIMO_BYTES_RESUMEN, RUTA_CAMPANAS, audienciaDeConsola, resumenCampanas } from "@/lib/consola-dimerso/campanas";
import { cargarConfigDeArchivos, configuracionConsola, enviarResumen, leerEstado, rutaEstado } from "@/servicios/consola-dimerso/enviar";
import { firmarPedido, nonceEnMemoria, verificarPedido } from "@/lib/consola-dimerso/firma";
import { vinculosDeProyectos } from "@/lib/consola-dimerso/producto";
import { PREFIJO_PLAN, armarResumen, gastoEnCentesimas, planDelCalendario, publicacionesDelCalendario, resumirCampana, type FilaCampana, type FilaPublicacion } from "@/lib/consola-dimerso/resumen";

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
  it.skipIf(!hay)("firma.ts y campanas.ts son iguales a los de la consola en su commit (salvo la cabecera)", () => {
    for (const [f, commit] of [["firma", "c60f111"], ["campanas", "567c3c6"]]) {
      const original = execFileSync("git", ["-C", consola, "show", `${commit}:packages/contrato/src/${f}.ts`], { encoding: "utf8" });
      const copia = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "consola-dimerso", `${f}.ts`), "utf8");
      expect(copia.split("\n").slice(4).join("\n")).toBe(original);
    }
  });
  const hayContenido = hay && (() => {
    try {
      execFileSync("git", ["-C", consola, "cat-file", "-e", "96b4166^{commit}"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!hayContenido)("contenido.ts es igual al de la consola en 96b4166 (salvo la cabecera y el import sin «.ts»)", () => {
    const original = execFileSync("git", ["-C", consola, "show", "96b4166:packages/contrato/src/contenido.ts"], { encoding: "utf8" });
    const copia = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "consola-dimerso", "contenido.ts"), "utf8");
    expect(copia.split("\n").slice(4).join("\n")).toBe(original.replace('from "./campanas.ts";', 'from "./campanas";'));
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
    expect(() => armarResumen([c], [], AHORA)).not.toThrow();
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
    const r = armarResumen([c, resumir(fila("otra", {}))], [], AHORA);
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
    const texto = JSON.stringify(armarResumen([resumir(fila("fuga", d))], [], AHORA));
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
    expect(resumenCampanas.safeParse(armarResumen([c], [], AHORA)).success).toBe(true);
  });
});

describe("publicaciones del calendario", () => {
  const DIA = 86_400_000;
  const hace = (dias: number) => new Date(AHORA.getTime() - dias * DIA);
  function pub(id: string, extra: Partial<FilaPublicacion> = {}): FilaPublicacion {
    return {
      id, proyectoId: "proy-suelto", titulo: `Video ${id}`, estado: "pendiente", programada: null, urlExterna: null, productoDimerso: null,
      creado: hace(1), actualizado: hace(1), cuenta: { red: "youtube", usuario: "@canal", alias: null }, ...extra,
    };
  }
  const conCampana = () => {
    const d = datosEjemplo();
    d.brief.productoDimerso = "farol";
    d.conceptos[0]!.proyectoId = "proy-campana";
    return vinculosDeProyectos([{ id: "camp1", datos: d, actualizado: hace(2) }]);
  };

  it("el producto sale de la publicación o, si no tiene, de la campaña del video", () => {
    const ps = publicacionesDelCalendario([
      pub("a", { proyectoId: "proy-campana" }),
      pub("b", { proyectoId: "proy-campana", productoDimerso: "delfin" }),
      pub("c"),
      pub("d", { productoDimerso: "No Es Un Id" }),
      pub("e", { productoDimerso: "mi-repo" }),
    ], conCampana(), AHORA);
    const por = Object.fromEntries(ps.map((p) => [p.id, p]));
    expect(por.a).toMatchObject({ producto: "farol", campana: "camp1" });
    expect(por.b).toMatchObject({ producto: "delfin", campana: "camp1" });
    expect(por.c).toMatchObject({ producto: null, campana: null });
    expect(por.d).toMatchObject({ producto: null });
    // Cualquier repo de la persona es un producto: su id viaja tal cual.
    expect(por.e).toMatchObject({ producto: "mi-repo" });
  });

  it("últimos 90 días y todas las futuras; fecha = publicada, programada o creada", () => {
    const ps = publicacionesDelCalendario([
      pub("vieja", { estado: "publicada", creado: hace(120), actualizado: hace(100) }),
      pub("reciente", { estado: "publicada", creado: hace(95), actualizado: hace(80) }),
      pub("futura", { programada: new Date(AHORA.getTime() + 400 * DIA), creado: hace(200), actualizado: hace(200) }),
      pub("programada-subida", { estado: "publicada", programada: new Date(AHORA.getTime() + 3 * DIA), actualizado: hace(1) }),
      pub("sin-hora", { creado: hace(91), actualizado: hace(91) }),
    ], new Map(), AHORA);
    expect(ps.map((p) => p.id).sort()).toEqual(["futura", "programada-subida", "reciente"]);
    const subida = ps.find((p) => p.id === "programada-subida")!;
    expect(subida.publicada).toBeNull(); // todavía no salió: el calendario usa la hora programada
    expect(ps.find((p) => p.id === "reciente")!.publicada).toBe(hace(80).toISOString());
  });

  it("sólo enlaces https; cuenta = alias o usuario; nada de tokens, id externo, descripción ni errores", () => {
    const filas = [
      pub("h", { urlExterna: "https://youtu.be/abc", cuenta: { red: "youtube", usuario: "@canal", alias: "Canal de Farol" } }),
      pub("i", { urlExterna: "http://inseguro.example/v", cuenta: { red: "tiktok", usuario: "@farol", alias: null } }),
      pub("j", { urlExterna: "javascript:alert(1)" }),
    ];
    // Lo que trae la fila de la base además de lo que el resumen lee: no tiene que salir nada de esto.
    const conDeMas = filas.map((f) => ({ ...f, descripcion: "DESCRIPCION-PRIVADA", idExterno: "EXTERNO-PRIVADO", error: "ERROR-PRIVADO", cuenta: { ...f.cuenta, externoId: "CANAL-PRIVADO", accessToken: "TOKEN-PRIVADO" } }));
    const ps = publicacionesDelCalendario(conDeMas, new Map(), AHORA);
    const por = Object.fromEntries(ps.map((p) => [p.id, p]));
    expect(por.h).toMatchObject({ url: "https://youtu.be/abc", cuenta: "Canal de Farol", red: "youtube" });
    expect(por.i).toMatchObject({ url: null, cuenta: "@farol", red: "tiktok" });
    expect(por.j!.url).toBeNull();
    const texto = JSON.stringify(armarResumen([], ps, AHORA));
    expect(texto).not.toContain("PRIVAD");
    expect(resumenCampanas.safeParse(JSON.parse(texto)).success).toBe(true);
  });

  it("descarta redes o estados que el contrato no conoce", () => {
    const ps = publicacionesDelCalendario([pub("x", { cuenta: { red: "linkedin", usuario: "u", alias: null } }), pub("y", { estado: "rara" })], new Map(), AHORA);
    expect(ps).toEqual([]);
  });

  it("si son muchas, quedan las más cercanas a hoy y el cuerpo cabe en el máximo", () => {
    const filas = Array.from({ length: 2600 }, (_, i) => pub(`p${i}`, { titulo: "t".repeat(150), programada: new Date(AHORA.getTime() + (i + 1) * 3_600_000), cuenta: { red: "instagram", usuario: "u".repeat(80), alias: null }, urlExterna: `https://example.com/${"v".repeat(470)}` }));
    const ps = publicacionesDelCalendario(filas, new Map(), AHORA);
    expect(ps).toHaveLength(2000);
    expect(ps[0]!.id).toBe("p0");
    expect(armarResumen([], ps, AHORA).publicaciones).toHaveLength(2000); // 2 MiB alcanzan para las 2000
    // Con 500 campañas grandes ya no caben todas: se dejan fuera las publicaciones más lejanas.
    const grande = resumir(fila("g", datosEjemplo()));
    const campanas = Array.from({ length: 500 }, (_, i) => ({ ...grande, id: `g${i}`, nombre: "n".repeat(120), marca: "m".repeat(120), siguientePaso: "s".repeat(200), prueba: { ...grande.prueba, veredicto: "v".repeat(300), metrica: "x".repeat(120) } }));
    const r = armarResumen(campanas, ps, AHORA);
    expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThanOrEqual(MAXIMO_BYTES_RESUMEN);
    expect(r.campanas).toHaveLength(500);
    expect(r.publicaciones.length).toBeLessThan(2000);
    expect(r.publicaciones.length).toBeGreaterThan(0);
    expect(r.publicaciones[0]!.id).toBe("p0"); // las que quedan son las más cercanas, en orden de fecha
    const fechas = r.publicaciones.map((p) => p.programada!);
    expect([...fechas].sort()).toEqual(fechas);
  });
});

describe("plan del calendario de cada campaña", () => {
  const conPlan = () => {
    const d = datosEjemplo();
    d.brief.productoDimerso = "booka";
    const c = d.conceptos[0]!;
    d.calendario = [
      { id: "e-futura", conceptoId: c.id, ubicacion: "tiktok-infeed", fecha: "2026-12-10", hora: "18:30", nota: "texto privado", hecho: false, aprobada: null, publicacionId: null, error: "" },
      { id: "e-hecha", conceptoId: c.id, ubicacion: "tiktok-infeed", fecha: "2026-12-11", hora: "12:00", nota: "", hecho: true, aprobada: null, publicacionId: null, error: "" },
      { id: "e-linkedin", conceptoId: c.id, ubicacion: "linkedin-video", fecha: "2026-12-12", hora: "12:00", nota: "", hecho: false, aprobada: null, publicacionId: null, error: "" },
      { id: "e-vieja", conceptoId: c.id, ubicacion: "youtube-shorts", fecha: "2026-08-01", hora: "12:00", nota: "", hecho: false, aprobada: null, publicacionId: null, error: "" },
      { id: "e-subida", conceptoId: c.id, ubicacion: "youtube-shorts", fecha: "2026-12-05", hora: "09:00", nota: "", hecho: false, aprobada: null, publicacionId: null, error: "" },
    ];
    return { d, nombre: c.nombre };
  };

  it("las fechas que faltan viajan como borrador, sin la nota, y las reales del mismo día las tapan", () => {
    const { d, nombre } = conPlan();
    const real = { id: "r1", producto: "booka", campana: "camp1", titulo: "x", red: "youtube", cuenta: "@c", estado: "pendiente", creada: AHORA.toISOString(),
      programada: new Date(2026, 11, 5, 15, 0).toISOString(), publicada: null, url: null, estadisticas: null } as const;
    const ps = planDelCalendario([fila("camp1", d)], [real], AHORA);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ producto: "booka", campana: "camp1", titulo: nombre, red: "tiktok", cuenta: "", estado: "borrador", publicada: null, url: null, estadisticas: null });
    expect(ps[0]!.id.startsWith(PREFIJO_PLAN)).toBe(true);
    expect(ps[0]!.programada).toBe(new Date(2026, 11, 10, 18, 30).toISOString());
    expect(JSON.stringify(ps)).not.toContain("texto privado");
    expect(() => armarResumen([], [real, ...ps], AHORA)).not.toThrow();
  });

  it("las campañas archivadas no mandan su plan y dos copias de la misma plantilla no chocan", () => {
    const { d } = conPlan();
    expect(planDelCalendario([fila("a", d, { estado: "archivada" })], [], AHORA)).toEqual([]);
    const dos = planDelCalendario([fila("a", d), fila("b", d)], [], AHORA);
    expect(new Set(dos.map((p) => p.id)).size).toBe(dos.length);
    expect(() => armarResumen([], dos, AHORA)).not.toThrow();
  });
});

describe("firma", () => {
  it("lo que firma Geeper lo verifica la consola", async () => {
    const cuerpo = JSON.stringify(armarResumen([], [], AHORA));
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

describe("configuración del worker", () => {
  it("de .env.local toma sólo las GEEPER_CONSOLA_* que no están ya en el entorno", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-env-"));
    fs.writeFileSync(path.join(dir, ".env.local"), "GEEPER_CONSOLA_URL=http://127.0.0.1:3400\nGEEPER_CONSOLA_LLAVE=k9\nGEEPER_DATA=/otro\nOTRA=1\n");
    const env: Record<string, string | undefined> = { GEEPER_CONSOLA_LLAVE: "k1" };
    expect(cargarConfigDeArchivos(dir, env)).toEqual(["GEEPER_CONSOLA_URL"]);
    expect(env).toEqual({ GEEPER_CONSOLA_LLAVE: "k1", GEEPER_CONSOLA_URL: "http://127.0.0.1:3400" });
    fs.rmSync(dir, { recursive: true, force: true });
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
  const resumen = () => armarResumen([resumir(fila("cm1", datosEjemplo()))], [], new Date());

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
