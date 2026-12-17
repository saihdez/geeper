import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { manejar, memoriaNueva } from "../buzon/src/manejar.js";
import { almacenEnMemoria, ENTORNO_FALSO, githubFalso } from "../scripts/opiniones/github-falso";
import { leerCola, MAX_ADJUNTO, TAPADO } from "@/lib/opiniones";
import { armarOpinion, BUZON_POR_DEFECTO, direccionBuzon, Entrada, enviar, reintentarPendientes, sincronizarEstados, visible, type DepsEnvio } from "@/lib/opiniones-envio";
import { motivoDeRechazo } from "@/proxy";

const INSTALACION = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const fuentes = { version: async () => "0.1.0", ocultar: [] as string[] };
const AHORA = Date.parse("2026-12-14T12:00:00Z");

/** La app y el relevo de mentira, unidos por un `fetch` al que se le puede cortar la red. */
async function montar() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-envio-"));
  const almacen = almacenEnMemoria();
  const gh = githubFalso(almacen, () => AHORA);
  const memoria = memoriaNueva();
  const estado = { red: true, ahora: AHORA, pedidos: [] as string[] };
  const hacer = (async (url: RequestInfo | URL, init?: RequestInit) => {
    estado.pedidos.push(`${init?.method ?? "GET"} ${String(url)}`);
    if (!estado.red) throw new TypeError("fetch failed");
    return manejar(new Request(String(url), init), { fetch: gh.fetch, env: ENTORNO_FALSO, ahora: () => estado.ahora, memoria });
  }) as typeof fetch;
  const d: DepsEnvio = { fetch: hacer, env: {}, ahora: () => estado.ahora, archivo: path.join(dir, "opiniones.json") };
  const opinion = async (texto = "Quiero subtítulos de colores") => armarOpinion({ tipo: "idea", texto }, { instalacion: INSTALACION }, fuentes);
  return { almacen, estado, d, opinion };
}

beforeEach(() => {
  const g = globalThis as unknown as { __opinionesUltimoFallo?: number };
  g.__opinionesUltimoFallo = undefined;
});

