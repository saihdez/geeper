import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { creditosDe } from "@/lib/creditos";
import { textoCreditos } from "@/lib/creditos-texto";
import type { Proyecto } from "@/lib/esquema";
import { usoComercial } from "@/lib/licencias";
import { consultas, creditoLibre, deCommons, deOpenverse, elegirFoto, estirar, licenciaCommons, licenciaLibre, mezclar, sirveComo, vistaLibre, type MedioLibre } from "@/lib/medios-libres";
import { inglesConocido, inglesParcial } from "@/lib/palabras-ingles";

const UUID = "4bc43a04-ef46-4544-a0c1-63c63f56e276";
const ov = (x: object = {}) => ({ id: UUID, title: "Faro", creator: "Ana", foreign_landing_url: "https://stocksnap.io/1", url: "https://cdn.stocksnap.io/1.jpg", license: "cc0", license_version: "1.0", source: "stocksnap", width: 6000, height: 4000, thumbnail: "https://api.openverse.org/v1/t", mature: false, ...x });
const cm = (n: number, x: { info?: object; meta?: Record<string, string>; title?: string } = {}) => ({
  pageid: n, index: n, title: x.title ?? `File:Faro_${n}.jpg`,
  imageinfo: [{ url: `https://upload.wikimedia.org/${n}.jpg`, descriptionurl: `https://commons.wikimedia.org/${n}`, thumburl: `https://thumb.wikimedia.org/${n}/500px-${n}.jpg`, mime: "image/jpeg", size: 1000, width: 3000, height: 4000,
    extmetadata: Object.fromEntries(Object.entries({ LicenseShortName: "CC BY 4.0", Artist: "<a href='x'>Ana &amp; Luis</a>", ...x.meta }).map(([k, value]) => [k, { value }])), ...x.info }],
});
const commons = (...pages: object[]) => ({ query: { pages } });
const foto = (x: Partial<MedioLibre> = {}): MedioLibre => ({ id: "cm-1", tipo: "imagen", titulo: "Faro", autor: "Ana", pagina: "https://c.org/1", licencia: "by", licenciaNombre: "CC BY 4.0", licenciaUrl: "https://creativecommons.org/licenses/by/4.0/", fuente: "Wikimedia Commons", ancho: 3000, alto: 4000, segundos: null, ...x });

