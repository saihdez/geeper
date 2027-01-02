/** hacerMano: fija, sin red ni base real, a qué ruta llama cada mano y qué le contesta a la persona. */
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Llamada { ruta: string; url: string; params: Record<string, string>; cuerpo: unknown }

const h = vi.hoisted(() => {
  const llamadas: { ruta: string; url: string; params: Record<string, string>; cuerpo: unknown }[] = [];
  const estado = {
    fallan: new Set<string>(),
    sinIdeas: false,
    proyecto: { nombre: "Mi video" } as { nombre: string } | null,
    renderOk: { id: "r1" } as { id: string } | null,
    video: { pistas: [], assets: {} } as object,
    cuenta: { id: "cu1" } as { id: string } | null,
    cuentas: [{ id: "cu1", red: "youtube", alias: "Canal", usuario: "@canal" }] as { id: string; red: string; alias: string | null; usuario: string }[],
  };
  const RESPUESTAS: Record<string, unknown> = {
    conversacion: { tema: "barbería", buscan: [{ texto: "cómo abrir una barbería" }, { texto: "barbería para niños" }], preguntan: [] },
    estudio: { trabajo: "imagen-1" },
    proyectos: { proyectos: [{ id: "nuevo1" }] },
    traducir: { proyecto: { id: "tr1", nombre: "Hecho" } },
    ideas: { ideas: ["uno", "dos"] },
    replicar: { id: "w1" },
    sonidosSolos: { puestos: 4 },
    webs: { id: "w2" },
    anuncios: { campana: { id: "ca1" } },
    juegos: { juego: "j1" },
    clientes: { encontrados: 9, sumados: 4 },
    biblioteca: { imagen: { token: "tok" } },
    invitaciones: { slug: "inv1", avisos: ["revisa la fecha"] },
  };
  const aPlano = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `File:${v.name}`]));
  const fake = (nombre: string) => async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    const cuerpo = (req.headers.get("content-type") ?? "").includes("json") ? await req.json() : aPlano(await req.formData());
    llamadas.push({ ruta: nombre, url: new URL(req.url).pathname, params: await ctx.params, cuerpo });
    if (estado.fallan.has(nombre)) return Response.json({ error: `falla ${nombre}` }, { status: 400 });
    if (nombre === "ideas" && estado.sinIdeas) return Response.json({ ideas: [] });
    return Response.json(RESPUESTAS[nombre] ?? {});
  };
  return { llamadas, estado, fake };
});

