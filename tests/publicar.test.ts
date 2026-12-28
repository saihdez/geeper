/** Cola con esperas y ejecutor de publicar.subir con una red falsa (sin internet). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Red, Sesion } from "@/servicios/redes/tipos";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-publicar-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
process.env.GEEPER_CONFIG = path.join(dir, "config");

type Cola = typeof import("@/lib/cola");
let cola: Cola;
let db: typeof import("@/lib/db")["db"];
let publicar: typeof import("@/servicios/redes/publicar");
let redes: typeof import("@/servicios/redes/index");
let cuentas: typeof import("@/servicios/redes/cuentas");
let salida: typeof import("@/servicios/redes/salida");
let ErrorRed: typeof import("@/servicios/redes/tipos")["ErrorRed"];

const TAM = 20;
const llamadas: string[] = [];
let recibidos = 0;
let cortarEn: number | null = null;
let publicado = false;

const falsa: Red = {
  id: "youtube",
  nombre: "Falsa",
  formatos: ["shorts-9x16"],
  privacidades: ["privado"],
  programar: false,
  pkce: true,
  urlConexion: () => "https://ejemplo",
  canjear: async () => [],
  refrescar: async () => ({ acceso: "nuevo-acceso-123", expira: new Date(Date.now() + 3600_000) }),
  tramo: () => 8,
  iniciarSubida: async () => {
    llamadas.push("iniciar");
    recibidos = 0;
    return { url: "sesion-1" } satisfies Sesion;
  },
  bytesRecibidos: async () => {
    llamadas.push(`consultar-bytes:${recibidos}`);
    return { bytes: recibidos };
  },
  subirTramo: async (_c, _s, _a, desde, hasta) => {
    if (cortarEn !== null && desde >= cortarEn) {
      cortarEn = null;
      throw new ErrorRed("red", "se cortó la conexión");
    }
    llamadas.push(`tramo:${desde}-${hasta}`);
    if (desde !== recibidos) throw new Error(`tramo fuera de orden: ${desde} != ${recibidos}`);
    recibidos = hasta;
    return hasta === TAM ? { bytes: hasta, idExterno: "vid-1", url: "https://ejemplo/vid-1" } : { bytes: hasta };
  },
  consultar: async (_c, s) => ({ listo: true, idExterno: String(s.idExterno) }),
};

function ctx(payloadRef: { p: Record<string, unknown> }) {
  return {
    log: () => undefined,
    etapa: async () => undefined,
    signal: new AbortController().signal,
    guardar: async (p: Record<string, unknown>) => {
      payloadRef.p = p;
    },
  };
}

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  cola = await import("@/lib/cola");
  db = (await import("@/lib/db")).db;
  publicar = await import("@/servicios/redes/publicar");
  redes = await import("@/servicios/redes/index");
  cuentas = await import("@/servicios/redes/cuentas");
  salida = await import("@/servicios/redes/salida");
  ErrorRed = (await import("@/servicios/redes/tipos")).ErrorRed;
  redes.usarRed("youtube", falsa);
  salida.usarMedidor(async () => ({ ip: "203.0.113.7", pais: "AR", fuente: "prueba", medido: new Date().toISOString() }));

  await db.proyecto.create({ data: { id: "p1", slug: "p1", versionActual: 1, nombre: "Proyecto", tema: "t", formato: "9:16", plantilla: "x" } });
  fs.mkdirSync(path.join(dir, "p1", "renders"), { recursive: true });
  fs.writeFileSync(path.join(dir, "p1", "renders", "v1.mp4"), Buffer.alloc(TAM, 7));
  await db.render.create({ data: { id: "r1", proyectoId: "p1", versionNumero: 1, perfil: "shorts-9x16", ruta: "renders/v1.mp4", estado: "aprobado" } });
  const [c] = await cuentas.guardarCuentas("youtube", [{ externoId: "canal-1", usuario: "@canal", tokens: { acceso: "acceso-viejo-123", refresco: "refresco-123", expira: new Date(Date.now() + 3600_000), scopes: "x" } }]);
  await db.cuenta.update({ where: { id: c!.id }, data: { id: "c1" } });
}, 60_000);

beforeEach(async () => {
  llamadas.length = 0;
  recibidos = 0;
  cortarEn = null;
  publicado = false;
  void publicado;
  await db.publicacion.deleteMany();
  await db.publicacion.create({ data: { id: "pub1", proyectoId: "p1", renderId: "r1", cuentaId: "c1", titulo: "Hola", descripcion: "d", privacidad: "privado" } });
  await salida.guardarAjustes({ vpn: "apagado", ipEsperada: "", paisEsperado: "" });
  salida.usarMedidor(async () => ({ ip: "203.0.113.7", pais: "AR", fuente: "prueba", medido: new Date().toISOString() }));
});

describe("cola: esperas sin gastar intentos", () => {
  it("esperar devuelve a la cola, no suma el intento y reclamar respeta noAntesDe", async () => {
    await db.trabajo.deleteMany();
    const t = await cola.encolar("p1", "publicar.subir", { publicacionId: "x" });
    const r = await cola.reclamar("red", "w1");
    expect(r?.intentos).toBe(1);
    expect(await cola.esperar(t.id, "w1", new Date(Date.now() + 60_000), "Esperando VPN")).toBe(true);
    const fila = await db.trabajo.findUniqueOrThrow({ where: { id: t.id } });
    expect(fila.estado).toBe("pendiente");
    expect(fila.intentos).toBe(0);
    expect(fila.etapa).toBe("Esperando VPN");
    expect(await cola.reclamar("red", "w1")).toBeNull();
    await db.trabajo.update({ where: { id: t.id }, data: { noAntesDe: new Date(Date.now() - 1000) } });
    expect((await cola.reclamar("red", "w1"))?.id).toBe(t.id);
  });
});

describe("publicar.subir", () => {
  it("sube por tramos, guarda el hash del render y cierra la publicación", async () => {
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    const r = await publicar.publicarSubir("t1", ref.p, ctx(ref));
    expect(r).toMatchObject({ idExterno: "vid-1" });
    expect(llamadas).toEqual(["iniciar", "tramo:0-8", "tramo:8-16", "tramo:16-20"]);
    const pub = await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } });
    expect(pub).toMatchObject({ estado: "publicada", idExterno: "vid-1", urlExterna: "https://ejemplo/vid-1" });
    expect((await db.render.findUniqueOrThrow({ where: { id: "r1" } })).hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("un corte a mitad espera y al retomar sigue desde los bytes confirmados, sin otra sesión", async () => {
    cortarEn = 8;
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toMatchObject({ name: "Espera" });
    expect(ref.p).toMatchObject({ bytesConfirmados: 8, cortes: 1 });
    await publicar.publicarSubir("t1", ref.p, ctx(ref));
    expect(llamadas).toEqual(["iniciar", "tramo:0-8", "consultar-bytes:8", "tramo:8-16", "tramo:16-20"]);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("publicada");
  });

  it("en una red que no programa, espera la hora sin tocar la red, y a la hora sube", async () => {
    const programada = new Date(Date.now() + 3600_000);
    await db.publicacion.update({ where: { id: "pub1" }, data: { programada } });
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toMatchObject({ name: "Espera", hasta: programada, etapa: expect.stringMatching(/^Programado: sale el .+ a las \d\d:\d\d$/) });
    expect(llamadas).toEqual([]);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("pendiente");
    await db.publicacion.update({ where: { id: "pub1" }, data: { programada: new Date(Date.now() - 60_000) } });
    await publicar.publicarSubir("t1", ref.p, ctx(ref));
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("publicada");
  });

  it("si la hora pasó hace mucho no sale sola; al volver a intentar, sí", async () => {
    await db.publicacion.update({ where: { id: "pub1" }, data: { programada: new Date(Date.now() - 7 * 3600_000) } });
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toThrow(/Se pasó la hora programada/);
    expect(llamadas).toEqual([]);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("fallida");
    await publicar.publicarSubir("t1", ref.p, ctx(ref));
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("publicada");
  });

  it("si a la hora no pudo salir (VPN, cuota) y pasa el margen, tampoco sale sola días después", async () => {
    await db.publicacion.update({ where: { id: "pub1" }, data: { programada: new Date(Date.now() - 60_000) } });
    await salida.guardarAjustes({ vpn: "requerido", paisEsperado: "US" });
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toMatchObject({ name: "Espera" });
    await salida.guardarAjustes({ vpn: "apagado", paisEsperado: "" });
    await db.publicacion.update({ where: { id: "pub1" }, data: { programada: new Date(Date.now() - 48 * 3600_000) } });
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toThrow(/Se pasó la hora programada/);
    expect(llamadas).toEqual([]);
  });

  it("donde la red programa, sube ya con su hora; si la hora acaba de pasar sale público, no escondido en privado", async () => {
    const metas: { privacidad: string; programada: Date | null }[] = [];
    redes.usarRed("youtube", { ...falsa, programar: true, iniciarSubida: async (c, a, m) => { metas.push(m); return falsa.iniciarSubida(c, a, m); } });
    try {
      for (const programada of [new Date(Date.now() + 3600_000), new Date(Date.now() - 60_000)]) {
        await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente", programada } });
        const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
        await publicar.publicarSubir("t1", ref.p, ctx(ref));
        expect(metas.at(-1)).toMatchObject({ privacidad: "publico", programada });
      }
      await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente", programada: new Date(Date.now() - 7 * 3600_000) } });
      await expect(publicar.publicarSubir("t1", { publicacionId: "pub1" }, ctx({ p: {} }))).rejects.toThrow(/Se pasó la hora programada/);
      expect(metas).toHaveLength(2);
    } finally {
      redes.usarRed("youtube", falsa);
    }
  });

  it("lo programado sale aunque después se haya editado el video; lo inmediato, no", async () => {
    await db.proyecto.update({ where: { id: "p1" }, data: { versionActual: 2 } });
    try {
      await expect(publicar.publicarSubir("t1", { publicacionId: "pub1" }, ctx({ p: {} }))).rejects.toThrow(/Cambió la versión/);
      await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente", programada: new Date(Date.now() - 60_000) } });
      await publicar.publicarSubir("t1", { publicacionId: "pub1" }, ctx({ p: {} }));
      expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("publicada");
    } finally {
      await db.proyecto.update({ where: { id: "p1" }, data: { versionActual: 1 } });
    }
  });

  it("cancelar el trabajo desde Trabajos cancela también la publicación", async () => {
    const t = await cola.encolar("p1", "publicar.subir", { publicacionId: "pub1" });
    await db.publicacion.update({ where: { id: "pub1" }, data: { trabajoId: t.id } });
    const { POST } = await import("@/app/api/trabajos/[id]/route");
    const r = await POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ accion: "cancelar" }) }), { params: Promise.resolve({ id: t.id }) });
    expect(r.status).toBe(200);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("cancelada");
  });

  it("si el payload ya tiene lo publicado, no vuelve a subir ni a publicar", async () => {
    const ref = { p: { publicacionId: "pub1", publicado: { idExterno: "vid-9", url: null, borrador: false } } as Record<string, unknown> };
    await publicar.publicarSubir("t1", ref.p, ctx(ref));
    expect(llamadas).toEqual([]);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).idExterno).toBe("vid-9");
  });

  it("con el VPN requerido y otra IP, espera sin tocar la red", async () => {
    await salida.guardarAjustes({ vpn: "requerido", paisEsperado: "US" });
    salida.usarMedidor(async () => ({ ip: "198.51.100.1", pais: "AR", fuente: "prueba", medido: new Date().toISOString() }));
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toMatchObject({ name: "Espera", etapa: expect.stringMatching(/Esperando VPN/) });
    expect(llamadas).toEqual([]);
  });

  it("no publica si el MP4 cambió después de aprobarse", async () => {
    await db.render.update({ where: { id: "r1" }, data: { hash: "0".repeat(64) } });
    const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
    await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toThrow(/cambió/);
    expect((await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } })).estado).toBe("fallida");
    await db.render.update({ where: { id: "r1" }, data: { hash: null } });
  });

  it("un 401 refresca una vez; si vuelve a fallar, la cuenta pasa a reconectar", async () => {
    const orig = falsa.iniciarSubida;
    falsa.iniciarSubida = async () => {
      throw new ErrorRed("auth", "HTTP 401");
    };
    try {
      const ref = { p: { publicacionId: "pub1" } as Record<string, unknown> };
      await expect(publicar.publicarSubir("t1", ref.p, ctx(ref))).rejects.toThrow(/401/);
      expect((await db.cuenta.findUniqueOrThrow({ where: { id: "c1" } })).estado).toBe("reconectar");
      const pub = await db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } });
      expect(pub.estado).toBe("fallida");
      // El token refrescado se guardó cifrado, nunca en claro.
      const fila = await db.cuenta.findUniqueOrThrow({ where: { id: "c1" } });
      expect(fila.accesoCifrado).not.toContain("nuevo-acceso");
    } finally {
      falsa.iniciarSubida = orig;
      await db.cuenta.update({ where: { id: "c1" }, data: { estado: "conectada", error: null } });
    }
  });
});

describe("publicar.subir: otros caminos", () => {
  const ref0 = () => ({ p: { publicacionId: "pub1" } as Record<string, unknown> });
  /** Un error de red sin código se espera y se reintenta (y subir un tramo borra la cuenta de cortes); con el tope gastado y la subida hecha, falla de verdad. */
  const sinCortes = () => ({ p: { publicacionId: "pub1", cortes: publicar.MAX_CORTES, sesion: { url: "s" }, subido: true } as Record<string, unknown> });
  const pub = () => db.publicacion.findUniqueOrThrow({ where: { id: "pub1" } });
  /** Cambia partes de la red falsa durante una prueba y las deja como estaban. */
  async function con(cambios: Partial<Red>, fn: () => Promise<void>) {
    const orig: Record<string, unknown> = {};
    for (const k of Object.keys(cambios)) orig[k] = (falsa as unknown as Record<string, unknown>)[k];
    Object.assign(falsa, cambios);
    try {
      await fn();
    } finally {
      for (const k of Object.keys(cambios)) {
        if (orig[k] === undefined) delete (falsa as unknown as Record<string, unknown>)[k];
        else (falsa as unknown as Record<string, unknown>)[k] = orig[k];
      }
    }
  }

  it("una publicación ya cerrada no se vuelve a subir", async () => {
    await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "publicada", idExterno: "x1", urlExterna: "u1" } });
    const r = ref0();
    expect(await publicar.publicarSubir("t1", r.p, ctx(r))).toEqual({ publicacionId: "pub1", idExterno: "x1", url: "u1", retomada: true });
    expect(llamadas).toEqual([]);
  });

  it("una publicación cancelada o un payload sin publicacionId fallan antes de tocar la red", async () => {
    await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "cancelada" } });
    const r = ref0();
    await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("La publicación fue cancelada");
    await expect(publicar.publicarSubir("t1", {}, ctx(r))).rejects.toThrow("Falta publicacionId en el payload");
    expect(llamadas).toEqual([]);
  });

  it("un render no aprobado o un formato que la red no admite no se publican", async () => {
    await db.render.update({ where: { id: "r1" }, data: { estado: "pendiente" } });
    try {
      const r = ref0();
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("Sólo se publica un render aprobado por el QC");
      expect((await pub()).estado).toBe("fallida");
    } finally {
      await db.render.update({ where: { id: "r1" }, data: { estado: "aprobado" } });
    }
    await db.render.update({ where: { id: "r1" }, data: { perfil: "youtube-16x9" } });
    try {
      const r = ref0();
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("Falsa no admite el formato youtube-16x9");
    } finally {
      await db.render.update({ where: { id: "r1" }, data: { perfil: "shorts-9x16" } });
    }
  });

  it("con una sesión anterior que ya no sirve, abre otra y sube desde cero", async () => {
    await con({ bytesRecibidos: async () => { llamadas.push("consultar-bytes"); return null; } }, async () => {
      const r = { p: { publicacionId: "pub1", sesion: { url: "vieja" }, bytesConfirmados: 8 } as Record<string, unknown> };
      await publicar.publicarSubir("t1", r.p, ctx(r));
      expect(llamadas).toEqual(["consultar-bytes", "iniciar", "tramo:0-8", "tramo:8-16", "tramo:16-20"]);
    });
  });

  it("si la red ya tiene todo el archivo al retomar, no sube más", async () => {
    await con({ bytesRecibidos: async () => ({ bytes: TAM, idExterno: "vid-7", url: "https://ejemplo/vid-7" }) }, async () => {
      const r = { p: { publicacionId: "pub1", sesion: { url: "s" } } as Record<string, unknown> };
      expect(await publicar.publicarSubir("t1", r.p, ctx(r))).toMatchObject({ idExterno: "vid-7", url: "https://ejemplo/vid-7", borrador: false });
      expect(llamadas).toEqual([]);
    });
  });

  it("cierra la subida una sola vez y publica si la red tiene `publicar`", async () => {
    const cerrar: string[] = [];
    await con({
      cerrarSubida: async () => { cerrar.push("cerrar"); },
      publicar: async (_c, s) => { cerrar.push(`publicar:${String(s.publicando).length > 10}`); return { idExterno: "pub-9", url: "https://ejemplo/pub-9" }; },
    }, async () => {
      const r = ref0();
      expect(await publicar.publicarSubir("t1", r.p, ctx(r))).toMatchObject({ idExterno: "pub-9", borrador: false });
      expect(cerrar).toEqual(["cerrar", "publicar:true"]);
      expect(r.p).toMatchObject({ cerrada: true, subido: true });
      expect(typeof r.p.publicando).toBe("string");
      expect(await pub()).toMatchObject({ estado: "publicada", idExterno: "pub-9" });
      expect((await pub()).publicadaEn).toBeInstanceOf(Date);
    });
  });

  it("un video que la red rechaza al procesar falla con su motivo", async () => {
    await con({ consultar: async () => ({ listo: true, error: "formato raro" }) }, async () => {
      const r = sinCortes();
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("Falsa rechazó el video: formato raro");
      expect(await pub()).toMatchObject({ estado: "fallida" });
    });
    await con({ consultar: async () => ({ listo: false, error: "no sirve" }) }, async () => {
      const r = sinCortes();
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("Falsa rechazó el video: no sirve");
    });
  });

  it("sin `publicar`, un video listo sin id falla y uno privado como borrador queda en borrador", async () => {
    await con({ consultar: async () => ({ listo: true }), subirTramo: async (_c, _s, _a, _d, hasta) => ({ bytes: hasta }) }, async () => {
      const r = { p: { publicacionId: "pub1", sesion: { url: "s" }, subido: true, cortes: publicar.MAX_CORTES } as Record<string, unknown> };
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("Falsa terminó sin devolver el id del video");
    });
    await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente", privacidad: "borrador" } });
    const r = ref0();
    expect(await publicar.publicarSubir("t1", r.p, ctx(r))).toMatchObject({ idExterno: "vid-1", borrador: true });
    expect(await pub()).toMatchObject({ estado: "borrador", idExterno: "vid-1" });
    expect((await pub()).publicadaEn).toBeNull();
  });

  it("la miniatura: se pone una vez; si falla, el video queda publicado con aviso", async () => {
    const jpg = path.join(dir, "portada.jpg");
    fs.writeFileSync(jpg, "jpeg");
    const puestas: string[] = [];
    await con({ miniatura: async (_c, id, buf) => { puestas.push(`${id}:${buf.length}`); } }, async () => {
      const r = { p: { publicacionId: "pub1", miniatura: jpg } as Record<string, unknown> };
      await publicar.publicarSubir("t1", r.p, ctx(r));
      expect(puestas).toEqual(["vid-1:4"]);
      expect(r.p.miniaturaHecha).toBe(true);
      expect((await pub()).error).toBeNull();
    });
    await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente" } });
    await con({ miniatura: async () => { throw new Error("no se pudo"); } }, async () => {
      const r = { p: { publicacionId: "pub1", miniatura: jpg } as Record<string, unknown> };
      await publicar.publicarSubir("t1", r.p, ctx(r));
      expect(r.p.miniaturaError).toBe("Publicado, pero sin la portada: no se pudo");
      expect(await pub()).toMatchObject({ estado: "publicada", error: "Publicado, pero sin la portada: no se pudo" });
    });
  });

  it("una cuota agotada espera hasta la hora que dice la red, también en la miniatura", async () => {
    const hasta = new Date(Date.now() + 3600_000);
    await con({ iniciarSubida: async () => { throw new ErrorRed("cuota", "cuota diaria", hasta); } }, async () => {
      const r = ref0();
      const e = await publicar.publicarSubir("t1", r.p, ctx(r)).catch((x) => x);
      expect(e).toMatchObject({ name: "Espera", etapa: expect.stringMatching(/^Cuota de Falsa agotada: reintenta a las \d\d:\d\d$/) });
      expect((e as { hasta: Date }).hasta.getTime()).toBe(hasta.getTime());
      expect((await pub()).error).toMatch(/Cuota de Falsa agotada/);
    });
    const jpg = path.join(dir, "portada.jpg");
    await db.publicacion.update({ where: { id: "pub1" }, data: { estado: "pendiente" } });
    await con({ miniatura: async () => { throw new ErrorRed("cuota", "sin cuota"); } }, async () => {
      const r = { p: { publicacionId: "pub1", miniatura: jpg } as Record<string, unknown> };
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toMatchObject({ name: "Espera" });
      expect(r.p.miniaturaHecha).toBeUndefined();
    });
  });

  it("los cortes de red tienen tope; un 4xx no se reintenta; cancelar deja la publicación cancelada", async () => {
    await con({ iniciarSubida: async () => { throw new ErrorRed("red", "HTTP 400", undefined, 400); } }, async () => {
      const r = ref0();
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("HTTP 400");
      expect((await pub()).estado).toBe("fallida");
    });
    await con({ iniciarSubida: async () => { throw new ErrorRed("red", "se cayó"); } }, async () => {
      const r = { p: { publicacionId: "pub1", cortes: publicar.MAX_CORTES } as Record<string, unknown> };
      await expect(publicar.publicarSubir("t1", r.p, ctx(r))).rejects.toThrow("se cayó");
      expect((await pub()).estado).toBe("fallida");
      const r2 = { p: { publicacionId: "pub1", cortes: 2 } as Record<string, unknown> };
      await expect(publicar.publicarSubir("t1", r2.p, ctx(r2))).rejects.toMatchObject({ name: "Espera", etapa: "Corte con Falsa (3/6): reintento en 2 min" });
    });
    const ac = new AbortController();
    await con({ iniciarSubida: async () => { ac.abort(); throw new ErrorRed("red", "cortado"); } }, async () => {
      const r = ref0();
      await expect(publicar.publicarSubir("t1", r.p, { ...ctx(r), signal: ac.signal })).rejects.toThrow("cortado");
      expect(await pub()).toMatchObject({ estado: "cancelada", error: "Cancelado por la persona" });
    });
  });
});