describe("lo que se acepta", () => {
  it("Openverse: sólo CC0, dominio público y CC BY, sin contenido delicado ni direcciones raras", () => {
    const malos = [{ license: "by-nc" }, { license: "by-sa" }, { license: "by-nd" }, { mature: true }, { unstable__sensitivity: ["x"] }, { url: "http://a.com/1.jpg" }, { foreign_landing_url: "javascript:alert(1)" }, { filetype: "svg" }];
    expect(deOpenverse({ results: [ov(), ...malos.map(ov), { roto: 1 }] }, "imagen").map((m) => m.id)).toEqual([`ov-${UUID}`]);
    expect(deOpenverse({ detail: "no" }, "imagen")).toEqual([]);
  });
  it("Openverse: dice lo que de verdad mide el archivo que entrega StockSnap", () => {
    expect(deOpenverse({ results: [ov()] }, "imagen")[0]).toMatchObject({ ancho: 960, alto: 640 });
  });
  it("Commons: en su orden, con el autor limpio y sin lo que tiene otras restricciones", () => {
    const r = deCommons(commons(cm(3), cm(1), cm(4, { meta: { LicenseShortName: "CC BY-SA 4.0" } }), cm(5, { meta: { Restrictions: "trademarked" } }), cm(6, { info: { size: 90_000_000 } }), cm(7, { info: { mime: "image/svg+xml" } }), cm(8, { meta: { Categories: "Nude women" } })), "imagen");
    expect(r.map((m) => m.id)).toEqual(["cm-1", "cm-3"]);
    expect(r[0]).toMatchObject({ autor: "Ana & Luis", titulo: "Faro 1", licencia: "by", archivo: "https://thumb.wikimedia.org/1/3840px-1.jpg" });
  });
  it("Commons: nadie pronunciando una palabra cuando se busca un sonido", () => {
    const audio = { mime: "audio/wav", duration: 1 };
    expect(deCommons(commons(cm(1, { title: "File:LL-Q1321 (spa)-X-lluvia.wav", info: audio }), cm(2, { title: "File:hola.wav", info: audio, meta: { Categories: "Hindi pronunciation" } }), cm(3, { title: "File:Rain.wav", info: audio })), "audio").map((m) => m.id)).toEqual(["cm-3"]);
  });
  it("los sonidos de Commons se bajan en mp3", () => {
    const de = (nombre: string, mime: string) => deCommons(commons(cm(1, { info: { mime, duration: 3, url: `https://upload.wikimedia.org/wikipedia/commons/7/7c/${nombre}?utm=1` } })), "audio")[0]!.archivo;
    expect(de("Door.wav", "audio/wav")).toBe("https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7c/Door.wav/Door.wav.mp3");
    expect(de("Door.mp3", "audio/mpeg")).toBe("https://upload.wikimedia.org/wikipedia/commons/7/7c/Door.mp3?utm=1");
  });
  it("licencias de Commons", () => {
    expect([licenciaCommons("CC0")?.licencia, licenciaCommons("Public domain")?.licencia, licenciaCommons("CC BY 3.0")?.licenciaNombre]).toEqual(["cc0", "pdm", "CC BY 3.0"]);
    for (const no of ["CC BY-SA 4.0", "CC BY-NC 4.0", "CC BY-ND 2.0", "GFDL", "CC BY 3.0 us", ""]) expect(licenciaCommons(no)).toBeNull();
  });
  it("todas se entienden como de uso comercial al publicar", () => {
    for (const nombre of ["CC BY 4.0", "CC0 1.0", "Dominio público"]) expect(usoComercial(licenciaLibre(foto({ licenciaNombre: nombre })))).toBe("si");
  });
  it("a la pantalla no viajan las direcciones de los archivos", () => {
    const [m] = deCommons(commons(cm(1)), "imagen");
    expect(JSON.stringify(vistaLibre(m!))).not.toMatch(/upload\.|thumb\./);
  });
});

describe("elegir", () => {
  it("salta lo borroso, lo repetido y lo que no es una foto; prefiere la forma del video", () => {
    const lista = [foto({ id: "cm-0", titulo: "Aeonium on a cliff" }), foto({ id: "cm-1", titulo: "Map of lighthouses" }), foto({ titulo: "Lighthouses", id: "cm-2", ancho: 600, alto: 800 }), foto({ titulo: "Lighthouses", id: "cm-3", ancho: 6000, alto: 3400 }), foto({ titulo: "Lighthouses", id: "cm-4" })];
    expect(elegirFoto(lista, "9:16", new Set(), "lighthouse ocean")?.id).toBe("cm-4");
    expect(elegirFoto(lista, "16:9", new Set(), "lighthouse ocean")?.id).toBe("cm-3");
    expect(elegirFoto(lista, "9:16", new Set(["cm-3", "cm-4"]), "lighthouse ocean")).toBeNull();
    expect(estirar({ ancho: null, alto: null }, "9:16")).toBe(Infinity);
  });
  it("una lámina de archivo se puede elegir, pero no entra sola", () => {
    const [m] = deCommons(commons(cm(1, { meta: { Categories: "Lighthouses|Images from the National Archives and Records Administration" } })), "imagen");
    expect(m!.deArchivo).toBe(true);
    expect(elegirFoto([m!], "9:16", new Set(), "faro")).toBeNull();
  });
  it("consultas de más precisa a más general", () => {
    expect(consultas("lighthouse, maritime safety")).toEqual(["lighthouse maritime safety", "lighthouse maritime", "lighthouse"]);
    expect(consultas("  ")).toEqual([]);
  });
  it("mezcla alternando, sin repetir la misma obra", () => {
    const [a, b] = deCommons(commons(cm(1), cm(2)), "imagen");
    const c = { ...deOpenverse({ results: [ov()] }, "imagen")[0]!, pagina: a!.pagina };
    expect(mezclar([a!, b!], [c]).map((m) => m.id)).toEqual(["cm-1", "cm-2"]);
  });
  it("una canción no dura dos segundos ni un efecto, un minuto", () => {
    expect([sirveComo(foto({ segundos: 2 }), "musica"), sirveComo(foto({ segundos: 60 }), "efecto"), sirveComo(foto({ segundos: 60 }), "musica"), sirveComo(foto(), "efecto")]).toEqual([false, false, true, true]);
  });
  it("traduce lo común sin internet, en singular o plural, y deja lo que ya está en inglés", () => {
    expect([inglesConocido("Barbería"), inglesConocido("panes"), inglesConocido("pan de chocolate"), inglesConocido("Corte de cabello"), inglesConocido("lighthouse ocean")]).toEqual(["barbershop", "bread", "bread chocolate", "haircut", "lighthouse ocean"]);
    expect(inglesConocido("ornitorrinco")).toBeNull();
    expect([inglesConocido("piano tranquilo"), inglesConocido("Música épica"), inglesConocido("guitarras suaves")]).toEqual(["piano calm", "music epic", "guitar soft"]);
    expect([inglesParcial("piano ornitorrinco"), inglesParcial("ornitorrinco")]).toEqual(["piano", null]);
  });
});