vi.mock("@/app/api/anuncios/route", () => ({ POST: h.fake("anuncios") }));
vi.mock("@/app/api/que-funciona/route", () => ({ POST: h.fake("que-funciona") }));
vi.mock("@/app/api/conversacion/route", () => ({ POST: h.fake("conversacion") }));
vi.mock("@/app/api/clientes/route", () => ({ POST: h.fake("clientes") }));
vi.mock("@/app/api/diagnostico/route", () => ({ POST: h.fake("diagnostico") }));
vi.mock("@/app/api/audio/route", () => ({ POST: h.fake("audio") }));
vi.mock("@/app/api/avatares/route", () => ({ POST: h.fake("avatares") }));
vi.mock("@/app/api/biblioteca/route", () => ({ POST: h.fake("biblioteca") }));
vi.mock("@/app/api/escenas-3d/route", () => ({ POST: h.fake("escenas3d") }));
vi.mock("@/app/api/estudio/route", () => ({ POST: h.fake("estudio") }));
vi.mock("@/app/api/invitaciones/route", () => ({ POST: h.fake("invitaciones") }));
vi.mock("@/app/api/negocios/route", () => ({ POST: h.fake("negocios") }));
vi.mock("@/app/api/plantillas/route", () => ({ POST: h.fake("plantillas") }));
vi.mock("@/app/api/tableros/route", () => ({ POST: h.fake("tableros") }));
vi.mock("@/app/api/voces/clonar/route", () => ({ POST: h.fake("clonar") }));
vi.mock("@/app/api/voces/disenar/route", () => ({ POST: h.fake("disenar") }));
vi.mock("@/app/api/clips/momentos/route", () => ({ POST: h.fake("momentos") }));
vi.mock("@/app/api/ideas-tema/route", () => ({ POST: h.fake("ideas") }));
vi.mock("@/app/api/juegos/route", () => ({ POST: h.fake("juegos") }));
vi.mock("@/app/api/media/[app]/route", () => ({ POST: h.fake("instalarWeb") }));
vi.mock("@/app/api/media/[app]/escritorio/route", () => ({ POST: h.fake("escritorio") }));
vi.mock("@/app/api/proyectos/[id]/efecto/route", () => ({ POST: h.fake("efecto") }));
vi.mock("@/app/api/proyectos/[id]/sonidos-solos/route", () => ({ POST: h.fake("sonidosSolos") }));
vi.mock("@/app/api/proyectos/[id]/musica-ia/route", () => ({ POST: h.fake("musicaIa") }));
vi.mock("@/servicios/publicar-render", () => ({
  publicarRender: async (id: string, cuerpo: unknown) => {
    h.llamadas.push({ ruta: "publicar", url: `/api/proyectos/${id}/publicar`, params: { id }, cuerpo });
  },
}));
vi.mock("@/app/api/proyectos/[id]/render/route", () => ({ POST: h.fake("render") }));
vi.mock("@/app/api/proyectos/[id]/traducir/route", () => ({ POST: h.fake("traducir") }));
vi.mock("@/app/api/proyectos/[id]/voz/route", () => ({ POST: h.fake("voz") }));
vi.mock("@/app/api/proyectos/route", () => ({ POST: h.fake("proyectos") }));
vi.mock("@/app/api/foto-video/route", () => ({ POST: h.fake("foto-video") }));
vi.mock("@/app/api/one-shot/route", () => ({ POST: h.fake("one-shot") }));
vi.mock("@/app/api/video-modelo/route", () => ({ POST: h.fake("video-modelo") }));
vi.mock("@/app/api/webs/route", () => ({ POST: h.fake("webs") }));
vi.mock("@/app/api/webs/replicar/route", () => ({ POST: h.fake("replicar") }));
vi.mock("@/lib/db", () => ({
  db: {
    cuenta: { findMany: async () => h.estado.cuenta ? h.estado.cuentas : [], findFirst: async () => h.estado.cuenta },
    proyecto: { findUnique: async () => h.estado.proyecto },
    render: { findFirst: async () => h.estado.renderOk },
  },
}));
vi.mock("@/lib/render", () => ({ versionDeProyecto: async () => ({ p: h.estado.video }) }));
vi.mock("@/app/api/proyectos/[id]/medios-libres/route", () => ({ POST: h.fake("mediosLibres") }));
vi.mock("@/lib/estilo-negocio", () => ({ slugEnUso: async () => null }));
vi.mock("@/lib/voces", () => ({ listarGuardadas: async () => [{ id: "v1", nombre: "Ana", idioma: "es", tarjeta: false }], vozInstalada: () => true }));
vi.mock("@/servicios/redes/puente", () => ({ cargarAppsPuente: async () => undefined }));
vi.mock("@/servicios/redes/config", () => ({ disponible: (r: string) => (r === "youtube" ? "propia" : null) }));
vi.mock("@/servicios/escenas3d", () => ({
  interpretarDescripcion: async (d: string) => ({ descripcion: d }),
  Pedido3d: { parse: (x: unknown) => ({ ...(x as object), validado: true }) },
}));

const { hacerMano, revisarEnvio } = await import("@/app/api/asistente/manos-servidor");

const archivo = (nombre: string) => new File(["x"], nombre);

beforeEach(() => {
  h.llamadas.length = 0;
  h.estado.fallan.clear();
  h.estado.sinIdeas = false;
  h.estado.proyecto = { nombre: "Mi video" };
  h.estado.video = { pistas: [], assets: {} };
  h.estado.renderOk = { id: "r1" };
  h.estado.cuenta = { id: "cu1" };
  // Las capturas de invitaciones usan una zona fija, independientemente de la PC del agente.
  const opciones = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...opciones, timeZone: "America/Costa_Rica" });
  let n = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation(() => `uuid-${++n}` as `${string}-${string}-${string}-${string}-${string}`);
});

/** Hace la mano y devuelve lo que contestó y a qué rutas llamó, para compararlo entero. */
async function hacer(id: string, datos: Record<string, string>, proyecto: string | null = null, archivos: Record<string, File> = {}) {
  if (id === "video.publicar" && proyecto) {
    datos = { ...datos, red: "cu1" };
    datos.confirmacion = (await revisarEnvio(datos, proyecto)).confirmacion;
  }
  const resultado = await hacerMano(id, datos, proyecto, archivos);
  return { resultado, llamadas: h.llamadas.map((l: Llamada) => ({ ...l })) };
}

