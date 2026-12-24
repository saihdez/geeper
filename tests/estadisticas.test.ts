/**
 * Cifras de los videos: mezcla red/manual, la misma cuenta de rendimiento que la consola, el bloque
 * para las ideas nuevas, el resumen y el refresco programado (sin red real, sin GPU, sin cola).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CifrasRed, Red } from "@/servicios/redes/tipos";

// Antes de cualquier import: ningún módulo debe ver la base ni las carpetas reales.
const { CANDADO } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs_ = require("node:fs") as typeof import("node:fs");
  const os_ = require("node:os") as typeof import("node:os");
  const path_ = require("node:path") as typeof import("node:path");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const d = fs_.mkdtempSync(path_.join(os_.tmpdir(), "geeper-estadisticas-"));
  process.env.GEEPER_DATA = d;
  process.env.GEEPER_DB = path_.join(d, "prueba.db");
  process.env.GEEPER_CONFIG = path_.join(d, "config");
  // Si algo intentara tomar el candado de la tarjeta, crearía este archivo.
  const c = path_.join(d, "gpu.lock");
  process.env.GPU_LOCK = c;
  return { dir: d, CANDADO: c };
});

import { rendimiento, resumenCampanas, VISTAS_MINIMAS_PARA_COMPARAR } from "@/lib/consola-dimerso/campanas";
import { armarResumen, publicacionesDelCalendario, type FilaPublicacion } from "@/lib/consola-dimerso/resumen";
import { anotarAMano, estadisticasDe, mezclarDeRed, porRed, sinCifras, type FilaCifras, type VideoMedido } from "@/lib/estadisticas/cifras";
import { aprendizajeDe, bloqueAprendizaje, lineaBasadoEn } from "@/lib/estadisticas/aprendizaje";
import { conceptosDeProyectos } from "@/lib/estadisticas/vista";
import { construirPrompt } from "@/servicios/anuncios/ideas";
import { datosEjemplo } from "@/lib/anuncios/ejemplo";
import { promptGanchos } from "@/servicios/ganchos";

const AHORA = new Date("2026-12-03T15:00:00.000Z");
const DIA = 86_400_000;
const hace = (d: number) => new Date(AHORA.getTime() - d * DIA);
const vacia = (): FilaCifras => ({ ...sinCifras(), estadisticasFuente: null, estadisticasMedidas: null });

describe("mezcla de lo que da la red con lo anotado a mano", () => {
  it("la cifra de la red gana para ese campo; los que la red no da conservan lo anotado", () => {
    const manual = anotarAMano({ vistas: 900, meGusta: 40, comentarios: 3, compartidos: 12 }, hace(2));
    const m = mezclarDeRed(manual, { vistas: null, meGusta: 55, comentarios: 4, compartidos: null }, AHORA)!;
    expect(m).toMatchObject({ vistas: 900, meGusta: 55, comentarios: 4, compartidos: 12, estadisticasFuente: "red", estadisticasMedidas: AHORA });
  });

  it("si la red no da ninguna cifra no hay nada que guardar", () => {
    expect(mezclarDeRed(vacia(), sinCifras(), AHORA)).toBeNull();
  });

  it("anotar a mano reemplaza las cuatro y limpia lo que no es un entero ≥ 0", () => {
    const a = anotarAMano({ vistas: 12.7, meGusta: -3, comentarios: null, compartidos: 2 }, AHORA);
    expect(a).toMatchObject({ vistas: 12, meGusta: null, comentarios: null, compartidos: 2, estadisticasFuente: "manual" });
  });

  it("al formato del contrato: null si nunca se midió; 0 es un cero de verdad", () => {
    expect(estadisticasDe(vacia())).toBeNull();
    const e = estadisticasDe({ ...vacia(), vistas: 0, estadisticasFuente: "red", estadisticasMedidas: AHORA });
    expect(e).toEqual({ vistas: 0, meGusta: null, comentarios: null, compartidos: null, fuente: "red", medidas: AHORA.toISOString() });
  });
});

describe("rendimiento: la misma cuenta que la consola", () => {
  it("vistas por día, interacción y pocos datos", () => {
    const e = { vistas: 1000, meGusta: 80, comentarios: 10, compartidos: 10, fuente: "red" as const, medidas: AHORA.toISOString() };
    expect(rendimiento({ publicada: hace(4).toISOString(), estadisticas: e }, AHORA)).toEqual({ vistas: 1000, vistasPorDia: 250, interaccion: 0.1, pocosDatos: false });
    const pocas = rendimiento({ publicada: hace(1).toISOString(), estadisticas: { ...e, vistas: VISTAS_MINIMAS_PARA_COMPARAR - 1 } }, AHORA);
    expect(pocas).toMatchObject({ pocosDatos: true, interaccion: null });
  });

  it("«Cómo les fue» agrupa por red y ordena por vistas por día, con los de pocos datos al final", () => {
    const v = (id: string, red: string, vistas: number | null, dias: number): VideoMedido => ({
      id, titulo: id, red, publicada: hace(dias).toISOString(), producto: null,
      estadisticas: vistas === null ? null : { vistas, meGusta: 1, comentarios: 0, compartidos: null, fuente: "red", medidas: AHORA.toISOString() },
    });
    const g = porRed([v("a", "tiktok", 1000, 10), v("b", "tiktok", 500, 1), v("c", "tiktok", 50, 1), v("d", "youtube", null, 3), v("e", "linkedin", 9, 1)], AHORA);
    expect(g.map((x) => x.red)).toEqual(["youtube", "tiktok"]);
    expect(g[1]!.videos.map((x) => x.id)).toEqual(["b", "a", "c"]);
  });
});

describe("usar lo que sirvió en las ideas nuevas", () => {
  const video = (n: number, extra: Partial<VideoMedido> = {}): VideoMedido => ({
    id: `v${n}`, titulo: `Video ${n}`, red: n % 2 ? "tiktok" : "instagram", publicada: hace(10).toISOString(), producto: "farol",
    estadisticas: { vistas: n * 1000, meGusta: n * 10, comentarios: n, compartidos: null, fuente: "red", medidas: AHORA.toISOString() },
    concepto: { nombre: `Idea ${n}`, gancho: `Gancho ${n}` }, ...extra,
  });
  const videos = [...Array.from({ length: 8 }, (_, i) => video(i + 1)), video(99, { producto: "booka" }), video(50, { estadisticas: { vistas: 40, meGusta: 1, comentarios: 0, compartidos: 0, fuente: "manual", medidas: AHORA.toISOString() } })];

  it("los 3 mejores y los 3 peores del mismo producto, sin repetir y sin los de pocos datos", () => {
    const a = aprendizajeDe(videos, { producto: "farol" }, AHORA)!;
    expect(a.mejores.map((x) => x.titulo)).toEqual(["Video 8", "Video 7", "Video 6"]);
    expect(a.peores.map((x) => x.titulo)).toEqual(["Video 1", "Video 2", "Video 3"]);
    expect(a.basadoEn).toBe(3);
    expect(a.mejores[0]).toEqual({ titulo: "Video 8", red: "Instagram", vistas: 8000, vistas_por_dia: 800, interaccion_por_cada_100: 1.1, idea: "Idea 8", gancho: "Gancho 8" });
  });

  it("de la red elegida si la hay; nada sin producto o sin datos suficientes", () => {
    const a = aprendizajeDe(videos, { producto: "farol", redes: ["instagram"] }, AHORA)!;
    expect(a.mejores.every((x) => x.red === "Instagram")).toBe(true);
    expect(a.mejores.length + a.peores.length).toBe(4);
    expect(aprendizajeDe(videos, { producto: null }, AHORA)).toBeNull();
    expect(aprendizajeDe(videos, { producto: "delfin" }, AHORA)).toBeNull();
    expect(lineaBasadoEn(3)).toBe("Me basé en tus 3 videos que mejor funcionaron.");
    expect(lineaBasadoEn(0)).toBeNull();
  });

  it("el pedido de ideas de campaña lleva el bloque dentro de <datos> y la regla en el sistema", () => {
    const a = aprendizajeDe(videos, { producto: "farol" }, AHORA);
    const { sistema, usuario } = construirPrompt(datosEjemplo(), [], a);
    expect(sistema).toContain("Parte de lo que funcionó");
    const datos = JSON.parse(usuario.slice(usuario.indexOf("<datos>") + 7, usuario.indexOf("</datos>"))) as { videos_publicados: { mejores: { titulo: string }[]; peores: unknown[] } };
    expect(datos.videos_publicados.mejores[0]!.titulo).toBe("Video 8");
    expect(datos.videos_publicados.peores).toHaveLength(3);
    // Sin datos, el pedido queda como siempre.
    const sin = construirPrompt(datosEjemplo());
    expect(sin.sistema).not.toContain("videos_publicados");
    expect(sin.usuario).not.toContain("videos_publicados");
  });

  it("«Sugiéreme 3» también lo recibe, sin cuentas ni enlaces", () => {
    const a = aprendizajeDe(videos.map((v) => ({ ...v, url: "https://www.tiktok.com/@privado/video/1" })), { producto: "farol" }, AHORA);
    const p = promptGanchos({ texto: "hola", canal: null, idioma: "es", react: false, aprendizaje: a });
    expect(p).toContain("<datos>");
    expect(p).toContain("Gancho 8");
    expect(p).not.toContain("@privado");
    expect(promptGanchos({ texto: "hola", canal: null, idioma: "es", react: false })).not.toContain("<datos>");
    expect(bloqueAprendizaje(null)).toEqual({});
  });

  it("la idea y el gancho de cada video salen de su campaña", () => {
    const d = datosEjemplo();
    d.conceptos[0]!.proyectoId = "p-camp";
    const m = conceptosDeProyectos([{ id: "c1", datos: d, actualizado: AHORA }]);
    expect(m.get("p-camp")).toEqual({ nombre: d.conceptos[0]!.nombre, gancho: d.conceptos[0]!.gancho });
  });
});

describe("resumen para la consola", () => {
  const pub = (id: string, extra: Partial<FilaPublicacion & FilaCifras> = {}) => ({
    id, proyectoId: "p", titulo: id, estado: "publicada", programada: null, urlExterna: null, productoDimerso: "farol",
    creado: hace(5), actualizado: hace(1), publicadaEn: hace(4), cuenta: { red: "youtube", usuario: "@c", alias: null }, ...vacia(), ...extra,
  });

  it("cada publicación lleva sus estadísticas (o null) y la fecha de publicada es publicadaEn", () => {
    const ps = publicacionesDelCalendario([
      pub("con", { vistas: 400, meGusta: 20, comentarios: null, compartidos: null, estadisticasFuente: "red", estadisticasMedidas: hace(0.1) }),
      pub("sin"),
      pub("pendiente", { estado: "pendiente", vistas: 3, estadisticasFuente: "manual", estadisticasMedidas: hace(0.1) }),
    ], new Map(), AHORA);
    const por = Object.fromEntries(ps.map((p) => [p.id, p]));
    expect(por.con!.estadisticas).toEqual({ vistas: 400, meGusta: 20, comentarios: null, compartidos: null, fuente: "red", medidas: hace(0.1).toISOString() });
    expect(por.con!.publicada).toBe(hace(4).toISOString()); // no `actualizado`, que cambia con cada lectura
    expect(por.sin!.estadisticas).toBeNull();
    expect(por.pendiente!.estadisticas).toBeNull();
    expect(resumenCampanas.safeParse(armarResumen([], ps, AHORA)).success).toBe(true);
  });

  it("programada que ya pasó: la fecha de publicada es la programada", () => {
    const [p] = publicacionesDelCalendario([pub("prog", { programada: hace(1), publicadaEn: hace(3) })], new Map(), AHORA);
    expect(p!.publicada).toBe(hace(1).toISOString());
  });
});

describe("refresco programado (base de prueba, red falsa)", () => {
  let db: typeof import("@/lib/db")["db"];
  let refrescar: typeof import("@/servicios/estadisticas/refrescar");
  let redes: typeof import("@/servicios/redes/index");
  let salida: typeof import("@/servicios/redes/salida");
  let ErrorRed: typeof import("@/servicios/redes/tipos")["ErrorRed"];
  const pedidos: string[][] = [];
  let respuesta: (ids: string[]) => Map<string, CifrasRed> = () => new Map();

  const falsa = (id: "youtube" | "tiktok"): Red => ({
    id, nombre: id, formatos: ["shorts-9x16"], privacidades: ["publico"], programar: false, pkce: false,
    urlConexion: () => "https://ejemplo", canjear: async () => [], refrescar: async () => ({ acceso: "x" }), tramo: () => 1,
    iniciarSubida: async () => ({}), bytesRecibidos: async () => null, subirTramo: async () => ({ bytes: 0 }), consultar: async () => ({ listo: true }),
    estadisticas: async (_c, ids) => {
      pedidos.push([id, ...ids]);
      if (id === "tiktok") throw new ErrorRed("auth", "token vencido token-secreto-xyz");
      return respuesta(ids);
    },
  });

  beforeAll(async () => {
    execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
    db = (await import("@/lib/db")).db;
    refrescar = await import("@/servicios/estadisticas/refrescar");
    redes = await import("@/servicios/redes/index");
    salida = await import("@/servicios/redes/salida");
    ErrorRed = (await import("@/servicios/redes/tipos")).ErrorRed;
    const cuentas = await import("@/servicios/redes/cuentas");
    redes.usarRed("youtube", falsa("youtube"));
    redes.usarRed("tiktok", falsa("tiktok"));
    await db.proyecto.create({ data: { id: "p1", slug: "p1", nombre: "P", tema: "t", formato: "9:16", plantilla: "x" } });
    await db.render.create({ data: { id: "r1", proyectoId: "p1", versionNumero: 1, perfil: "shorts-9x16", ruta: "r.mp4", estado: "aprobado" } });
    await db.render.create({ data: { id: "r2", proyectoId: "p1", versionNumero: 1, perfil: "shorts-9x16", ruta: "r2.mp4", estado: "aprobado" } });
    const [yt] = await cuentas.guardarCuentas("youtube", [{ externoId: "canal", usuario: "@canal", tokens: { acceso: "acceso-yt-123", refresco: "r", expira: null, scopes: "" } }]);
    const [tt] = await cuentas.guardarCuentas("tiktok", [{ externoId: "open", usuario: "@tt", tokens: { acceso: "token-secreto-xyz", refresco: null, expira: null, scopes: "video.upload" } }]);
    await db.cuenta.update({ where: { id: yt!.id }, data: { id: "yt" } });
    await db.cuenta.update({ where: { id: tt!.id }, data: { id: "tt" } });
  }, 60_000);

  beforeEach(async () => {
    pedidos.length = 0;
    await db.sistema.deleteMany({ where: { clave: "estadisticas.ultima" } });
    await db.publicacion.deleteMany();
    // La prueba de la cuenta que falla la deja «reconectar»: cada prueba empieza conectada.
    await db.cuenta.updateMany({ data: { estado: "conectada", error: null } });
    await salida.guardarAjustes({ vpn: "apagado", ipEsperada: "", paisEsperado: "" });
    const base = { proyectoId: "p1", titulo: "t", descripcion: "d", privacidad: "publico", estado: "publicada" };
    await db.publicacion.create({ data: { ...base, id: "a", renderId: "r1", cuentaId: "yt", idExterno: "vid-a", vistas: 50, compartidos: 7, estadisticasFuente: "manual", estadisticasMedidas: hace(3) } });
    await db.publicacion.create({ data: { ...base, id: "vieja", renderId: "r2", cuentaId: "yt", idExterno: "vid-vieja", publicadaEn: hace(120) } });
    await db.publicacion.create({ data: { ...base, id: "b", renderId: "r1", cuentaId: "tt", idExterno: "7311" } });
    respuesta = (ids) => new Map(ids.map((i) => [i, { vistas: 1200, meGusta: 30, comentarios: 2, compartidos: null }]));
  });

  it("lee de cada red, mezcla con lo anotado, fija la fecha de publicada y una cuenta que falla no frena las demás", async () => {
    const antes = await db.publicacion.findUniqueOrThrow({ where: { id: "a" } });
    const r = await refrescar.refrescarEstadisticas({ ahora: AHORA });
    expect(pedidos).toEqual(expect.arrayContaining([["youtube", "vid-a"], ["tiktok", "7311"]])); // la de hace 120 días no
    const a = await db.publicacion.findUniqueOrThrow({ where: { id: "a" } });
    expect(a).toMatchObject({ vistas: 1200, meGusta: 30, comentarios: 2, compartidos: 7, estadisticasFuente: "red" });
    expect(a.publicadaEn?.getTime()).toBe(antes.actualizado.getTime());
    expect(r.leidas).toBe(1);
    const tt = r.cuentas.find((c) => c.red === "tiktok")!;
    expect(tt.error).toMatch(/reconéctala/);
    // Tras refrescar una vez y volver a fallar por permiso, la cuenta queda para reconectar.
    expect((await db.cuenta.findUniqueOrThrow({ where: { id: "tt" } })).estado).toBe("reconectar");
    expect(JSON.stringify(r)).not.toContain("token-secreto-xyz");
    expect((await db.sistema.findUnique({ where: { clave: "estadisticas.ultima" } }))?.valor).not.toContain("token-secreto-xyz");
  });

  it("no toca la tarjeta de video ni la cola", async () => {
    await refrescar.refrescarEstadisticas({ ahora: AHORA });
    expect(fs.existsSync(CANDADO)).toBe(false);
    expect(await db.trabajo.count()).toBe(0);
    const fuente = fs.readFileSync(path.join(process.cwd(), "src", "servicios", "estadisticas", "refrescar.ts"), "utf8");
    expect(fuente).not.toMatch(/gpu-lock|conCandado|encolar\(/);
  });

  it("cada 6 h: la segunda vuelta no vuelve a leer; con el VPN caído no sale y reintenta antes", async () => {
    expect(await refrescar.refrescarSiToca(AHORA)).not.toBeNull();
    pedidos.length = 0;
    expect(await refrescar.refrescarSiToca(new Date(AHORA.getTime() + 5 * 3_600_000))).toBeNull();
    expect(await refrescar.refrescarSiToca(new Date(AHORA.getTime() + 6 * 3_600_000 + 1))).not.toBeNull();
    expect(pedidos.length).toBeGreaterThan(0);

    await db.sistema.deleteMany({ where: { clave: "estadisticas.ultima" } });
    pedidos.length = 0;
    const caido = await refrescar.refrescarEstadisticas({ ahora: AHORA, salida: async () => ({ ok: false, detalle: "VPN caído" }) });
    expect(caido.omitido).toMatch(/VPN/);
    expect(pedidos).toEqual([]);
    expect(await refrescar.refrescarSiToca(new Date(AHORA.getTime() + 31 * 60_000))).not.toBeNull();
  });

  it("«Actualizar números» dos veces seguidas no vuelve a leer", async () => {
    await refrescar.refrescarAhora(AHORA);
    pedidos.length = 0;
    const r = await refrescar.refrescarAhora(new Date(AHORA.getTime() + 60_000));
    expect(r.omitido).toMatch(/hace un momento/);
    expect(pedidos).toEqual([]);
  });

  it("el id nuevo que da la red (TikTok) se guarda", async () => {
    redes.usarRed("tiktok", { ...falsa("tiktok"), estadisticas: async () => new Map([["7311", { ...sinCifras(), idExterno: "7311999" }]]) });
    await refrescar.refrescarEstadisticas({ ahora: AHORA });
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "b" } })).idExterno).toBe("7311999");
    redes.usarRed("tiktok", falsa("tiktok"));
  });
});
