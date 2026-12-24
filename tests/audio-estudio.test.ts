/** «Música y voz»: del pedido de la página al plan del motor, la fila de cada voz y lo que hace el worker. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gruposDeVoces } from "@/components/selector-voz";
import { ID_MUSICA, ID_VOZ, Plan } from "@/servicios/artcraft-motor/catalogo";
import { generarParaArtcraft } from "@/servicios/artcraft-motor/generar";
import { leerMedio } from "@/servicios/artcraft-motor/medios";
import { TIPO_ARTCRAFT, TIPO_VOZ, tipoDelPlan } from "@/servicios/artcraft-motor/trabajos";
import { nombreCorto, opcionesDeVoz, PedidoAudio, planDeAudio } from "@/servicios/audio-estudio";
import { SEGUNDOS_MUSICA } from "@/lib/audio-opciones";
import { TIPOS } from "@/lib/cola";
import { MAX_SEGUNDOS_MUSICA } from "@/servicios/musica-ia";

const CLAVE = "3b241101-e2bb-4255-8caf-4136c566a962";
const VOCES = opcionesDeVoz([{ id: "mi-voz", nombre: "Mi voz", origen: "propia" }], { voxcpm: true });

describe("opciones de «Música y voz»", () => {
  it("ofrece las voces rápidas, las de estudio y las tuyas, sin repetir", () => {
    expect(new Set(VOCES.map((v) => v.id)).size).toBe(VOCES.length);
    expect(VOCES.find((v) => v.id === "kokoro:ef_dora")).toMatchObject({ motor: "kokoro", tarjeta: false, idioma: "es" });
    expect(VOCES.find((v) => v.id === "wan2gp:zonos3:Ximena_es_F_1")).toMatchObject({ motor: "wan2gp", tarjeta: true });
    expect(VOCES.find((v) => v.id === "voxcpm:mi-voz")).toMatchObject({ nombre: "Mi voz", detalle: "Tu voz", tarjeta: true });
    expect(opcionesDeVoz([{ id: "mi-voz", nombre: "Mi voz" }], { voxcpm: false }).some((v) => v.motor === "voxcpm")).toBe(false);
    const grupos = gruposDeVoces(VOCES);
    expect(grupos.slice(0, 2)).toMatchObject([{ clave: "estudio", idioma: "es" }, { clave: "rapidas", idioma: "es" }]);
    expect(grupos.flatMap((g) => g.voces)).toHaveLength(VOCES.length);
  });

  it("la duración máxima es la de ACE-Step en Geeper", () => {
    expect(SEGUNDOS_MUSICA.max).toBe(MAX_SEGUNDOS_MUSICA);
  });

  it("corta los nombres largos sin partir una palabra", () => {
    expect(nombreCorto("Hola")).toBe("Hola");
    expect(nombreCorto("una canción tranquila con guitarra para la mañana del domingo", 30)).toBe("una canción tranquila con…");
  });
});

describe("del pedido al plan", () => {
  it("la voz lleva su motor, su idioma y un nombre", () => {
    const kokoro = planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola a todos", voz: "kokoro:em_alex", clave: CLAVE }), VOCES);
    expect(kokoro).toMatchObject({ modelo: ID_VOZ, modo: "voz", voz: "em_alex", motorVoz: "kokoro", idioma: "es", velocidad: 1, nombre: "Voz de Álex: Hola a todos" });
    expect(tipoDelPlan(kokoro)).toBe(TIPO_VOZ);
    const estudio = planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hi", voz: "wan2gp:zonos3:Wyatt_en-American_M_1", velocidad: 1.15, clave: CLAVE }), VOCES);
    expect(estudio).toMatchObject({ voz: "zonos3:Wyatt_en-American_M_1", motorVoz: "wan2gp", idioma: "en" });
    expect(tipoDelPlan(estudio)).toBe(TIPO_ARTCRAFT);
    expect(tipoDelPlan(planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola", voz: "voxcpm:mi-voz", clave: CLAVE }), VOCES))).toBe(TIPO_ARTCRAFT);
    expect(() => planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola", voz: "kokoro:no-existe", clave: CLAVE }), VOCES)).toThrow("Esa voz ya no está");
    expect(() => PedidoAudio.parse({ modo: "voz", texto: "  ", voz: "kokoro:ef_dora", clave: CLAVE })).toThrow("Escribe lo que va a decir la voz");
  });

  it("una voz ajustada, guardada o dicha por otro modelo va con el motor de estudio", () => {
    const plan = (voz: string, voces = VOCES) => planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola", voz, clave: CLAVE }), voces);
    expect(plan("wan2gp:zonos3:Ximena_es_F_1~a1t2")).toMatchObject({ voz: "zonos3:Ximena_es_F_1~a1t2", motorVoz: "wan2gp", idioma: "es", nombre: "Voz de Ximena: Hola" });
    expect(plan("wan2gp:indextts:mi-voz")).toMatchObject({ voz: "indextts:mi-voz", motorVoz: "wan2gp" });
    expect(() => plan("wan2gp:indextts:otra")).toThrow("Esa voz ya no está");
    const guardada = opcionesDeVoz([{ id: "narradora", nombre: "Narradora", estudio: "zonos3:Ximena_es_F_1~a1" }], { voxcpm: false });
    expect(plan("voxcpm:narradora", guardada)).toMatchObject({ voz: "zonos3:Ximena_es_F_1~a1", motorVoz: "wan2gp", nombre: "Voz de Narradora: Hola" });
  });

  it("la música va instrumental salvo que lleve letra, y es plan válido del motor", () => {
    const sola = planDeAudio(PedidoAudio.parse({ modo: "musica", animo: "lofi", clave: CLAVE }), VOCES);
    expect(sola).toMatchObject({ modelo: ID_MUSICA, modo: "musica", letra: "[Instrumental]", segundos: 60, nombre: "Música lo-fi relajada" });
    expect(sola.estilo).toMatch(/^instrumental, no vocals, lofi hip hop/);
    expect(sola).not.toHaveProperty("descripcion");
    const cantada = planDeAudio(PedidoAudio.parse({ modo: "musica", animo: "upbeat", descripcion: "con guitarra", letra: "[chorus]\nHoy abrimos", segundos: 90, clave: CLAVE }), VOCES);
    expect(cantada).toMatchObject({ letra: "[chorus]\nHoy abrimos", descripcion: "con guitarra", segundos: 90, nombre: "Alegre: con guitarra" });
    expect(cantada.estilo).not.toMatch(/instrumental/);
    expect(Plan.parse(sola)).toEqual(sola);
    expect(tipoDelPlan(sola)).toBe(TIPO_ARTCRAFT);
    expect(() => PedidoAudio.parse({ modo: "musica", animo: "no-existe", clave: CLAVE })).toThrow();
  });

  it("los dos tipos de trabajo están en la cola, cada uno en su fila", () => {
    expect(TIPOS["artcraft.voz"]).toMatchObject({ motor: "voz", usaGpu: false });
    expect(TIPOS["artcraft.generar"]).toMatchObject({ usaGpu: true });
  });
});

describe("el worker con las voces y la música de Geeper", () => {
  let dir = "";
  let wav = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-audio-"));
    process.env.GEEPER_DATA = path.join(dir, "datos");
    wav = path.join(dir, "fuente.wav");
    const muestras = 4800;
    const b = Buffer.alloc(44 + muestras * 2);
    b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + muestras * 2, 4); b.write("WAVEfmt ", 8, "latin1");
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
    b.write("data", 36, "latin1"); b.writeUInt32LE(muestras * 2, 40);
    await writeFile(wav, b);
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  const ctx = { log: () => {} } as unknown as Parameters<typeof generarParaArtcraft>[0];
  const sinVideo = { imagenes: async () => [], plano: async () => "" };

  it("cada voz va con su motor y se guarda con su nombre", async () => {
    const usados: string[] = [];
    const copiar = async (salida: string) => writeFile(salida, await import("node:fs/promises").then((f) => f.readFile(wav)));
    const motores = {
      ...sinVideo,
      voz: async (_t: string, voz: string, _v: number, salida: string) => { usados.push(`kokoro ${voz}`); await copiar(salida); },
      estudio: async (_c: unknown, _t: string, voz: string, _v: number, idioma: string, salida: string) => { usados.push(`estudio ${voz} ${idioma}`); await copiar(salida); },
      voxcpm: async (_c: unknown, _t: string, voz: string, _v: number, salida: string) => { usados.push(`voxcpm ${voz}`); await copiar(salida); },
    };
    for (const id of ["kokoro:em_alex", "wan2gp:zonos3:Ximena_es_F_1", "voxcpm:mi-voz"]) {
      const plan = planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola", voz: id, clave: CLAVE }), VOCES);
      const r = await generarParaArtcraft(ctx, `v-${usados.length}`, { plan }, motores as never);
      expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "audio", nombre: plan.nombre });
    }
    expect(usados).toEqual(["kokoro em_alex", "estudio zonos3:Ximena_es_F_1 es", "voxcpm mi-voz"]);
    expect((await leerMedio((await generarParaArtcraft(ctx, "v-x", { plan: planDeAudio(PedidoAudio.parse({ modo: "voz", texto: "Hola", voz: "wan2gp:zonos3:Ximena_es_F_1", clave: CLAVE }), VOCES) }, motores as never)).medios[0]!))?.motor).toBe("ZONOS3");
  });

  it("la descripción en español pasa al inglés delante del estilo", async () => {
    let estilo = "";
    const plan = planDeAudio(PedidoAudio.parse({ modo: "musica", animo: "calm", descripcion: "con guitarra flamenca", clave: CLAVE }), VOCES);
    await generarParaArtcraft(ctx, "m-1", { plan }, {
      ...sinVideo,
      ingles: async () => "flamenco guitar",
      audio: async (op) => { estilo = String((op.ajustes as { alt_prompt?: unknown }).alt_prompt); return wav; },
    });
    expect(estilo).toMatch(/^flamenco guitar, instrumental, no vocals, calm ambient/);
  });
});
