/**
 * Lectores de cifras de cada red con fetch simulado (nunca se llama a las redes reales). Las respuestas
 * imitan los ejemplos de la documentación oficial (enlaces en cada adaptador).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { estadisticasFacebook } from "@/servicios/redes/facebook";
import { estadisticasInstagram, instagram } from "@/servicios/redes/instagram";
import { estadisticasTiktok, tiktok } from "@/servicios/redes/tiktok";
import { ErrorRed, type CuentaDescifrada } from "@/servicios/redes/tipos";
import { estadisticasYoutube, youtube } from "@/servicios/redes/youtube";
import { facebook } from "@/servicios/redes/facebook";

const TOKEN = "token-secreto-de-prueba-123";

// Credenciales falsas para armar las URL de conexión (nunca se abren).
const dirConfig = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-estadisticas-redes-"));
const configAntes = process.env.GEEPER_CONFIG;
beforeAll(() => {
  fs.writeFileSync(path.join(dirConfig, "redes.json"), JSON.stringify({
    tiktok: { clientKey: "clave-falsa", clientSecret: "secreto-falso" },
    instagram: { appId: "app-falsa", appSecret: "secreto-falso" },
    facebook: { appId: "app-falsa", appSecret: "secreto-falso" },
  }), { mode: 0o600 });
  process.env.GEEPER_CONFIG = dirConfig;
});
afterAll(() => {
  if (configAntes === undefined) delete process.env.GEEPER_CONFIG;
  else process.env.GEEPER_CONFIG = configAntes;
  fs.rmSync(dirConfig, { recursive: true, force: true });
});

function cuenta(red: CuentaDescifrada["red"], scopes: string): CuentaDescifrada {
  return { id: "c1", red, externoId: "e1", usuario: "u", acceso: TOKEN, refresco: null, expira: null, scopes };
}

interface Llamada {
  url: URL;
  method: string;
  auth: string | null;
  cuerpo: string;
}

function simular(responder: (ll: Llamada) => Response) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
    const ll: Llamada = { url: new URL(String(input)), method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization"), cuerpo: typeof init?.body === "string" ? init.body : "" };
    llamadas.push(ll);
    return responder(ll);
  }));
  return llamadas;
}

const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
const texto = (t: string, status = 200) => new Response(t, { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("YouTube: videos.list part=statistics", () => {
  it("lee en lotes de 50, las cifras llegan como texto y compartidos queda null", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `vid${i}`);
    const ll = simular((l) => {
      const pedidos = l.url.searchParams.get("id")!.split(",");
      return json({ kind: "youtube#videoListResponse", items: pedidos.map((id) => ({ kind: "youtube#video", id, statistics: id === "vid1" ? { viewCount: "5", commentCount: "0" } : { viewCount: "1234", likeCount: "56", favoriteCount: "0", commentCount: "7" } })) });
    });
    const r = await estadisticasYoutube(cuenta("youtube", ""), ids);
    expect(ll).toHaveLength(2);
    expect(ll[0]!.url.pathname).toBe("/youtube/v3/videos");
    expect(ll[0]!.url.searchParams.get("part")).toBe("statistics");
    expect(ll[0]!.url.searchParams.get("id")!.split(",")).toHaveLength(50);
    expect(ll[0]!.auth).toBe(`Bearer ${TOKEN}`);
    expect(r.get("vid0")).toEqual({ vistas: 1234, meGusta: 56, comentarios: 7, compartidos: null });
    // Me gusta ocultos por el canal: no viene likeCount.
    expect(r.get("vid1")).toEqual({ vistas: 5, meGusta: null, comentarios: 0, compartidos: null });
    expect(r.size).toBe(60);
    expect(youtube.permisoEstadisticas).toBeUndefined(); // youtube.readonly ya se pedía
  });

  it("la cuota agotada se lanza como cuota (la maneja quien llama)", async () => {
    simular(() => json({ error: { code: 403, message: "quota", errors: [{ reason: "quotaExceeded" }] } }, 403));
    await expect(estadisticasYoutube(cuenta("youtube", ""), ["a"])).rejects.toMatchObject({ tipo: "cuota" });
  });
});

describe("TikTok: /v2/video/query/ con video.list", () => {
  it("pide de a 20 ids, no pierde dígitos del id y lee las cuatro cifras", async () => {
    const ids = Array.from({ length: 21 }, (_, i) => `7311000000000000${String(i).padStart(3, "0")}`);
    const ll = simular((l) => {
      const { filters } = JSON.parse(l.cuerpo) as { filters: { video_ids: string[] } };
      // El id llega como número int64 (más de 2^53): se arma el JSON a mano.
      const videos = filters.video_ids.map((id) => `{"id":${id},"view_count":1500,"like_count":120,"comment_count":8,"share_count":4}`);
      return texto(`{"data":{"videos":[${videos.join(",")}],"cursor":0,"has_more":false},"error":{"code":"ok","message":"","log_id":"x"}}`);
    });
    const r = await estadisticasTiktok(cuenta("tiktok", "user.info.basic video.upload video.list"), ids);
    expect(ll).toHaveLength(2);
    expect(ll[0]!.url.pathname).toBe("/v2/video/query/");
    expect(ll[0]!.url.searchParams.get("fields")).toBe("id,view_count,like_count,comment_count,share_count");
    expect(JSON.parse(ll[0]!.cuerpo).filters.video_ids).toHaveLength(20);
    expect(r.get(ids[20]!)).toEqual({ vistas: 1500, meGusta: 120, comentarios: 8, compartidos: 4 });
    expect(r.size).toBe(21);
  });

  it("un publish_id guardado se cambia por el id público si el post ya es público", async () => {
    const ll = simular((l) => {
      if (l.url.pathname === "/v2/post/publish/status/fetch/") {
        return texto('{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7311234567890123456],"uploaded_bytes":10},"error":{"code":"ok","message":"","log_id":"x"}}');
      }
      return texto('{"data":{"videos":[{"id":7311234567890123456,"view_count":300,"like_count":30,"comment_count":3,"share_count":0}]},"error":{"code":"ok"}}');
    });
    const r = await estadisticasTiktok(cuenta("tiktok", "video.upload video.list"), ["v_pub_file~v2-1.7311"]);
    expect(JSON.parse(ll[0]!.cuerpo)).toEqual({ publish_id: "v_pub_file~v2-1.7311" });
    expect(r.get("v_pub_file~v2-1.7311")).toEqual({ vistas: 300, meGusta: 30, comentarios: 3, compartidos: 0, idExterno: "7311234567890123456" });
  });

  it("sin video.list (cuentas de antes) no pide cifras y avisa que hay que reconectar", async () => {
    const ll = simular(() => texto('{"data":{"status":"SEND_TO_USER_INBOX","publicaly_available_post_id":[]},"error":{"code":"ok"}}'));
    const r = await estadisticasTiktok(cuenta("tiktok", "user.info.basic video.upload"), ["7311234567890123456", "v_pub_borrador"]);
    expect(ll.map((l) => l.url.pathname)).toEqual(["/v2/post/publish/status/fetch/"]); // sólo el borrador, y sin id público
    expect(r.size).toBe(0);
    expect(tiktok.permisoEstadisticas!("user.info.basic video.upload")).toMatch(/Reconecta/);
    expect(tiktok.permisoEstadisticas!("user.info.basic video.upload video.list")).toBeNull();
  });

  it("al conectar se pide video.list", () => {
    const u = new URL(tiktok.urlConexion("estado", "a".repeat(64)));
    expect(u.searchParams.get("scope")!.split(",")).toContain("video.list");
  });
});

describe("Instagram: insights de cada Reel", () => {
  it("con instagram_business_manage_insights lee vistas, me gusta, comentarios y compartidos", async () => {
    const ll = simular(() => json({
      data: [
        { name: "views", period: "lifetime", values: [{ value: 4200 }], title: "Views", id: "m1/insights/views/lifetime" },
        { name: "likes", period: "lifetime", values: [{ value: 310 }], id: "m1/insights/likes/lifetime" },
        { name: "comments", period: "lifetime", values: [{ value: 12 }], id: "m1/insights/comments/lifetime" },
        { name: "shares", period: "lifetime", values: [{ value: 25 }], id: "m1/insights/shares/lifetime" },
      ],
    }));
    const r = await estadisticasInstagram(cuenta("instagram", "instagram_business_basic instagram_business_content_publish instagram_business_manage_insights"), ["m1"]);
    expect(ll[0]!.url.host).toBe("graph.instagram.com");
    expect(ll[0]!.url.pathname).toMatch(/\/m1\/insights$/);
    expect(ll[0]!.url.searchParams.get("metric")).toBe("views,likes,comments,shares");
    expect(ll[0]!.url.search).not.toContain(TOKEN); // el token va en la cabecera
    expect(r.get("m1")).toEqual({ vistas: 4200, meGusta: 310, comentarios: 12, compartidos: 25 });
  });

  it("sin el permiso de insights sólo me gusta y comentarios; un Reel borrado no corta los demás", async () => {
    const ll = simular((l) => {
      if (l.url.pathname.includes("/borrado")) return json({ error: { message: "Object does not exist", type: "GraphMethodException", code: 100, error_subcode: 33 } }, 400);
      return json({ like_count: 40, comments_count: 3, id: "m2" });
    });
    const r = await estadisticasInstagram(cuenta("instagram", "instagram_business_basic instagram_business_content_publish"), ["borrado", "m2"]);
    expect(ll.every((l) => l.url.searchParams.get("fields") === "like_count,comments_count")).toBe(true);
    expect(r.get("m2")).toEqual({ vistas: null, meGusta: 40, comentarios: 3, compartidos: null });
    expect(r.has("borrado")).toBe(false);
    expect(instagram.permisoEstadisticas!("instagram_business_basic")).toMatch(/Reconecta/);
  });

  it("al conectar se pide instagram_business_manage_insights", () => {
    const u = new URL(instagram.urlConexion("estado", ""));
    expect(u.searchParams.get("scope")!.split(",")).toContain("instagram_business_manage_insights");
  });

  it("un token vencido (190) se lanza como auth", async () => {
    simular(() => json({ error: { message: "Error validating access token", type: "OAuthException", code: 190 } }, 400));
    const e = await estadisticasInstagram(cuenta("instagram", "instagram_business_manage_insights"), ["m1"]).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorRed);
    expect((e as ErrorRed).tipo).toBe("auth");
    expect((e as ErrorRed).message).not.toContain(TOKEN);
  });
});

describe("Facebook: Reels de página", () => {
  it("me gusta y comentarios con summary; vistas con read_insights; compartidos null", async () => {
    const ll = simular((l) => {
      if (l.url.pathname.endsWith("/video_insights")) {
        return json({ data: [{ name: "blue_reels_play_count", period: "lifetime", values: [{ value: 980 }], title: "Reel plays", id: "v1/video_insights/blue_reels_play_count/lifetime" }] });
      }
      return json({ likes: { data: [], summary: { total_count: 77 } }, comments: { data: [], summary: { order: "ranked", total_count: 9, can_comment: true } }, id: "v1" });
    });
    const r = await estadisticasFacebook(cuenta("facebook", "pages_show_list pages_manage_posts pages_read_engagement read_insights"), ["v1"]);
    expect(ll.map((l) => l.url.pathname.replace(/^\/v\d+\.\d+/, ""))).toEqual(["/v1", "/v1/video_insights"]);
    expect(ll[0]!.url.searchParams.get("fields")).toBe("likes.limit(0).summary(true),comments.limit(0).summary(true)");
    expect(ll[1]!.url.searchParams.get("metric")).toBe("blue_reels_play_count");
    expect(r.get("v1")).toEqual({ vistas: 980, meGusta: 77, comentarios: 9, compartidos: null });
  });

  it("páginas conectadas antes (sin read_insights): sin vistas y con aviso de reconectar", async () => {
    const ll = simular(() => json({ likes: { summary: { total_count: 5 } }, comments: { summary: { total_count: 1 } } }));
    const r = await estadisticasFacebook(cuenta("facebook", "pages_show_list pages_manage_posts pages_read_engagement"), ["v1"]);
    expect(ll).toHaveLength(1);
    expect(r.get("v1")).toEqual({ vistas: null, meGusta: 5, comentarios: 1, compartidos: null });
    expect(facebook.permisoEstadisticas!("pages_show_list pages_manage_posts pages_read_engagement")).toMatch(/Reconecta/);
    expect(new URL(facebook.urlConexion("estado", "")).searchParams.get("scope")!.split(",")).toContain("read_insights");
  });

  it("si los insights fallan, igual quedan me gusta y comentarios", async () => {
    simular((l) => (l.url.pathname.endsWith("/video_insights")
      ? json({ error: { message: "(#10) Not enough permission", type: "OAuthException", code: 10 } }, 400)
      : json({ likes: { summary: { total_count: 2 } }, comments: { summary: { total_count: 0 } } })));
    const r = await estadisticasFacebook(cuenta("facebook", "read_insights"), ["v1"]);
    expect(r.get("v1")).toEqual({ vistas: null, meGusta: 2, comentarios: 0, compartidos: null });
  });
});
