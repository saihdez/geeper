/** «Computadoras»: lo puro (firma, código, a quién se le manda) y lo que se lee de Tailscale. */
import { describe, expect, it } from "vitest";
import { cabecerasFirma, CODIGO_VALE_MS, debeEntrar, elegirPc, MARGEN_RELOJ_MS, MAX_INTENTOS_CODIGO, porQueNo, probarCodigo, revisarFirma, RutaAjena, sha256, Vistos, type Ficha } from "@/lib/pcs";
import { leerEstado, queHayEn } from "@/lib/tailscale";
import { firmadoPorTailscale, instaladorPara } from "@/servicios/pcs/conectar";
import { archivoAutostart } from "../escritorio/reglas";

const AHORA = 1_800_000_000_000;
const CLAVE = "k".repeat(43);

describe("firma de los pedidos", () => {
  const pedido = { metodo: "GET", ruta: "/pcs/v1/ficha", de: "pc-a", para: "pc-b", hora: AHORA, nonce: "n".repeat(20), cuerpo: sha256("") };
  const revisar = (h: Record<string, string>, op: object = {}) => revisarFirma(h, { metodo: "GET", ruta: "/pcs/v1/ficha", yo: "pc-b", clave: CLAVE, ahora: AHORA, vistos: new Vistos(), ...op });

  it("pasa el pedido bien firmado", () => {
    expect(revisar(cabecerasFirma(CLAVE, pedido))).toEqual({ de: "pc-a", nonce: pedido.nonce, cuerpo: pedido.cuerpo });
  });
  it("no pasa con otra clave, otra ruta, otro método, para otra PC o sin firma", () => {
    const bien = cabecerasFirma(CLAVE, pedido);
    expect(revisar(cabecerasFirma("x".repeat(43), pedido))).toEqual({ motivo: "firma" });
    expect(revisar(bien, { ruta: "/pcs/v1/trabajos" })).toEqual({ motivo: "firma" });
    expect(revisar(bien, { metodo: "DELETE" })).toEqual({ motivo: "firma" });
    expect(revisar(bien, { yo: "pc-c" })).toEqual({ motivo: "firma" });
    expect(revisar({ ...bien, "x-geeper-cuerpo": sha256("otro") })).toEqual({ motivo: "firma" });
    expect(revisar({})).toEqual({ motivo: "firma" });
  });
  it("no acepta el mismo pedido dos veces ni uno viejo", () => {
    const vistos = new Vistos();
    const h = cabecerasFirma(CLAVE, pedido);
    expect(revisar(h, { vistos })).toHaveProperty("de");
    expect(revisar(h, { vistos })).toEqual({ motivo: "firma" });
    expect(revisar(h, { ahora: AHORA + MARGEN_RELOJ_MS + 1 })).toEqual({ motivo: "hora" });
  });
});

describe("código para unirse", () => {
  const g = { hash: sha256("012345"), vence: AHORA + CODIGO_VALE_MS, intentos: 0 };
  it("sirve una vez, con espacios o sin ellos", () => {
    expect(probarCodigo(g, "012 345", AHORA)).toEqual({ vale: true, queda: null });
  });
  it("se gasta tras varios errores y vence", () => {
    let q: typeof g | null = g;
    for (let i = 0; i < MAX_INTENTOS_CODIGO; i++) q = probarCodigo(q, "999999", AHORA).queda;
    expect(q).toBeNull();
    expect(probarCodigo(q, "012345", AHORA).vale).toBe(false);
    expect(probarCodigo(g, "012345", g.vence + 1).vale).toBe(false);
  });
});

it("una ruta de otra PC no puede salirse de su carpeta", () => {
  for (const r of ["assets/a.mp4", "renders/v1-x/hoja.jpg", "assets/mi voz.wav"]) expect(RutaAjena.safeParse(r).success, r).toBe(true);
  for (const r of ["../a", "assets/../../a", "/etc/passwd", "C:/a", "a\\..\\b", "a//b", "./a", "", "a\0b"]) expect(RutaAjena.safeParse(r).success, r).toBe(false);
});

describe("a qué computadora se le manda", () => {
  const ficha = (id: string, mas: Partial<Ficha> = {}): { ficha: Ficha } => ({
    ficha: { id, nombre: id, motor: "m1", sistema: "linux", nucleos: 8, memoria: 32e9, tarjeta: null, discoLibre: 100e9, ayuda: true, ocupada: false, puede: ["render.entregar"], ...mas },
  });
  const elegir = (...pcs: { ficha: Ficha }[]) => elegirPc(pcs, "render.entregar", "m1")?.ficha.id ?? null;

  it("la más fuerte de las que pueden", () => {
    const nvidia = { nombre: "RTX", nvidia: true };
    expect(elegir(ficha("a"), ficha("b", { tarjeta: nvidia }), ficha("c", { nucleos: 12 }))).toBe("b");
    expect(elegir(ficha("a"), ficha("b", { tarjeta: nvidia, ocupada: true }), ficha("c", { nucleos: 12 }))).toBe("c");
  });
  it("ninguna si no hay quien pueda", () => {
    expect(elegir()).toBeNull();
    expect(elegir(ficha("a", { ayuda: false }), ficha("b", { motor: "m2" }), ficha("c", { discoLibre: 1e9 }), ficha("d", { puede: [] }))).toBeNull();
  });
  it("dice por qué no", () => {
    const de = (mas: Partial<Ficha>) => porQueNo(ficha("a", mas).ficha, "render.entregar", "m1");
    expect([de({}), de({ ayuda: false }), de({ motor: "m2" }), de({ ocupada: true }), de({ discoLibre: 1 }), de({ puede: [] })]).toEqual([null, "no-ayuda", "otra-version", "ocupada", "sin-espacio", "no-puede"]);
  });
});

