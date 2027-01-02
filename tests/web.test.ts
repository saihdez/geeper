/** Geeper en la web (docs/WEB.md): rutas, la puerta del motor y las piezas del sitio estático. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claveDelFragmento, pasoTrasEstado } from "@/components/motor-web";
import { autorizado, cabecerasHaciaMotor, cabecerasHaciaWeb, decidir, estadoClave, nuevaClave, olvidarClave } from "@/lib/puerta-web";
import { INSTALADOR_LINUX, INSTALADOR_MAC, INSTALADOR_WINDOWS, MARCADOR, paramsWeb, ruta, sistemaDelNavegador, valorDeRuta } from "@/lib/web";
import { armarServiceWorker, dinamicasDe, manifiesto, pagina404 } from "../scripts/web/piezas";

describe("rutas de la web", () => {
  it("lee el valor real de una página con parte variable", () => {
    expect(valorDeRuta("/geeper/proyectos/abc/", "/proyectos/*", "/geeper")).toBe("abc");
    expect(valorDeRuta("/geeper/proyectos/abc/filmcraft/", "/proyectos/*/filmcraft", "/geeper")).toBe("abc");
    expect(valorDeRuta("/geeper/invitaciones/ana%20y%20luis/", "/invitaciones/*", "/geeper")).toBe("ana y luis");
    expect(valorDeRuta("/geeper/proyectos/abc/filmcraft/", "/proyectos/*", "/geeper")).toBeNull();
    expect(valorDeRuta(`/geeper/proyectos/${MARCADOR}/`, "/proyectos/*", "/geeper")).toBeNull();
    expect(valorDeRuta("/geeper/proyectos/%E0%A4%A/", "/proyectos/*", "/geeper")).toBeNull();
  });
  it("en la PC nada cambia: sin prefijo ni páginas por adelantado", async () => {
    expect(ruta("/api/x")).toBe("/api/x");
    // Una función, aunque devuelva [], vuelve estática la página y en producción responde 500.
    expect(paramsWeb("id")).toBeUndefined();
    expect(await paramsWeb("id", true)!()).toEqual([{ id: MARCADOR }]);
  });
});

