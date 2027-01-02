/** Cómo publica cada cuenta: valores de siempre, guardado por cuenta y opciones congeladas en el trabajo. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { conPie, leerOpciones, privacidadEfectiva, usuariosDe } from "@/servicios/redes/opciones";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-opciones-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
process.env.GEEPER_CONFIG = path.join(dir, "config");

describe("opciones de publicación", () => {
  it("sin nada guardado, o con basura, publica como siempre", () => {
    const base = leerOpciones(undefined);
    expect(base).toMatchObject({ privacidad: null, pie: "", ia: false, ninos: false, avisar: true, comentarios: true, enFeed: true, categoria: "22" });
    expect(leerOpciones({ privacidad: "raro", ninos: "sí", categoria: "x", portadaSegundo: -4 })).toEqual(base);
  });

  it("usa la privacidad elegida sólo si la red la admite hoy", () => {
    expect(privacidadEfectiva({ privacidad: "publico" }, ["privado", "publico"])).toBe("publico");
    expect(privacidadEfectiva({ privacidad: "publico" }, ["borrador"])).toBe("borrador");
    expect(privacidadEfectiva({ privacidad: null }, ["privado", "publico"])).toBe("privado");
  });

  it("el texto fijo va al final, una sola vez y sin pasarse del tope", () => {
    expect(conPie("Hola", " #a ")).toBe("Hola\n\n#a");
    expect(conPie("Hola\n\n#a", "#a")).toBe("Hola\n\n#a");
    expect(conPie("", "#a")).toBe("#a");
    const largo = conPie("x".repeat(5000), "#a");
    expect(largo).toHaveLength(5000);
    expect(largo.endsWith("#a")).toBe(true);
  });

  it("limpia los usuarios repetidos y la arroba", () => {
    expect(usuariosDe("@uno, dos ,,")).toEqual(["uno", "dos"]);
  });
});

describe("por cuenta y por video", () => {
  let db: typeof import("@/lib/db")["db"];
  let cuenta: typeof import("@/servicios/redes/opciones-cuenta");
  let ruta: typeof import("@/app/api/proyectos/[id]/publicar/route");
  const publicar = (destino: object) => ruta.POST(new Request("http://x/api/proyectos/p1/publicar", { method: "POST", body: JSON.stringify({ renderId: "r1", destinos: [{ titulo: "Hola", descripcion: "Texto", privacidad: "privado", ...destino }] }) }), { params: Promise.resolve({ id: "p1" }) });
  const deTrabajo = async (cuentaId: string) => {
    const pub = await db.publicacion.findFirstOrThrow({ where: { cuentaId } });
    const t = (await db.trabajo.findMany({ where: { tipo: "publicar.subir" } })).find((x) => JSON.stringify(x).includes(pub.id))!;
    const payload = (typeof t.payload === "string" ? JSON.parse(t.payload) : t.payload) as { opciones: Record<string, unknown> };
    return { pub, opciones: payload.opciones };
  };

  beforeAll(async () => {
    execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
    db = (await import("@/lib/db")).db;
    await (await import("@/lib/db")).prepararDb();
    cuenta = await import("@/servicios/redes/opciones-cuenta");
    ruta = await import("@/app/api/proyectos/[id]/publicar/route");
    await db.proyecto.create({ data: { id: "p1", slug: "p1", versionActual: 1, nombre: "Proyecto", tema: "t", formato: "16:9", plantilla: "x" } });
    await db.render.create({ data: { id: "r1", proyectoId: "p1", versionNumero: 1, perfil: "youtube-16x9", ruta: "renders/v1.mp4", estado: "aprobado" } });
    for (const c of ["c1", "c2"]) await db.cuenta.create({ data: { id: c, red: "youtube", externoId: c, usuario: `@${c}`, estado: "conectada" } });
  }, 60_000);

  it("guarda sólo lo que cambia y no mezcla cuentas", async () => {
    await cuenta.guardarOpciones("c1", { privacidad: "publico", pie: "#fijo" });
    await cuenta.guardarOpciones("c1", { categoria: "27" });
    const m = await cuenta.opcionesDeCuentas(["c1", "c2"]);
    expect(m.get("c1")).toMatchObject({ privacidad: "publico", pie: "#fijo", categoria: "27" });
    expect(m.get("c2")).toEqual(leerOpciones({}));
    await expect(cuenta.guardarOpciones("c1", { colaboradores: "a,b,c,d" })).rejects.toThrow(/3 colaboradores/);
    await expect(cuenta.guardarOpciones("c1", { colaboradores: "no vale" })).rejects.toThrow(/no parece un usuario/);
  });

  it("sin opciones en el pedido usa las de la cuenta, con su texto fijo", async () => {
    expect((await publicar({ cuentaId: "c1" })).status).toBe(201);
    const { pub, opciones } = await deTrabajo("c1");
    expect(pub.descripcion).toBe("Texto\n\n#fijo");
    expect(opciones.categoria).toBe("27");
  });

  it("lo elegido para ese video manda y queda fijo aunque la cuenta cambie después", async () => {
    expect((await publicar({ cuentaId: "c2", opciones: leerOpciones({ categoria: "10", pie: "#otro" }) })).status).toBe(201);
    await cuenta.guardarOpciones("c2", { categoria: "1" });
    const { pub, opciones } = await deTrabajo("c2");
    expect(pub.descripcion).toBe("Texto");
    expect(opciones.categoria).toBe("10");
  });

  it("Instagram en borrador no encola nada hasta «Publicar», y dos clics no lo suben dos veces", async () => {
    const acciones = await import("@/app/api/publicaciones/[id]/route");
    const accion = (id: string, a: string) => acciones.POST(new Request("http://x", { method: "POST", body: JSON.stringify({ accion: a }) }), { params: Promise.resolve({ id }) });
    await db.proyecto.update({ where: { id: "p1" }, data: { versionActual: 2 } });
    await db.render.create({ data: { id: "r2", proyectoId: "p1", versionNumero: 2, perfil: "shorts-9x16", ruta: "renders/v2.mp4", estado: "aprobado" } });
    await db.cuenta.create({ data: { id: "ig", red: "instagram", externoId: "ig", usuario: "ig", estado: "conectada" } });
    const antes = await db.trabajo.count();
    const pedido = { renderId: "r2", cuentaId: "ig", privacidad: "borrador", opciones: leerOpciones({ colaboradores: "ana" }) };
    const enviar = () => ruta.POST(new Request("http://x", { method: "POST", body: JSON.stringify({ renderId: "r2", destinos: [{ titulo: "Hola", descripcion: "", ...pedido }] }) }), { params: Promise.resolve({ id: "p1" }) });
    expect((await enviar()).status).toBe(201);
    const uno = await db.publicacion.findFirstOrThrow({ where: { cuentaId: "ig" } });
    expect(uno).toMatchObject({ estado: "borrador", trabajoId: null });
    expect(await db.trabajo.count()).toBe(antes);

    // Descartado se puede volver a guardar.
    expect((await accion(uno.id, "cancelar")).status).toBe(200);
    expect((await enviar()).status).toBe(201);
    const dos = await db.publicacion.findFirstOrThrow({ where: { cuentaId: "ig" } });
    const r = await Promise.all([accion(dos.id, "publicar"), accion(dos.id, "publicar")]);
    expect(r.map((x) => x.status).filter((x) => x === 200)).toHaveLength(1);
    expect(await db.trabajo.count()).toBe(antes + 1);
    const { pub, opciones } = await deTrabajo("ig");
    expect(pub).toMatchObject({ estado: "pendiente", privacidad: "publico" });
    expect(opciones.colaboradores).toBe("ana");
    expect(await db.sistema.count({ where: { clave: { startsWith: "publicacion.opciones." } } })).toBe(0);
  });
});