describe("enviar un mensaje", () => {
  it("con conexión llega al buzón y queda «recibida»", async () => {
    const m = await montar();
    const r = await enviar(await m.opinion(), m.d);
    expect(r.estado).toBe("recibida");
    expect(r.id).toMatch(/^1\./);
    expect(m.estado.pedidos).toEqual([`POST ${BUZON_POR_DEFECTO}/api/opinion`]);
    expect(m.almacen.leer()[0]!.title).toBe("[idea] Quiero subtítulos de colores");
    // A la interfaz no le llega ni el identificador del buzón ni la instalación.
    expect(JSON.stringify(visible(r))).not.toMatch(new RegExp(`${INSTALACION}|${r.id!.split(".")[1]}`));
  });

  it("sin conexión queda «pendiente» y no falla", async () => {
    const m = await montar();
    m.estado.red = false;
    const r = await enviar(await m.opinion(), m.d);
    expect(r.estado).toBe("pendiente");
    expect((await leerCola(m.d.archivo)).mensajes).toHaveLength(1);
    expect(m.almacen.leer()).toEqual([]);
  });

  it("conserva el mensaje ante un 404 de Vercel y lo entrega al desplegar el buzón", async () => {
    const m = await montar();
    const sinDespliegue = async () => new Response("DEPLOYMENT_NOT_FOUND", { status: 404 });
    const r = await enviar(await m.opinion(), { ...m.d, fetch: sinDespliegue as typeof fetch });
    expect(r.estado).toBe("pendiente");
    expect(await reintentarPendientes(m.d, true)).toBe(1);
    expect((await leerCola(m.d.archivo)).mensajes).toMatchObject([{ clave: r.clave, estado: "recibida" }]);
    expect(m.almacen.leer()).toHaveLength(1);
  });

  it("al volver la conexión se envía una sola vez, aunque se reintente a la vez", async () => {
    const m = await montar();
    m.estado.red = false;
    await enviar(await m.opinion("uno"), m.d);
    await enviar(await m.opinion("dos"), m.d);
    // Sin red, reintentar no cambia nada (y sólo prueba con el primero).
    expect(await reintentarPendientes(m.d, true)).toBe(0);
    m.estado.red = true;
    const vueltas = await Promise.all([reintentarPendientes(m.d, true), reintentarPendientes(m.d, true), reintentarPendientes(m.d, true)]);
    expect(vueltas.reduce((a, b) => a + b, 0)).toBe(2);
    expect(m.almacen.leer().map((i) => i.title)).toEqual(["[idea] uno", "[idea] dos"]);
    expect((await leerCola(m.d.archivo)).mensajes.map((x) => x.estado)).toEqual(["recibida", "recibida"]);
    expect(await reintentarPendientes(m.d, true)).toBe(0);
    expect(m.almacen.leer()).toHaveLength(2);
  });

  it("lo pendiente se reintenta como mucho una vez por hora", async () => {
    const m = await montar();
    m.estado.red = false;
    await enviar(await m.opinion(), m.d);
    await reintentarPendientes(m.d);
    const antes = m.estado.pedidos.length;
    m.estado.red = true;
    m.estado.ahora += 30 * 60_000;
    expect(await reintentarPendientes(m.d)).toBe(0);
    expect(m.estado.pedidos.length).toBe(antes);
    m.estado.ahora += 31 * 60_000;
    expect(await reintentarPendientes(m.d)).toBe(1);
  });

  it("GEEPER_BUZON=0 no hace ningún pedido: el mensaje queda guardado en la PC", async () => {
    const m = await montar();
    m.d.env = { GEEPER_BUZON: "0" };
    const r = await enviar(await m.opinion(), m.d);
    expect(r.estado).toBe("pendiente");
    expect(await reintentarPendientes(m.d, true)).toBe(0);
    expect(await sincronizarEstados(m.d, true)).toBe(0);
    expect(m.estado.pedidos).toEqual([]);
  });

  it("si el relevo no acepta el mensaje, no se reintenta para siempre", async () => {
    const m = await montar();
    m.d.fetch = (async () => new Response(JSON.stringify({ error: "campo desconocido: x" }), { status: 400 })) as typeof fetch;
    const r = await enviar(await m.opinion(), m.d);
    expect(r.estado).toBe("descartada");
    expect(r.motivo).toMatch(/No se pudo enviar/);
  });

  it("una respuesta enorme del relevo no se lee entera", async () => {
    const m = await montar();
    m.d.fetch = (async () => new Response(JSON.stringify({ id: "x".repeat(200_000) }), { status: 201 })) as typeof fetch;
    expect((await enviar(await m.opinion(), m.d)).estado).toBe("pendiente");
  });

  it("una respuesta rara del relevo no se guarda como recibida", async () => {
    const m = await montar();
    m.d.fetch = (async () => new Response(JSON.stringify({ id: "<script>alert(1)</script>" }), { status: 201 })) as typeof fetch;
    expect((await enviar(await m.opinion(), m.d)).estado).toBe("pendiente");
  });

  it("un voto por idea", async () => {
    const m = await montar();
    const voto = await armarOpinion({ tipo: "voto", texto: "", ref: 41 }, { instalacion: INSTALACION }, fuentes);
    await enviar(voto, m.d);
    await enviar(voto, m.d);
    await enviar(await armarOpinion({ tipo: "voto", texto: "", ref: 42 }, { instalacion: INSTALACION }, fuentes), m.d);
    expect(m.almacen.leer().map((i) => i.title)).toEqual(["[voto] #41", "[voto] #42"]);
    expect((await leerCola(m.d.archivo)).votos).toEqual([41, 42]);
  });
});