describe("puerta del motor", () => {
  const o = { puerto: 3301, origen: "https://geeper.vercel.app", hashClave: null as string | null };
  const pedido = (x: Partial<Parameters<typeof decidir>[0]> = {}) => ({ metodo: "GET", ruta: "/api/media", host: "127.0.0.1:3301", origen: o.origen, autorizacion: undefined, ...x });
  let datos: string;
  beforeEach(() => {
    datos = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-puerta-"));
    process.env.GEEPER_DATA = datos;
  });
  afterEach(() => {
    delete process.env.GEEPER_DATA;
    fs.rmSync(datos, { recursive: true, force: true });
  });

  it("la clave se guarda sólo como hash, vale una a la vez y se puede olvidar", () => {
    expect(estadoClave().vinculada).toBe(false);
    const c1 = nuevaClave();
    const guardado = fs.readFileSync(path.join(datos, "web-clave.json"), "utf8");
    expect(guardado).not.toContain(c1);
    const hash = (JSON.parse(guardado) as { hash: string }).hash;
    expect(autorizado(`Bearer ${c1}`, hash)).toBe(true);
    expect(autorizado(`Bearer ${c1}x`, hash)).toBe(false);
    expect(autorizado(c1, hash)).toBe(false);
    const c2 = nuevaClave();
    const hash2 = (JSON.parse(fs.readFileSync(path.join(datos, "web-clave.json"), "utf8")) as { hash: string }).hash;
    expect(autorizado(`Bearer ${c1}`, hash2)).toBe(false);
    expect(autorizado(`Bearer ${c2}`, hash2)).toBe(true);
    olvidarClave();
    expect(estadoClave().vinculada).toBe(false);
  });

  it("sólo la web, con su clave, por localhost, y sólo /api y /craft", () => {
    const clave = nuevaClave();
    const hashClave = (JSON.parse(fs.readFileSync(path.join(datos, "web-clave.json"), "utf8")) as { hash: string }).hash;
    const con = { ...o, hashClave };
    const auth = `Bearer ${clave}`;
    expect(decidir(pedido({ autorizacion: auth }), con).tipo).toBe("pasar");
    expect(decidir(pedido({ autorizacion: auth, ruta: "/craft/photocraft/index.html" }), con).tipo).toBe("pasar");
    expect(decidir(pedido({ autorizacion: auth, ruta: "/puerta/estado" }), con).tipo).toBe("estado");
    // «Cuéntanos» también sirve desde la web: su ruta pasa como las demás de /api.
    expect(decidir(pedido({ autorizacion: auth, metodo: "POST", ruta: "/api/opiniones" }), con).tipo).toBe("pasar");
    expect(decidir(pedido({ autorizacion: auth, ruta: "/api/opiniones/ideas" }), con).tipo).toBe("pasar");
    expect(decidir(pedido(), con)).toMatchObject({ status: 401 });
    expect(decidir(pedido({ origen: "https://otro.com", autorizacion: auth }), con)).toMatchObject({ status: 403 });
    expect(decidir(pedido({ origen: undefined, autorizacion: auth }), con)).toMatchObject({ status: 403 });
    expect(decidir(pedido({ host: "geeper.atacante.com:3301", autorizacion: auth }), con)).toMatchObject({ status: 403 });
    expect(decidir(pedido({ autorizacion: auth, ruta: "/api/web" }), con)).toMatchObject({ status: 403 });
    // ShadyAI «Esta PC» trabaja en toda la computadora: nunca desde la web.
    for (const r of ["/api/shady/pc/tareas", "/API/Shady/PC/tareas"]) expect(decidir(pedido({ autorizacion: auth, metodo: "POST", ruta: r }), con)).toMatchObject({ status: 403 });
    expect(decidir(pedido({ autorizacion: auth, metodo: "POST", ruta: "/api/shady/tareas" }), con).tipo).toBe("pasar");
    expect(decidir(pedido({ autorizacion: auth, ruta: "/sistema" }), con)).toMatchObject({ status: 404 });
    for (const r of ["/api/../sistema", "/craft/%2e%2e/x", "/api//x", "/api/a%2Fb", "/craft/..\\x"]) expect(decidir(pedido({ autorizacion: auth, ruta: r }), con)).toMatchObject({ status: 400 });
    // El preflight no lleva la clave; sí el origen exacto.
    expect(decidir(pedido({ metodo: "OPTIONS" }), con).tipo).toBe("preflight");
    expect(decidir(pedido({ metodo: "OPTIONS", origen: "https://otro.com" }), con)).toMatchObject({ status: 403 });
  });

  it("/abrir lleva a una página del motor, nunca a otro sitio", () => {
    const abrir = (r: string) => decidir(pedido({ origen: undefined, ruta: `/abrir?ruta=${encodeURIComponent(r)}` }), o);
    expect(abrir("/sistema/web/")).toEqual({ tipo: "abrir", destino: "/sistema/web/" });
    expect(abrir("/api/cuentas/conectar/youtube?cuenta=a1")).toEqual({ tipo: "abrir", destino: "/api/cuentas/conectar/youtube?cuenta=a1" });
    for (const malo of ["//malo.com", "https://malo.com", "javascript:alert(1)", "/\\malo.com", "/api/proyectos/x/borrar", "/sistema", "/api/cuentas/conectar/youtube?cuenta=a&x=1"]) expect(abrir(malo)).toMatchObject({ status: 400 });
    // Con Origin es una página pidiendo, no una persona abriendo un enlace.
    expect(decidir(pedido({ ruta: "/abrir?ruta=%2Fsistema" }), o)).toMatchObject({ status: 401 });
  });

  it("al motor no le llegan la clave ni las marcas de otro sitio", () => {
    const h = cabecerasHaciaMotor({ host: "127.0.0.1:3301", origin: "https://geeper.vercel.app", authorization: "Bearer x", cookie: "a=b", "sec-fetch-site": "cross-site", "content-type": "application/json", range: "bytes=0-" }, "127.0.0.1:3300");
    expect(h).toEqual({ host: "127.0.0.1:3300", "content-type": "application/json", range: "bytes=0-" });
    expect(cabecerasHaciaMotor({ te: "trailers", trailer: "x", "transfer-encoding": "chunked", "content-length": "5" }, "m")).toEqual({ host: "m", "content-length": "5" });
    expect(cabecerasHaciaWeb({ "set-cookie": ["a=b"], connection: "keep-alive", "transfer-encoding": "chunked", "access-control-allow-origin": "*", "content-type": "video/mp4", "content-range": "bytes 0-9/10" })).toEqual({ "content-type": "video/mp4", "content-range": "bytes 0-9/10" });
  });
});