describe("hacerMano: cada mano llama a su ruta y contesta con palabras simples", () => {
  const CASOS: [string, Record<string, string>, string | null, Record<string, File>?][] = [
    ["video.crear", { tema: "perros" }, null],
    ["video.crear", { tema: "gatos", formato: "16:9" }, null],
    ["video.armar", {}, "p1"],
    ["video.traducir", { idioma: "en" }, "p1"],
    ["video.musica", { animo: "calm", descripcion: "con guitarra" }, "p1"],
    ["video.voz", {}, "p1"],
    ["video.publicar", { red: "youtube" }, "p1"],
    ["video.publicar", { red: "youtube", privacidad: "privado" }, "p1"],
    ["clips.buscar", { enlace: "https://youtu.be/x" }, null],
    ["ideas.video", { tema: "cocina" }, null],
    ["web.desdeOtra", { enlace: "https://ejemplo.com" }, null],
    ["web.desdeOtra", { enlace: "https://ejemplo.com", propia: "si", nombre: "Mi negocio" }, null],
    ["web.crear", { nombre: "Taller" }, null],
    ["web.crear", { nombre: "Taller", descripcion: "arreglo bicis", objetivo: "llamen" }, null],
    ["campana.crear", { nombre: "Verano" }, null],
    ["juego.crear", { descripcion: "saltas y esquivas" }, null],
    ["app.instalar", { app: "artcraft" }, null],
    ["app.abrir", { app: "artcraft" }, null],
    ["avatar.crear", { descripcion: "joven con gorra" }, null],
    ["avatar.crear", { descripcion: "joven", estilo: "no-existe", fondo: "tampoco" }, null],
    ["avatar.crear", { descripcion: "joven", foto: "f.png", consiento: "si" }, null, { foto: archivo("f.png") }],
    ["escena3d.crear", { descripcion: "un cubo rojo" }, null],
    ["escena3d.crear", { descripcion: "mi logo", archivo: "logo.png" }, null, { archivo: archivo("logo.png") }],
    ["invitacion.crear", { tipo: "boda", nombres: "Ana y Luis", fecha: "2027-05-01", hora: "18:30", lugar: "Salón", whatsapp: "+5215555555555" }, null],
    ["invitacion.crear", { tipo: "xv", nombres: "Sofía", fecha: "2027-05-01", hora: "18:30", lugar: "Salón", direccion: "Calle 1", whatsapp: "+5215555555555", mensaje: "Ven", foto: "f.png" }, null, { foto: archivo("f.png") }],
    ["voz.clonar", { nombre: "Mi voz", audio: "a.wav", consiento: "si" }, null, { audio: archivo("a.wav") }],
    ["voz.clonar", { nombre: "Mi voz", audio: "a.wav", consiento: "si", idioma: "en" }, null, { audio: archivo("a.wav") }],
    ["voz.disenar", { descripcion: "grave y calmada" }, null],
    ["audio.musica", { animo: "upbeat" }, null],
    ["audio.musica", { animo: "upbeat", descripcion: "fiesta", letra: "la la", segundos: "30" }, null],
    ["audio.voz", { texto: "Hola" }, null],
    ["audio.voz", { texto: "Hola", voz: "v1" }, null],
    ["imagen.crear", { prompt: "un gato" }, null],
    ["imagen.crear", { prompt: "un gato", formato: "vertical", cantidad: "3" }, null],
    ["imagen.fondo", { imagen: "i.png" }, null, { imagen: archivo("i.png") }],
    ["imagen.angulo", { imagen: "i.png", lado: "perfil", detalle: "de día" }, null, { imagen: archivo("i.png") }],
    ["imagen.angulo", { imagen: "i.png", lado: "abajo" }, null, { imagen: archivo("i.png") }],
    ["imagen.accion", { imagen: "i.png", accion: "tarjeta", texto: "Feliz día" }, null, { imagen: archivo("i.png") }],
    ["imagen.accion", { imagen: "i.png", accion: "ampliar:9:16" }, null, { imagen: archivo("i.png") }],
    ["cuenta.conectar", { red: "youtube" }, null],
    ["tablero.crear", { nombre: "Ideas" }, null],
    ["estilo.crear", { nombre: "Mío" }, null],
    ["estilo.crear", { nombre: "Mío", color: "#E4572E" }, null],
    ["estilo.crear", { nombre: "Mío", color: "rojo" }, null],
    ["negocio.crear", { nombre: "Taller", enlace: "https://taller.mx" }, null],
    ["negocio.crear", { nombre: "Taller", enlace: "https://taller.mx", ciudad: "Puebla" }, null],
    ["app.pedir", { app: "artcraft", pedido: "dibuja un perro" }, null],
    ["programa.pedir", { pedido: "abre la calculadora" }, null],
    ["shady.pedir", { pedido: "revisa el repo" }, null],
    ["imagen.a3d", { imagen: "i.png" }, null, { imagen: archivo("i.png") }],
    ["modelo.crear", { genero: "hombre" }, null],
    ["oneshot.crear", { imagen: "un faro", movimiento: "la cámara avanza", animo: "calm" }, null],
    ["oneshot.crear", { imagen: "un faro", movimiento: "la cámara avanza", duracion: "30" }, null],
    ["pagina.revisar", { enlace: "https://ejemplo.com" }, null],
    ["clientes.buscar", { giro: "belleza", zona: "Heredia, Costa Rica" }, null],
    ["gente.pregunta", { tema: "barbería" }, null],
    ["cuenta.seguir", { cuenta: "@platzi", red: "youtube" }, null],
    ["video.sonidos", {}, "p1"],
    ["video.sonidos", { sonido: "aplausos", segundo: "4,5" }, "p1"],
    ["producto.video", { foto: "i.png", texto: "una taza", lugar: "mesa" }, null, { foto: archivo("i.png") }],
  ];

  it.each(CASOS.map((c, i) => [`${i}: ${c[0]} ${JSON.stringify(c[1])}`, c] as const))("%s", async (_n, c) => {
    expect(await hacer(c[0], c[1], c[2], c[3])).toMatchSnapshot();
  });
});