describe("saber en qué va cada mensaje", () => {
  it("ve el cambio de estado del buzón, una vez al día, y deja en paz lo cerrado", async () => {
    const m = await montar();
    await enviar(await m.opinion("uno"), m.d);
    await enviar(await m.opinion("dos"), m.d);
    expect(await sincronizarEstados(m.d)).toBe(0); // nada cambió todavía
    const issues = m.almacen.leer();
    issues[0]!.labels = ["tipo:idea", "estado:hecha", "version:0.3.0"];
    issues[0]!.body += "\n<!-- geeper:publico=41 -->";
    // El mismo día no vuelve a preguntar…
    const pedidos = m.estado.pedidos.length;
    expect(await sincronizarEstados(m.d)).toBe(0);
    expect(m.estado.pedidos.length).toBe(pedidos);
    // …al día siguiente sí.
    m.estado.ahora += 25 * 3600_000;
    expect(await sincronizarEstados(m.d)).toBe(1);
    const [uno, dos] = (await leerCola(m.d.archivo)).mensajes;
    expect(uno).toMatchObject({ estado: "hecha", version: "0.3.0", publico: 41 });
    expect(dos!.estado).toBe("recibida");
    // Lo cerrado ya no se pregunta.
    m.estado.ahora += 25 * 3600_000;
    await sincronizarEstados(m.d);
    expect(m.estado.pedidos.at(-1)).not.toContain(encodeURIComponent(uno!.id!));
  });

  it("sin conexión no cambia nada y espera una hora antes de volver a probar", async () => {
    const m = await montar();
    await enviar(await m.opinion(), m.d);
    m.estado.red = false;
    expect(await sincronizarEstados(m.d)).toBe(0);
    m.estado.red = true;
    const pedidos = m.estado.pedidos.length;
    expect(await sincronizarEstados(m.d)).toBe(0);
    expect(m.estado.pedidos.length).toBe(pedidos);
    expect((await leerCola(m.d.archivo)).revisado).toBeUndefined();
  });

  it("una respuesta no puede cambiar mensajes por los que no se preguntó ni meter texto raro", async () => {
    const m = await montar();
    const mio = await enviar(await m.opinion(), m.d);
    m.d.fetch = (async () => new Response(JSON.stringify([
      { id: `9.${"A".repeat(43)}`, estado: "hecha", publico: null, version: null, motivo: null },
      { id: mio.id, estado: "borrada", publico: null, version: null, motivo: null },
      { id: mio.id, estado: "descartada", publico: null, version: null, motivo: "x".repeat(500) },
      "hola",
    ]), { status: 200 })) as typeof fetch;
    expect(await sincronizarEstados(m.d, true)).toBe(0);
    expect((await leerCola(m.d.archivo)).mensajes[0]!.estado).toBe("recibida");
  });
});

describe("la dirección del relevo", () => {
  it("la de siempre, salvo una https de fuera o 127.0.0.1 para probar", () => {
    expect(direccionBuzon({})).toBe(BUZON_POR_DEFECTO);
    expect(direccionBuzon({ GEEPER_BUZON: "0" })).toBeNull();
    expect(direccionBuzon({ GEEPER_BUZON_URL: "http://127.0.0.1:3321" })).toBe("http://127.0.0.1:3321");
    expect(direccionBuzon({ GEEPER_BUZON_URL: "https://otro-buzon.example.com/ruta?x=1" })).toBe("https://otro-buzon.example.com");
    for (const mala of [
      "http://otro-buzon.example.com", "http://localhost:3321", "http://192.168.1.10:3321", "https://192.168.1.10", "https://10.0.0.5", "https://172.20.1.1", "https://169.254.169.254",
      "https://localhost", "https://nas.local", "https://intranet", "https://[::1]", "https://[fd00::1]", "https://127.0.0.1", "https://100.100.1.1", "https://usuario:clave@example.com",
      "ftp://example.com", "file:///etc/passwd", "no es una dirección", "https://127.1",
      "https://localhost.", "https://foo.internal.", "https://metadata.google.internal.", "https://[::7f00:1]", "https://[64:ff9b::7f00:1]", "https://[2001:db8::1]",
      "https://127.0.0.1.nip.io", "https://app-10-0-0-1.sslip.io", "https://198.18.0.1",
    ]) expect(direccionBuzon({ GEEPER_BUZON_URL: mala }), mala).toBe(BUZON_POR_DEFECTO);
  });
});

