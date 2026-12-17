/**
 * El puente de OAuth (puente-servidor.ts, en Vercel) y su lado en la PC (puente.ts y los adaptadores en modo
 * puente). fetch simulado: nunca se llama a las redes ni al puente reales. Claves falsas.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  abrirSobre,
  componerState,
  desafioDe,
  leerState,
  manejarPuente,
  sellarSobre,
  vueltaDe,
  type EntornoPuente,
} from "../src/lib/redes/puente-servidor";

const SECRETO = "s".repeat(40);
const env: EntornoPuente = {
  PUENTE_SECRETO: SECRETO,
  PUENTE_URL: "https://puente.example",
  GEEPER_YOUTUBE_ID: "yt-id",
  GEEPER_YOUTUBE_SECRETO: "yt-secreto",
  GEEPER_TIKTOK_ID: "tt-id",
  GEEPER_TIKTOK_SECRETO: "tt-secreto",
  GEEPER_INSTAGRAM_ID: "ig-id",
  GEEPER_INSTAGRAM_SECRETO: "ig-secreto",
};
const llave = "llave-de-la-pc-que-nunca-sale-0123456789abcdef";
const state = componerState({ puerto: 3300, host: "127.0.0.1", aleatorio: "abcDEF123", desafio: desafioDe(llave) });

const pedido = (ruta: string, init?: RequestInit) => new Request(`https://puente.example${ruta}`, init);
const post = (cuerpo: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

afterEach(() => vi.unstubAllGlobals());

describe("state y sobre", () => {
  it("el state lleva puerto, host y desafío, y rechaza lo que no sea de Geeper", () => {
    expect(leerState(state)).toEqual({ puerto: 3300, host: "127.0.0.1", aleatorio: "abcDEF123", desafio: desafioDe(llave) });
    expect(leerState(componerState({ puerto: 51234, host: "localhost", aleatorio: "x", desafio: desafioDe("y") }))?.host).toBe("localhost");
    for (const malo of [null, "", "p1.80.i.x." + desafioDe(llave), "p1.3300.e.x." + desafioDe(llave), "p2.3300.i.x." + desafioDe(llave), "p1.3300.i.x.corto", "p1.3300.i.a<b." + desafioDe(llave)]) {
      expect(leerState(malo)).toBeNull();
    }
  });

  it("el sobre sólo se abre con el mismo secreto y sin tocar", () => {
    const s = sellarSobre({ r: "youtube", c: "codigo", d: "desafio", e: 1 }, SECRETO);
    expect(abrirSobre(s, SECRETO)).toEqual({ r: "youtube", c: "codigo", d: "desafio", e: 1 });
    expect(abrirSobre(s, "otro".repeat(10))).toBeNull();
    const tocado = Buffer.from(s, "base64url");
    tocado[tocado.length - 1]! ^= 1;
    expect(abrirSobre(tocado.toString("base64url"), SECRETO)).toBeNull();
    expect(s).not.toContain("codigo");
  });
});

describe("el puente", () => {
  it("dice los id públicos y los redirect, nunca los secretos", async () => {
    const r = await manejarPuente(pedido("/api/oauth?accion=apps"), "apps", "", env);
    const j = (await r.json()) as { apps: Record<string, string | null>; vuelta: Record<string, string> };
    expect(j.apps).toEqual({ youtube: "yt-id", tiktok: "tt-id", instagram: "ig-id", facebook: null });
    expect(j.vuelta.youtube).toBe("https://puente.example/api/oauth/vuelta/youtube");
    expect(JSON.stringify(j)).not.toContain("secreto");
  });

  it("sin configurar no hace nada", async () => {
    expect((await manejarPuente(pedido("/x"), "vuelta", "youtube", { ...env, PUENTE_SECRETO: "corto" })).status).toBe(503);
    expect((await manejarPuente(pedido("/x"), "vuelta", "facebook", env)).status).toBe(503);
    expect((await manejarPuente(pedido("/x"), "vuelta", "myspace", env)).status).toBe(404);
  });

  it("la vuelta sella el código y rebota sólo a esta PC", async () => {
    const r = await manejarPuente(pedido(`/api/oauth?code=CODIGO-REAL&state=${state}`), "vuelta", "youtube", env);
    expect(r.status).toBe(302);
    const destino = new URL(r.headers.get("location")!);
    expect(destino.origin).toBe("http://127.0.0.1:3300");
    expect(destino.pathname).toBe("/api/cuentas/callback/youtube");
    expect(destino.searchParams.get("state")).toBe(state);
    expect(destino.searchParams.get("code")).toBeNull();
    expect(r.headers.get("location")).not.toContain("CODIGO-REAL");
    expect(abrirSobre(destino.searchParams.get("sobre")!, SECRETO)?.c).toBe("CODIGO-REAL");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("si la persona no dio el permiso, rebota el error sin sobre", async () => {
    const r = await manejarPuente(pedido(`/api/oauth?error=access_denied&error_description=No&state=${state}`), "vuelta", "tiktok", env);
    const destino = new URL(r.headers.get("location")!);
    expect(destino.searchParams.get("error")).toBe("access_denied");
    expect(destino.searchParams.get("sobre")).toBeNull();
    expect((await manejarPuente(pedido("/api/oauth?code=x&state=https://malo.example"), "vuelta", "tiktok", env)).status).toBe(400);
  });

  async function sobreDe(red: "youtube" | "tiktok" | "instagram") {
    const r = await manejarPuente(pedido(`/api/oauth?code=CODIGO&state=${state}`), "vuelta", red, env);
    return new URL(r.headers.get("location")!).searchParams.get("sobre")!;
  }

  it("canjea sólo con la llave de la PC", async () => {
    const fetchFalso = vi.fn(async () => Response.json({ access_token: "acc", refresh_token: "ref", expires_in: 3600 }));
    vi.stubGlobal("fetch", fetchFalso);
    const sobre = await sobreDe("youtube");
    const malo = await manejarPuente(pedido("/c", post({ sobre, llave: "otra" })), "canje", "youtube", env);
    expect(malo.status).toBe(403);
    expect((await manejarPuente(pedido("/c", post({ sobre, llave })), "canje", "tiktok", env)).status).toBe(400);
    expect(fetchFalso).not.toHaveBeenCalled();

    const r = await manejarPuente(pedido("/c", post({ sobre, llave, verifier: "ver" })), "canje", "youtube", env);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ access_token: "acc", refresh_token: "ref" });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const cuerpo = new URLSearchParams(String(init.body));
    expect(Object.fromEntries(cuerpo)).toEqual({ code: "CODIGO", client_id: "yt-id", client_secret: "yt-secreto", redirect_uri: vueltaDe("https://puente.example", "youtube"), grant_type: "authorization_code", code_verifier: "ver" });
  });

  it("un sobre vencido ya no sirve", async () => {
    const sobre = sellarSobre({ r: "youtube", c: "C", d: desafioDe(llave), e: Date.now() - 1 }, SECRETO);
    const r = await manejarPuente(pedido("/c", post({ sobre, llave })), "canje", "youtube", env);
    expect(r.status).toBe(400);
  });

  it("devuelve el error de la red tal cual, para que la PC lo entienda", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 })));
    const r = await manejarPuente(pedido("/c", post({ sobre: await sobreDe("youtube"), llave })), "canje", "youtube", env);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "invalid_grant" });
  });

  it("Instagram: hace el canje corto y el largo con la clave secreta", async () => {
    const fetchFalso = vi.fn(async (url: string) =>
      url.startsWith("https://api.instagram.com") ? Response.json({ access_token: "corto", user_id: 77, permissions: "a,b" }) : Response.json({ access_token: "largo", expires_in: 5000 }),
    );
    vi.stubGlobal("fetch", fetchFalso);
    const r = await manejarPuente(pedido("/c", post({ sobre: await sobreDe("instagram"), llave })), "canje", "instagram", env);
    expect(await r.json()).toEqual({ corto: { user_id: 77, permissions: "a,b" }, largo: { access_token: "largo", expires_in: 5000 } });
    expect(String(fetchFalso.mock.calls[1]![0])).toContain("client_secret=ig-secreto");
  });

  it("refresca YouTube y TikTok, y no deja usarlo para otra cosa", async () => {
    const fetchFalso = vi.fn(async () => Response.json({ access_token: "nuevo" }));
    vi.stubGlobal("fetch", fetchFalso);
    const r = await manejarPuente(pedido("/r", post({ refresh_token: "ref" })), "refrescar", "tiktok", env);
    expect(await r.json()).toEqual({ access_token: "nuevo" });
    expect(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain("client_secret=tt-secreto");
    expect((await manejarPuente(pedido("/r", post({ refresh_token: "ref" })), "refrescar", "instagram", env)).status).toBe(400);
    expect((await manejarPuente(pedido("/r", post({})), "refrescar", "youtube", env)).status).toBe(400);
    expect((await manejarPuente(pedido("/r", { method: "POST", body: "x".repeat(9000) }), "refrescar", "youtube", env)).status).toBe(400);
  });
});

describe("la PC con el puente", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-puente-"));
  const antes = { config: process.env.GEEPER_CONFIG, url: process.env.GEEPER_PUENTE_URL, puente: process.env.GEEPER_PUENTE };
  beforeAll(() => {
    process.env.GEEPER_CONFIG = dir;
    process.env.GEEPER_PUENTE_URL = "https://puente.example";
    delete process.env.GEEPER_PUENTE;
  });
  afterAll(() => {
    for (const [k, v] of [["GEEPER_CONFIG", antes.config], ["GEEPER_PUENTE_URL", antes.url], ["GEEPER_PUENTE", antes.puente]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("guarda la marca del puente dentro del refresh token", async () => {
    const { leerRefresco, marcarRefresco } = await import("../src/lib/redes/puente");
    expect(leerRefresco(marcarRefresco("abc", "puente"))).toEqual({ refresco: "abc", via: "puente" });
    expect(leerRefresco(marcarRefresco("abc", "propia"))).toEqual({ refresco: "abc", via: "propia" });
    expect(leerRefresco(null)).toEqual({ refresco: null, via: "propia" });
  });

  it("sólo usa un puente con https y se puede apagar", async () => {
    const { urlPuente } = await import("../src/lib/redes/puente");
    expect(urlPuente({})).toBe("https://geeper.vercel.app");
    expect(urlPuente({ GEEPER_PUENTE_URL: "http://malo.example" })).toBeNull();
    expect(urlPuente({ GEEPER_PUENTE: "0" })).toBeNull();
  });

  it("la app propia manda; si no hay, la de Dimerso por el puente", async () => {
    const { appDe, disponible } = await import("../src/lib/redes/config");
    const { olvidarAppsPuente } = await import("../src/lib/redes/puente");
    olvidarAppsPuente({ youtube: "yt-dimerso", tiktok: "tt-dimerso" });
    expect(appDe("youtube")).toEqual({ modo: "puente", id: "yt-dimerso", redirect: "https://puente.example/api/oauth/vuelta/youtube" });
    expect(disponible("instagram")).toBeNull();
    expect(() => appDe("instagram")).toThrow(/Apps de las redes/);
    fs.writeFileSync(path.join(dir, "redes.json"), JSON.stringify({ youtube: { clientId: "mio", clientSecret: "s" } }), { mode: 0o600 });
    expect(appDe("youtube")).toMatchObject({ modo: "propia", id: "mio" });
    expect(disponible("tiktok")).toBe("puente");
    fs.rmSync(path.join(dir, "redes.json"));
  });

  it("YouTube por el puente: pantalla con la app de Dimerso, canje y refresco por el puente", async () => {
    const { olvidarAppsPuente } = await import("../src/lib/redes/puente");
    const { youtube } = await import("../src/lib/redes/youtube");
    olvidarAppsPuente({ youtube: "yt-dimerso" });
    const u = new URL(youtube.urlConexion("st", "ch"));
    expect(u.searchParams.get("client_id")).toBe("yt-dimerso");
    expect(u.searchParams.get("redirect_uri")).toBe("https://puente.example/api/oauth/vuelta/youtube");

    const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "https://puente.example/api/oauth/canje/youtube") {
        expect(JSON.parse(String(init?.body))).toEqual({ sobre: "S", llave: "L", verifier: "V" });
        return Response.json({ access_token: "acc", refresh_token: "ref", expires_in: 3600, scope: "x" });
      }
      if (url.includes("/channels")) return Response.json({ items: [{ id: "UC1", snippet: { title: "Canal" } }] });
      if (url === "https://puente.example/api/oauth/refrescar/youtube") return Response.json({ access_token: "acc2", expires_in: 3600 });
      throw new Error(`inesperado: ${url}`);
    });
    vi.stubGlobal("fetch", fetchFalso);
    const [c] = await youtube.canjear("", "V", { sobre: "S", llave: "L" });
    expect(c!.tokens).toMatchObject({ acceso: "acc", refresco: "ref", via: "puente" });
    const t = await youtube.refrescar({ id: "1", red: "youtube", externoId: "UC1", usuario: "x", acceso: "acc", refresco: "ref", expira: null, scopes: "", via: "puente" });
    expect(t).toMatchObject({ acceso: "acc2", via: "puente" });
    expect(t.refresco).toBeUndefined();
  });

  it("TikTok por el puente: sin PKCE de escritorio y sin mandar el verifier", async () => {
    const { olvidarAppsPuente } = await import("../src/lib/redes/puente");
    const { tiktok } = await import("../src/lib/redes/tiktok");
    olvidarAppsPuente({ tiktok: "tt-dimerso" });
    const u = new URL(tiktok.urlConexion("st", "ch"));
    expect(u.searchParams.get("client_key")).toBe("tt-dimerso");
    expect(u.searchParams.get("code_challenge")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/api/oauth/canje/tiktok")) {
          expect(JSON.parse(String(init?.body))).toEqual({ sobre: "S", llave: "L" });
          return Response.json({ access_token: "acc", refresh_token: "ref", open_id: "o1", expires_in: 100, scope: "user.info.basic,video.upload" });
        }
        return Response.json({ data: { user: { open_id: "o1", display_name: "Yo" } }, error: { code: "ok" } });
      }),
    );
    const [c] = await tiktok.canjear("", "V", { sobre: "S", llave: "L" });
    expect(c).toMatchObject({ externoId: "o1", usuario: "Yo", tokens: { via: "puente", scopes: "user.info.basic video.upload" } });
  });

  it("un error del puente se explica sin confundirlo con la red", async () => {
    const { pedirPuente } = await import("../src/lib/redes/puente");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "La app de facebook no está configurada en el puente" }, { status: 503 })));
    await expect(pedirPuente("canje", "facebook", { sobre: "S", llave: "L" }, "Canje de Facebook")).rejects.toThrow(/no está configurada en el puente/);
  });
});

describe("opciones del puente y TikTok", () => {
  it("el puente dice si la app de TikTok ya publica en público", async () => {
    const leer = async (e: EntornoPuente) => ((await (await manejarPuente(pedido("/a"), "apps", "", e)).json()) as { opciones: { tiktok: { publicacionDirecta: boolean } } }).opciones.tiktok.publicacionDirecta;
    expect(await leer(env)).toBe(false);
    expect(await leer({ ...env, GEEPER_TIKTOK_DIRECTA: "1" })).toBe(true);
  });

  it("TikTok siempre muestra la pantalla de permiso y pide publicar en público si el puente lo permite", async () => {
    const antes = { url: process.env.GEEPER_PUENTE_URL, config: process.env.GEEPER_CONFIG };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-puente-tt-"));
    process.env.GEEPER_CONFIG = dir;
    process.env.GEEPER_PUENTE_URL = "https://puente.example";
    try {
      const { olvidarAppsPuente } = await import("../src/lib/redes/puente");
      const { tiktok } = await import("../src/lib/redes/tiktok");
      olvidarAppsPuente({ tiktok: "tt" });
      let q = new URL(tiktok.urlConexion("st", "ch")).searchParams;
      expect(q.get("disable_auto_auth")).toBe("1");
      expect(q.get("scope")).not.toContain("video.publish");
      olvidarAppsPuente({ tiktok: "tt" }, true);
      q = new URL(tiktok.urlConexion("st", "ch")).searchParams;
      expect(q.get("scope")).toContain("video.publish");
    } finally {
      for (const [k, v] of [["GEEPER_PUENTE_URL", antes.url], ["GEEPER_CONFIG", antes.config]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("cuentas por negocio", () => {
  const previo = process.env.GEEPER_DATA;
  let dir = "";
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-negocios-cuentas-"));
    process.env.GEEPER_DATA = dir;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = previo;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("conectar para un negocio suma la cuenta; asignarla la deja sólo en el elegido", async () => {
    const { cambiarNegocios, leerNegocios } = await import("../src/lib/perfil-disco");
    const { asignarCuenta, leerMarketing, negociosPorCuenta, sumarCuentas } = await import("../src/lib/marketing/disco");
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Sol", preset: "tienda", enlace: "sol.com" } });
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Luna", preset: "belleza", enlace: "luna.com" } });
    const [sol, luna] = leerNegocios().negocios;
    sumarCuentas(sol!.id, ["c1", "c2"]);
    sumarCuentas(sol!.id, ["c2"]);
    sumarCuentas(luna!.id, ["c2"]);
    expect(leerMarketing(sol!.id).cuentas).toEqual(["c1", "c2"]);
    expect(negociosPorCuenta().get("c2")).toEqual([sol!.id, luna!.id]);
    asignarCuenta("c2", [luna!.id]);
    expect(leerMarketing(sol!.id).cuentas).toEqual(["c1"]);
    expect(negociosPorCuenta().get("c2")).toEqual([luna!.id]);
    asignarCuenta("c1", []);
    expect(negociosPorCuenta().has("c1")).toBe(false);
  });
});