describe("hacerMano: casos especiales", () => {
  it("video.fotos pide cambiar todas las escenas hechas con IA", async () => {
    const { resultado, llamadas } = await hacer("video.fotos", {}, "p1");
    expect(llamadas).toEqual([{ ruta: "mediosLibres", url: "/api/proyectos/p1/medios-libres", params: { id: "p1" }, cuerpo: { todas: true } }]);
    expect(resultado).toMatchObject({ proyecto: "p1" });
  });

  it("video.publicar nombra al autor de lo que lo pide", async () => {
    h.estado.video = { pistas: [{ clips: [{ asset: "f" }] }], assets: { f: { id: "f", tipo: "imagen", licencia: "CC BY 4.0 (Wikimedia Commons)", regenerar: { credito: "«Faro», de Ana" } } } };
    const { llamadas } = await hacer("video.publicar", { red: "youtube" }, "p1");
    expect(llamadas[0]!.cuerpo).toMatchObject({ destinos: [{ descripcion: "Créditos:\nUna imagen: «Faro», de Ana" }] });
  });

  it("ideas.video sin ideas lo dice y no ofrece nada", async () => {
    h.estado.sinIdeas = true;
    expect(await hacer("ideas.video", { tema: "x" })).toMatchSnapshot();
  });

  it("app.instalar cae a la ruta web si falla el escritorio", async () => {
    h.estado.fallan.add("escritorio");
    expect(await hacer("app.instalar", { app: "artcraft" })).toMatchSnapshot();
  });

  it("app.abrir sin escritorio manda a su página de Media", async () => {
    h.estado.fallan.add("escritorio");
    expect(await hacer("app.abrir", { app: "artcraft" })).toMatchSnapshot();
  });

  it("video.publicar: video borrado, sin versión aprobada y sin cuenta", async () => {
    h.estado.proyecto = null;
    await expect(hacer("video.publicar", { red: "youtube" }, "p1")).rejects.toThrow("Ese video ya no existe.");
    h.estado.proyecto = { nombre: "x" };
    h.estado.renderOk = null;
    await expect(hacer("video.publicar", { red: "youtube" }, "p1")).rejects.toThrow(/versión final aprobada/);
    h.estado.renderOk = { id: "r1" };
    h.estado.cuenta = null;
    await expect(hacer("video.publicar", { red: "youtube" }, "p1")).rejects.toThrow(/No tienes cuentas conectadas/);
  });

  it("errores de entrada: mano inexistente, sin video, faltan datos, archivo que no llegó", async () => {
    await expect(hacer("no.existe", {})).rejects.toThrow("No sé hacer eso todavía.");
    await expect(hacer("video.armar", {}, null)).rejects.toThrow(/Primero abre el video/);
    await expect(hacer("video.crear", {})).rejects.toThrow("Falta: ¿Sobre qué es el video?");
    await expect(hacer("imagen.fondo", { imagen: "i.png" })).rejects.toThrow(/Vuelve a elegir «La imagen»/);
    await expect(hacer("cuenta.conectar", { red: "tiktok" })).rejects.toThrow(/Falta|Ninguna red|No hay opciones/);
  });

  it("una ruta que falla deja su error tal cual", async () => {
    h.estado.fallan.add("proyectos");
    await expect(hacer("video.crear", { tema: "x" })).rejects.toThrow("falla proyectos");
  });
});