describe("créditos", () => {
  const video = (m: MedioLibre) => ({
    pistas: [{ clips: [{ asset: "libre-x" }] }],
    assets: { "libre-x": { id: "libre-x", tipo: "imagen", licencia: licenciaLibre(m), regenerar: { credito: creditoLibre(m) } } },
  }) as unknown as Proyecto;
  it("CC BY nombra obra, autor, licencia y página, también con un título raro", () => {
    const c = creditosDe(video(foto({ titulo: "¿Qué? by-nc" })));
    expect(c.avisos).toEqual([]);
    expect(textoCreditos(c)).toBe("Créditos:\nUna imagen: «¿Qué? by-nc», de Ana, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), adaptada. https://c.org/1");
  });
  it("CC0 no pide nada", () => {
    expect(textoCreditos(creditosDe(video(foto({ licencia: "cc0", licenciaNombre: "CC0 1.0" }))))).toBe("");
  });
});

describe("buscar", () => {
  let dir: string;
  let pedidos: { url: URL; headers: Headers }[];
  let responder: (u: URL) => Response;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "medios-libres-"));
    vi.stubEnv("GEEPER_DATA", dir);
    vi.stubEnv("GEEPER_CONFIG", path.join(dir, "config"));
    vi.stubEnv("GEEPER_CONTACTO", "");
    vi.resetModules();
    pedidos = [];
    vi.stubGlobal("fetch", (u: string | URL, op?: RequestInit) => {
      const url = new URL(String(u));
      pedidos.push({ url, headers: new Headers(op?.headers) });
      return Promise.resolve(responder(url));
    });
    responder = (u) => (u.hostname === "api.openverse.org"
      ? Response.json({ results: [ov()] }, { headers: { "x-ratelimit-available-anon_search": "4" } })
      : Response.json(commons(cm(1), cm(2))));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const cargar = () => import("@/servicios/medios-libres");
  const a = (h: string) => pedidos.filter((p) => p.url.hostname.includes(h));

  it("junta las dos, traduce, cuenta lo que queda y la segunda vez no sale a internet", async () => {
    const { buscarLibres, estadoOpenverse, medioDe } = await cargar();
    const r = await buscarLibres({ q: "Faro" });
    expect(r).toMatchObject({ buscado: "lighthouse", fallo: false });
    expect(r.medios.map((m) => m.id)).toEqual(["cm-1", `ov-${UUID}`, "cm-2"]);
    expect(await estadoOpenverse()).toEqual({ cuenta: "no", quedan: 4 });
    const antes = pedidos.length;
    expect((await buscarLibres({ q: "faro" })).clave).toBe(r.clave);
    expect(pedidos.length).toBe(antes);
    expect((await medioDe(r.clave, "cm-2")).pagina).toBe("https://commons.wikimedia.org/2");
  });
  it("no cuenta a nadie quién lo usa ni se hace pasar por un navegador", async () => {
    await (await cargar()).buscarLibres({ q: "faro" });
    for (const p of pedidos) {
      expect(p.headers.get("user-agent")).toBe("medios-libres/1.0");
      expect([p.headers.get("origin"), p.headers.get("referer")]).toEqual([null, null]);
    }
  });
  it("con el cupo del día agotado no insiste y sigue Commons", async () => {
    const { buscarLibres } = await cargar();
    responder = (u) => (u.hostname === "api.openverse.org" ? new Response("", { status: 429, headers: { "retry-after": "3600" } }) : Response.json(commons(cm(1))));
    expect((await buscarLibres({ q: "faro" })).medios).toHaveLength(1);
    await buscarLibres({ q: "gato" });
    expect(a("openverse")).toHaveLength(1);
  });
  it("«si-falta» guarda Openverse para cuando Commons no trae nada", async () => {
    const { buscarLibres } = await cargar();
    await buscarLibres({ q: "faro" }, { openverse: "si-falta" });
    expect(a("openverse")).toHaveLength(0);
    responder = (u) => Response.json(u.hostname === "api.openverse.org" ? { results: [ov()] } : commons());
    expect((await buscarLibres({ q: "gato" }, { openverse: "si-falta" })).medios).toHaveLength(1);
  });
  it("si Wikimedia pide esperar más de lo que se puede, sirve lo que haya", async () => {
    const { buscarLibres } = await cargar();
    responder = (u) => (u.hostname === "api.openverse.org" ? Response.json({ results: [ov()] }) : new Response("", { status: 429, headers: { "retry-after": "60" } }));
    const r = await buscarLibres({ q: "faro" }, { paciencia: 50 });
    expect(r.fallo).toBe(true);
    expect(r.medios).toHaveLength(1);
    expect(a("wikimedia")).toHaveLength(1);
  });
  it("no pasa de nueve pedidos por minuto a Wikimedia", async () => {
    const { buscarLibres } = await cargar();
    const palabras = ["faro", "gato", "pan", "mar", "sol", "luna", "rosa", "tren", "vino", "queso", "lago"];
    const r = await Promise.allSettled(palabras.map((q) => buscarLibres({ q }, { openverse: "si-falta", paciencia: 0 })));
    expect(a("wikimedia")).toHaveLength(9);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
  });
  it("sin internet lo dice, y un id inventado no llega al disco", async () => {
    const { buscarLibres, medioDe } = await cargar();
    responder = () => new Response("", { status: 400 });
    await expect(buscarLibres({ q: "faro" })).rejects.toThrow("Revisa que haya internet");
    await expect(medioDe("../../../etc/passwd", "cm-1")).rejects.toThrow("Busca otra vez");
    await expect(medioDe("a".repeat(24), "cm-1")).rejects.toThrow("Busca otra vez");
  });
  it("la cuenta guarda la clave en privado y nunca el correo", async () => {
    const { conectarOpenverse, estadoOpenverse, desconectarOpenverse } = await cargar();
    responder = (u) => Response.json(u.pathname.includes("register") ? { client_id: "i", client_secret: "s" } : u.pathname.includes("token") ? { access_token: "t", expires_in: 3600 } : { verified: true });
    await conectarOpenverse("persona@ejemplo.com");
    const archivo = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).find((x) => x.endsWith("openverse.json"))!;
    expect(fs.readFileSync(path.join(dir, archivo), "utf8")).not.toContain("persona@");
    expect(await estadoOpenverse()).toMatchObject({ cuenta: "correo" });
    expect(await estadoOpenverse(true)).toEqual({ cuenta: "lista", quedan: null });
    await desconectarOpenverse();
    expect(await estadoOpenverse()).toMatchObject({ cuenta: "no" });
  });
});