describe("Tailscale", () => {
  const yo = { HostName: "Mac", DNSName: "mac.red.ts.net.", TailscaleIPs: ["100.1.1.1", "fd7a::1"], Online: true, OS: "macOS" };
  it("lee esta PC y las otras, sin teléfonos", () => {
    const s = JSON.stringify({ BackendState: "Running", Self: yo, Peer: {
      a: { HostName: "PC", DNSName: "PC.red.ts.net.", TailscaleIPs: ["100.1.1.2"], OS: "windows", Online: false },
      b: { HostName: "iPhone", DNSName: "iphone.red.ts.net.", TailscaleIPs: ["100.1.1.3"], OS: "iOS", Online: true },
    } });
    const e = leerEstado(`${s}\n# aviso`);
    expect(e.estado).toBe("listo");
    expect(e.yo?.ip).toBe("100.1.1.1");
    expect(e.otras).toEqual([{ nombre: "PC", dns: "pc.red.ts.net", ip: "100.1.1.2", enLinea: false, mia: false }]);
  });
  it("sabe cuáles son de la misma cuenta: ni compartidas, ni con etiqueta, ni de otra persona", () => {
    const nodo = (n: string, mas: object) => ({ HostName: n, DNSName: `${n}.red.ts.net.`, OS: "windows", TailscaleIPs: ["100.1.1.9"], Online: true, UserID: 7, ...mas });
    const con = (self: object) => leerEstado(JSON.stringify({ BackendState: "Running", Self: nodo("yo", self), Peer: { a: nodo("mia", {}), b: nodo("ajena", { UserID: 8 }), c: nodo("servidor", { Tags: ["tag:x"] }) } })).otras.filter((o) => o.mia).map((o) => o.nombre);
    expect(con({})).toEqual(["mia"]);
    expect(con({ UserID: undefined })).toEqual([]);
    expect(con({ Tags: ["tag:x"] })).toEqual([]);
  });
  it("sin sesión o sin respuesta, no está conectado", () => {
    expect(leerEstado(JSON.stringify({ BackendState: "NeedsLogin", Self: yo })).estado).toBe("sin-conectar");
    expect(leerEstado("").estado).toBe("sin-conectar");
  });
  it("no pisa un puerto que publica otra cosa", () => {
    const serve = (proxy: string) => JSON.stringify({ TCP: { 3302: { HTTP: true } }, Web: { "mac.red.ts.net:3302": { Handlers: { "/": { Proxy: proxy } } } } });
    expect(queHayEn("{}", 3302, "http://127.0.0.1:3302")).toBe("libre");
    expect(queHayEn(serve("http://127.0.0.1:3302"), 3302, "http://127.0.0.1:3302")).toBe("nuestro");
    expect(queHayEn(serve("http://127.0.0.1:9000"), 3302, "http://127.0.0.1:3302")).toBe("ocupado");
    expect(queHayEn(JSON.stringify({ TCP: { 3302: { TCPForward: "x" } } }), 3302, "http://127.0.0.1:3302")).toBe("ocupado");
  });
});

it("dos PC solas de la misma cuenta eligen lo mismo: entra una sola", () => {
  expect([debeEntrar("a", { id: "b", sola: true }), debeEntrar("b", { id: "a", sola: true })]).toEqual([false, true]);
  // Con un equipo ya hecho, entra la que está sola, sea cual sea su id.
  expect(debeEntrar("a", { id: "b", sola: false })).toBe(true);
});

describe("instalar Tailscale", () => {
  it("elige el instalador oficial de cada equipo, y nada con una ruta rara", () => {
    const lista = { MSIs: { amd64: "tailscale-setup-1.106.6-amd64.msi", arm64: "tailscale-setup-1.106.6-arm64.msi" }, MacZips: { "universal-package": "Tailscale-1.106.7-macos.pkg" } };
    expect(instaladorPara("windows", "x64", lista)).toBe("tailscale-setup-1.106.6-amd64.msi");
    expect(instaladorPara("wsl", "arm64", lista)).toBe("tailscale-setup-1.106.6-arm64.msi");
    expect(instaladorPara("mac", "arm64", lista)).toBe("Tailscale-1.106.7-macos.pkg");
    expect(instaladorPara("windows", "x64", { MSIs: { amd64: "../../otro/x.msi" } })).toBeNull();
    expect(instaladorPara("mac", "arm64", null)).toBeNull();
  });
  it("en Mac sólo vale la firma de Tailscale Inc.", () => {
    const firma = (n: string) => `   Certificate Chain:\n    1. ${n}\n       Expires: 2028\n    2. Developer ID Certification Authority\n`;
    expect(firmadoPorTailscale(firma("Developer ID Installer: Tailscale Inc. (W5364U7YZB)"))).toBe(true);
    expect(firmadoPorTailscale(firma("Developer ID Installer: Otra (ABCDE12345)"))).toBe(false);
    expect(firmadoPorTailscale(firma("Developer ID Installer: Tailscale Inc. (ABCDE12345)"))).toBe(false);
  });
});

it("en Linux, el arranque aguanta rutas con espacios y signos", () => {
  expect(archivoAutostart("/home/ana/Mis apps/Geeper 100%.AppImage", "--al-encender")).toContain('Exec="/home/ana/Mis apps/Geeper 100%%.AppImage" --al-encender\n');
});