describe("piezas del sitio", () => {
  const lista = ["/index.html", "/proyectos/_/index.html", "/proyectos/_/filmcraft/index.html", "/juegos/_/index.html", "/juegos/consola/_/index.html", "/juegos/consola/index.html"];
  it("encuentra las páginas con parte variable, las más largas primero", () => {
    expect(dinamicasDe(lista)).toEqual(["/juegos/consola/", "/proyectos/", "/juegos/"]);
  });
  it("arma el service worker sin dejar marcas sin rellenar", () => {
    const sw = armarServiceWorker(fs.readFileSync(path.join(__dirname, "..", "web", "sw.js"), "utf8"), { base: "/geeper", version: "abc", archivos: lista, dinamicas: dinamicasDe(lista) });
    expect(sw).not.toMatch(/__(BASE|VERSION|ARCHIVOS|DINAMICAS)__/);
    expect(sw).toContain('const BASE = "/geeper";');
    expect(sw).toContain('"/juegos/consola/"');
    // Lo del motor nunca va a la caché del navegador.
    expect(sw).not.toMatch(/cache\.put\([^)]*api/i);
    expect(() => armarServiceWorker("sin marcas", { base: "/", version: "x", archivos: [], dinamicas: [] })).toThrow();
  });
  it("404.html lleva las direcciones profundas a la app; el manifiesto se instala en su ruta", () => {
    const html = pagina404("/geeper");
    expect(html).toContain('location.replace(b+"/?ir="');
    expect(manifiesto("/geeper")).toMatchObject({ start_url: "/geeper/", scope: "/geeper/", display: "standalone" });
  });
});

describe("la web con el motor", () => {
  it("decide qué mostrar según la puerta", () => {
    expect(pasoTrasEstado({ ok: true, status: 200 })).toBe("listo");
    expect(pasoTrasEstado({ ok: false, status: 401 })).toBe("clave-vieja");
    expect(pasoTrasEstado({ ok: false, status: 502 })).toBe("sin-motor");
    expect(pasoTrasEstado("sin-respuesta")).toBe("sin-motor");
  });
  it("toma la clave del fragmento que deja el motor", () => {
    const c = "a".repeat(43);
    expect(claveDelFragmento(`#vincular=${c}`)).toBe(c);
    expect(claveDelFragmento("#otra=1")).toBeNull();
    expect(claveDelFragmento("#vincular=<script>")).toBeNull();
  });
});

describe("instaladores en la web", () => {
  it("reconoce Windows y Mac por lo que dice el navegador", () => {
    expect(sistemaDelNavegador("Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140")).toBe("windows");
    expect(sistemaDelNavegador("Windows", "")).toBe("windows");
    expect(sistemaDelNavegador("MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("mac");
    expect(sistemaDelNavegador("macOS", "")).toBe("mac");
    expect(sistemaDelNavegador("iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("otro");
    expect(sistemaDelNavegador("Linux armv8l", "Mozilla/5.0 (Linux; Android 15)")).toBe("otro");
    expect(sistemaDelNavegador("Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
  });
  it("los instaladores tienen el nombre fijo que sube el CI", () => {
    const flujo = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "escritorio.yml"), "utf8");
    for (const url of [INSTALADOR_WINDOWS, INSTALADOR_MAC, INSTALADOR_LINUX]) expect(flujo).toContain(path.basename(url));
  });
});

describe("funciones de Vercel (api/)", () => {
  const API = path.join(__dirname, "..", "api");
  const ts = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? ts(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));

  it("son ESM: Vercel las carga como módulos y no como CommonJS", () => {
    expect(JSON.parse(fs.readFileSync(path.join(API, "package.json"), "utf8")).type).toBe("module");
  });

  it("sólo importan dentro de api/ y con .js (si no, fallan al cargar en Vercel)", () => {
    for (const archivo of ts(API)) {
      for (const [, ruta = ""] of fs.readFileSync(archivo, "utf8").matchAll(/from\s+"(\.[^"]+)"/g)) {
        expect(ruta, `${path.relative(API, archivo)} → ${ruta}`).toMatch(/\.js$/);
        expect(path.resolve(path.dirname(archivo), ruta).startsWith(API + path.sep), `${path.relative(API, archivo)} → ${ruta}`).toBe(true);
      }
    }
  });
});