describe("armar el mensaje en el motor", () => {
  const cola = { instalacion: INSTALACION };
  const trabajo = async () => ({ tipo: "render.entregar", motor: "render", etapa: "Armando /home/ana/geeper-data/boda/v3.mp4", error: "ENOENT: open 'C:\\Users\\Ana\\Videos\\boda.mp4' (ana@ejemplo.com)" });

  it("limpia el texto y el error, y de la pantalla deja sólo el patrón", async () => {
    const o = await armarOpinion({ tipo: "error", texto: "No abre /home/ana/geeper-data/boda-de-lucia/geeper.json", contacto: " ana@ejemplo.com ", pantalla: "/proyectos/cmabc123?x=1", trabajoId: "t1" }, cola, { ...fuentes, trabajo });
    expect(o.texto).toBe(`No abre ${TAPADO}`);
    expect(o.contexto.pantalla).toBe("/proyectos/[id]");
    expect(o.contexto.trabajo).toEqual({ tipo: "render.entregar", motor: "render", etapa: `Armando ${TAPADO}`, error: `ENOENT: open '${TAPADO}' (${TAPADO})` });
    // El contacto lo escribe la persona a propósito: va tal cual.
    expect(o.contacto).toBe("ana@ejemplo.com");
    expect(JSON.stringify(o)).not.toMatch(/boda|cmabc123|Ana\\|\/home/);
  });

  it("un fallo se puede avisar con un toque, sin escribir nada", async () => {
    const o = await armarOpinion({ tipo: "error", texto: "", trabajoId: "t1" }, cola, { ...fuentes, trabajo });
    expect(o.texto).toBe("");
    expect(o.contexto.trabajo?.tipo).toBe("render.entregar");
  });

  it("tapa el nombre de usuario de la PC aunque venga suelto", async () => {
    const o = await armarOpinion({ tipo: "idea", texto: "soy shade y quiero más voces" }, cola, { ...fuentes, ocultar: ["shade"] });
    expect(o.texto).toBe(`soy ${TAPADO} y quiero más voces`);
  });

  it("el archivo adjunto sale limpio, recortado y sin su nombre; con él basta para una idea", async () => {
    const texto = `# Mi plan\nGuardar en /home/ana/geeper-data/boda/v3.mp4 y avisar a ana@ejemplo.com\n${"paso\n".repeat(6000)}`;
    const o = await armarOpinion({ tipo: "idea", texto: "", adjunto: { formato: "md", texto } }, cola, fuentes);
    expect(o.texto).toBe("");
    expect(o.adjunto?.formato).toBe("md");
    expect(o.adjunto!.texto.startsWith(`# Mi plan\nGuardar en ${TAPADO} y avisar a ${TAPADO}`)).toBe(true);
    expect(o.adjunto!.texto.length).toBeLessThanOrEqual(MAX_ADJUNTO);
    expect(visible({ clave: "c", creado: "x", opinion: o, estado: "pendiente" }).adjunto).toBe("md");
    // En un voto o una valoración no viaja.
    const g = await armarOpinion({ tipo: "gusto", texto: "", valoracion: "bien", adjunto: { formato: "md", texto: "x" } }, cola, fuentes);
    expect(g.adjunto).toBeUndefined();
    expect(() => Entrada.parse({ tipo: "idea", adjunto: { formato: "md", texto: "x", nombre: "plan.md" } })).toThrow();
  });

  it("pide lo mínimo con palabras para la persona", async () => {
    await expect(armarOpinion({ tipo: "idea", texto: "   " }, cola, fuentes)).rejects.toThrow(/Escribe tu mensaje/);
    await expect(armarOpinion({ tipo: "error", texto: "" }, cola, fuentes)).rejects.toThrow(/qué pasó/);
    await expect(armarOpinion({ tipo: "error", texto: "", trabajoId: "ya-no-existe" }, cola, { ...fuentes, trabajo: async () => null })).rejects.toThrow(/qué pasó/);
    await expect(armarOpinion({ tipo: "gusto", texto: "" }, cola, fuentes)).rejects.toThrow(/quedó/);
    await expect(armarOpinion({ tipo: "voto", texto: "" }, cola, fuentes)).rejects.toThrow(/idea/);
    expect((await armarOpinion({ tipo: "gusto", texto: "", valoracion: "bien" }, cola, fuentes)).contexto.valoracion).toBe("bien");
  });

  it("el navegador sólo puede mandar lo suyo: nada de contexto ni de instalación", () => {
    expect(Entrada.safeParse({ tipo: "idea", texto: "x", contexto: { version: "9" } }).success).toBe(false);
    expect(Entrada.safeParse({ tipo: "idea", texto: "x", instalacion: INSTALACION }).success).toBe(false);
    expect(Entrada.safeParse({ tipo: "uso", texto: "" }).success).toBe(false);
    expect(Entrada.safeParse({ tipo: "duda", texto: "x", pantalla: "/sistema", web: true }).success).toBe(true);
  });

  it("desde Geeper en la web el modo es «web»", async () => {
    expect((await armarOpinion({ tipo: "idea", texto: "x", web: true }, cola, fuentes)).contexto.modo).toBe("web");
    expect((await armarOpinion({ tipo: "idea", texto: "x" }, cola, fuentes)).contexto.modo).toBe("dev");
  });
});

describe("la ruta pasa por las mismas puertas que las demás", () => {
  it("el proxy rechaza un POST a /api/opiniones desde otra página", () => {
    expect(motivoDeRechazo({ metodo: "POST", host: "localhost:3300", origen: "https://evil.com", sitio: "cross-site" })).toMatch(/otra página/);
    expect(motivoDeRechazo({ metodo: "POST", host: "localhost:3300", origen: "http://localhost:3300", sitio: "same-origin" })).toBeNull();
  });
});
