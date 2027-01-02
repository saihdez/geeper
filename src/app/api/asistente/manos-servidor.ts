/**
 * Ejecuta las manos del asistente (manos.ts) llamando a las mismas rutas de la API que usan los botones de cada
 * sección: misma validación, misma cola de la tarjeta y los mismos errores en palabras simples. Así el chat no tiene
 * funciones propias que se puedan separar de la app.
 */
import accionesEs from "../../../../mensajes/es/acciones.json";
import { accionFoto } from "@/lib/acciones-foto";
import { POST as crearCampana } from "@/app/api/anuncios/route";
import { POST as audio } from "@/app/api/audio/route";
import { POST as crearAvatar } from "@/app/api/avatares/route";
import { POST as crearFotoVideo } from "@/app/api/foto-video/route";
import { POST as crearOneShot } from "@/app/api/one-shot/route";
import { segundosDe } from "@/lib/one-shot";
import { POST as crearModelo } from "@/app/api/video-modelo/route";
import { POST as subirImagen } from "@/app/api/biblioteca/route";
import { POST as crearEscena3d } from "@/app/api/escenas-3d/route";
import { POST as estudio } from "@/app/api/estudio/route";
import { POST as crearInvitacion } from "@/app/api/invitaciones/route";
import { POST as negocios } from "@/app/api/negocios/route";
import { POST as crearEstilo } from "@/app/api/plantillas/route";
import { POST as crearTablero } from "@/app/api/tableros/route";
import { POST as clonarVoz } from "@/app/api/voces/clonar/route";
import { POST as disenarVoz } from "@/app/api/voces/disenar/route";
import { POST as buscarMomentos } from "@/app/api/clips/momentos/route";
import { POST as ideasTema } from "@/app/api/ideas-tema/route";
import { POST as crearJuego } from "@/app/api/juegos/route";
import { POST as instalarWeb } from "@/app/api/media/[app]/route";
import { POST as escritorio } from "@/app/api/media/[app]/escritorio/route";
import { POST as musicaIa } from "@/app/api/proyectos/[id]/musica-ia/route";
import { POST as efecto } from "@/app/api/proyectos/[id]/efecto/route";
import { POST as mediosLibres } from "@/app/api/proyectos/[id]/medios-libres/route";
import { POST as sonidosSolos } from "@/app/api/proyectos/[id]/sonidos-solos/route";
import { publicarRender } from "@/servicios/publicar-render";
import { vistaCuenta } from "@/servicios/marketing/autorizacion";
import { sha256Texto, jsonEstable } from "@/lib/archivos";
import { POST as render } from "@/app/api/proyectos/[id]/render/route";
import { POST as traducir } from "@/app/api/proyectos/[id]/traducir/route";
import { POST as voz } from "@/app/api/proyectos/[id]/voz/route";
import { POST as crearProyectos } from "@/app/api/proyectos/route";
import { POST as crearAccion } from "@/app/api/accion/route";
import { POST as crearWeb } from "@/app/api/webs/route";
import { POST as buscarClientes } from "@/app/api/clientes/route";
import { POST as seguirCuenta } from "@/app/api/que-funciona/route";
import { POST as mirarGente } from "@/app/api/conversacion/route";
import { POST as revisarPagina } from "@/app/api/diagnostico/route";
import { POST as replicarWeb } from "@/app/api/webs/replicar/route";
import { ARTCRAFT } from "@/servicios/artcraft";
import { opcionesDeVoz } from "@/servicios/audio-estudio";
import { SEGUNDOS_MUSICA } from "@/lib/audio-opciones";
import { ESTILOS as ESTILOS_AVATAR, FONDOS as FONDOS_AVATAR, listarAvatares } from "@/lib/avatares";
import { personaDe } from "@/servicios/video-modelo";
import { AVNAC } from "@/lib/avnac";
import { APPS_CRAFT } from "@/lib/craft-web";
import { creditosDe } from "@/lib/creditos";
import { textoCreditos } from "@/lib/creditos-texto";
import { db } from "@/lib/db";
import { versionDeProyecto } from "@/lib/render";
import { slugEnUso } from "@/lib/estilo-negocio";
import { armarPaso, limpiarDatos, manoPorId, type Catalogo, type Datos, type Mano, type ResultadoMano } from "@/lib/manos";
import { PedidoAccion } from "@/lib/accion";
import { SIN_ENLACE } from "@/lib/perfil";
import { ESTILO_INICIAL } from "@/lib/presets";
import { sugerirVideo } from "@/lib/video-libre";
import { interpretarDescripcion, Pedido3d } from "@/servicios/escenas3d";
import { obtenerRed } from "@/servicios/redes";
import { leerOpciones, type OpcionesPublicar } from "@/servicios/redes/opciones";
import { opcionesDeCuentas } from "@/servicios/redes/opciones-cuenta";
import { disponible } from "@/servicios/redes/config";
import { cargarAppsPuente } from "@/servicios/redes/puente";
import { REDES_IDS } from "@/servicios/redes/tipos";
import { efectosLibres } from "@/lib/audio-libre";
import { buscarSonidos } from "@/lib/sonidos-palabras";
import { listarGuardadas, vozInstalada } from "@/lib/voces";

type Ruta = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Llama a una ruta de la API por dentro (sin red) y devuelve su JSON, o lanza su error tal cual lo vería la persona. */
async function llamar<T>(ruta: unknown, url: string, cuerpo: object, params: Record<string, string> = {}): Promise<T> {
  const req = new Request(`http://geeper.local${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  const r = await (ruta as Ruta)(req, { params: Promise.resolve(params) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "No se pudo hacer este paso.");
  return j;
}

/** Igual que `llamar`, para las rutas que reciben un formulario con archivos. */
async function llamarForm<T>(ruta: unknown, url: string, fd: FormData, params: Record<string, string> = {}): Promise<T> {
  const r = await (ruta as Ruta)(new Request(`http://geeper.local${url}`, { method: "POST", body: fd }), { params: Promise.resolve(params) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "No se pudo hacer este paso.");
  return j;
}

/** Listas que sólo conoce el servidor (Campo.opcionesDe). Si una falla, esa pregunta queda sin opciones. */
async function opcionesDelServidor(): Promise<NonNullable<Catalogo["opciones"]>> {
  const voces = await listarGuardadas()
    .then((g) => opcionesDeVoz(g, { voxcpm: vozInstalada() }))
    .catch(() => []);
  const idioma = (i: string) => (i === "es" ? "" : ` (${i})`);
  await cargarAppsPuente();
  const avatares = await listarAvatares();
  const comoOpciones = (lista: typeof avatares) => lista.slice(0, 40).map((a) => ({ valor: a.id, etiqueta: a.nombre }));
  const redes = REDES_IDS.filter((r) => { try { return disponible(r) !== null; } catch { return false; } });
  return {
    "avatar.estilo": Object.entries(ESTILOS_AVATAR).map(([valor, e]) => ({ valor, etiqueta: e.nombre })),
    "avatar.fondo": Object.entries(FONDOS_AVATAR).map(([valor, f]) => ({ valor, etiqueta: f.nombre })),
    "avatar.posa": comoOpciones(avatares.filter((a) => personaDe(a))),
    "avatar.inventado": comoOpciones(avatares.filter((a) => a.origen === "descripcion")),
    // Primero las de español y las que no esperan la tarjeta.
    voces: [...voces].sort((a, b) => Number(b.idioma === "es") - Number(a.idioma === "es") || Number(a.tarjeta) - Number(b.tarjeta))
      .slice(0, 40).map((v) => ({ valor: v.id, etiqueta: `${v.nombre}${idioma(v.idioma)}` })),
    "audio.segundos": [15, 30, 60, 120, 240].filter((n) => n >= SEGUNDOS_MUSICA.min && n <= SEGUNDOS_MUSICA.max)
      .map((n) => ({ valor: String(n), etiqueta: n < 60 ? `${n} segundos` : n === 60 ? "1 minuto" : `${n / 60} minutos` })),
    redes: redes.map((r) => ({ valor: r, etiqueta: obtenerRed(r).nombre })),
  };
}

/** Las apps de Media y las cuentas conectadas, para reconocer pedidos y ofrecer opciones. */
export async function catalogoManos(): Promise<Catalogo> {
  const apps = new Map<string, string>();
  for (const a of APPS_CRAFT) if (!apps.has(a.app)) apps.set(a.app, a.nombre);
  apps.set(ARTCRAFT.id, ARTCRAFT.nombre);
  apps.set(AVNAC.id, AVNAC.nombre);
  const filas = await db.cuenta.findMany({ where: { estado: "conectada" }, orderBy: { creado: "asc" }, select: { id: true, externoId: true, red: true, alias: true, usuario: true } }).catch(() => []);
  const cuentas: Catalogo["cuentas"] = [];
  const publica = await opcionesDeCuentas(filas.map((c) => c.id)).catch(() => new Map<string, OpcionesPublicar>());
  for (const c of filas) {
    const mismaRed = filas.filter((x) => x.red === c.red).length > 1;
    const nombre = c.alias && mismaRed ? `${c.alias} · ${c.usuario}` : c.alias || c.usuario;
    const red = obtenerRed(c.red);
    cuentas.push({ id: c.id, red: c.red, nombre: `${red.nombre} (${nombre})`, ...vistaCuenta(c, publica.get(c.id) ?? leerOpciones({})) });
  }
  return { apps: [...apps].map(([id, nombre]) => ({ id, nombre })), cuentas, opciones: await opcionesDelServidor() };
}

const nombreApp = (id: string, c: Catalogo) => c.apps.find((a) => a.id === id)?.nombre ?? id;

/** Lo que necesita cada mano para hacerse: sus datos ya limpios, el video, el catálogo y los archivos elegidos. */
interface Ctx {
  d: Datos;
  /** El video abierto o el que dejó el paso anterior ("" si la mano no lo usa). */
  p: string;
  c: Catalogo;
  archivo: (clave: string) => File | undefined;
}
type Hacer = (x: Ctx) => Promise<ResultadoMano>;

const ESPERAR = { esperar: true } as const;
const enVideo = (p: string) => ({ href: `/proyectos/${p}`, proyecto: p });

const videoCrear: Hacer = async ({ d }) => {
  // Algo que se ve pasar («un gato corre y salta a la piscina») se filma; lo demás se narra.
  const idea = sugerirVideo(d.tema ?? "");
  const escena = idea.clip && PedidoAccion.safeParse({ que: d.tema, formato: d.formato ?? idea.formato, tomas: idea.tomas });
  if (escena && escena.success) {
    const { id } = await llamar<{ id: string }>(crearAccion, "/api/accion", escena.data);
    return { texto: `Empecé a filmar la escena «${d.tema}». La ves avanzar en «En marcha».`, href: `/proyectos/${id}`, proyecto: id, ...ESPERAR };
  }
  const plantilla = (await slugEnUso()) ?? ESTILO_INICIAL;
  const r = await llamar<{ proyectos: { id: string }[] }>(crearProyectos, "/api/proyectos", { temas: d.tema, formato: d.formato ?? "9:16", plantilla });
  const nuevo = r.proyectos[0]!.id;
  return { texto: `Empecé el video sobre «${d.tema}». Lo ves avanzar en «En marcha».`, href: `/proyectos/${nuevo}`, proyecto: nuevo, ...ESPERAR };
};

const videoArmar: Hacer = async ({ p }) => {
  await llamar(render, `/api/proyectos/${p}/render`, {}, { id: p });
  return { texto: "Estoy armando la versión final del video.", ...enVideo(p), ...ESPERAR };
};

const videoTraducir: Hacer = async ({ d, p }) => {
  const r = await llamar<{ proyecto: { id: string; nombre: string } }>(traducir, `/api/proyectos/${p}/traducir`, { idioma: d.idioma }, { id: p });
  return { texto: `Estoy haciendo «${r.proyecto.nombre}».`, ...enVideo(r.proyecto.id), ...ESPERAR };
};

const videoMusica: Hacer = async ({ d, p }) => {
  await llamar(musicaIa, `/api/proyectos/${p}/musica-ia`, { animo: d.animo, descripcion: d.descripcion }, { id: p });
  return { texto: "Estoy componiendo la música; al terminar queda puesta en el video.", ...enVideo(p), ...ESPERAR };
};

const videoSonidos: Hacer = async ({ d, p }) => {
  if (!d.sonido) {
    const r = await llamar<{ puestos: number }>(sonidosSolos, `/api/proyectos/${p}/sonidos-solos`, {}, { id: p });
    return { texto: `Listo: puse ${r.puestos} ${r.puestos === 1 ? "sonido" : "sonidos"}. Escúchalo en «En vivo»; si alguno no te gusta, quítalo en «Efectos de sonido».`, ...enVideo(p) };
  }
  const s = buscarSonidos(efectosLibres(), d.sonido)[0];
  if (!s) throw new Error(`No encontré un sonido de «${d.sonido}». En «Efectos de sonido» puedes buscar otro o crearlo.`);
  const segundo = Number((d.segundo ?? "0").replace(",", "."));
  if (!Number.isFinite(segundo) || segundo < 0) throw new Error("Escribe el segundo con un número, por ejemplo 12.");
  await llamar(efecto, `/api/proyectos/${p}/efecto`, { libre: s.id, inicio: segundo }, { id: p });
  return { texto: `Listo: «${s.nombre}» suena en el segundo ${String(segundo).replace(".", ",")}. Escúchalo en «En vivo».`, ...enVideo(p) };
};

const videoFotos: Hacer = async ({ p }) => {
  await llamar(mediosLibres, `/api/proyectos/${p}/medios-libres`, { todas: true }, { id: p });
  return { texto: "Estoy buscando una foto real para cada escena hecha con IA; al terminar quedan puestas.", ...enVideo(p), ...ESPERAR };
};

const videoVoz: Hacer = async ({ p }) => {
  await llamar(voz, `/api/proyectos/${p}/voz`, {}, { id: p });
  return { texto: "Estoy rehaciendo la voz y después armo el video de nuevo.", ...enVideo(p), ...ESPERAR };
};

/** Se pide al llegar al paso, incluso si antes hubo que crear o renderizar el video. */
async function envioActual(d: Datos, p: string, c: Catalogo) {
  const proy = await db.proyecto.findUnique({ where: { id: p }, select: { nombre: true, versionActual: true, estado: true } });
  if (!proy || proy.estado === "papelera") throw new Error("Ese video ya no existe.");
  const render = await db.render.findFirst({
    where: { proyectoId: p, estado: "aprobado", versionNumero: proy.versionActual },
    orderBy: [{ creado: "desc" }, { id: "desc" }], select: { id: true },
  });
  if (!render) throw new Error("Este video todavía no tiene una versión final aprobada. Pídeme «termina el video» y después lo publico.");
  const cuenta = c.cuentas.find((x) => x.id && x.id === d.red);
  if (!cuenta?.id || !cuenta.huella) throw new Error("Elige una cuenta conectada para publicar.");
  // Lo que pide nombrar al autor se nombra también cuando publica el asistente.
  const creditos = textoCreditos(creditosDe((await versionDeProyecto(p)).p));
  const destino = { cuentaId: cuenta.id, titulo: proy.nombre.slice(0, 100) || "Video", descripcion: creditos, privacidad: d.privacidad ?? cuenta.privacidad };
  const pedido = { renderId: render.id, destinos: [destino] };
  const confirmacion = sha256Texto(jsonEstable({ p, version: proy.versionActual, pedido, huella: cuenta.huella }));
  const aviso = manoPorId("video.publicar")!.aparte!(d, c);
  const pregunta = [`«${destino.titulo}» · versión ${proy.versionActual} · entrega ${render.id.slice(-8)}`, cuenta.pie, aviso].filter(Boolean).join("\n");
  return { pedido, confirmacion, pregunta, nombre: cuenta.nombre, huellaCuenta: cuenta.huella };
}

export async function revisarEnvio(datos: Datos, proyecto: string) {
  const c = await catalogoManos();
  const d = validarPaso(manoPorId("video.publicar")!, datos, c, {});
  const { pregunta, confirmacion } = await envioActual(d, proyecto, c);
  return { pregunta, confirmacion };
}

const videoPublicar: Hacer = async ({ d, p, c }) => {
  const actual = await envioActual(d, p, c);
  if (d.confirmacion !== actual.confirmacion) throw new Error("Revisa y confirma la entrega, la cuenta y la privacidad antes de enviar.");
  await publicarRender(p, actual.pedido, { huellaCuenta: actual.huellaCuenta });
  return { texto: `Lo estoy subiendo a ${actual.nombre}. Verás cómo va en «Resultados».`, href: "/resultados", proyecto: p };
};

const clipsBuscar: Hacer = async ({ d }) => {
  await llamar(buscarMomentos, "/api/clips/momentos", { src: d.enlace });
  return { texto: "Estoy buscando los mejores momentos. Cuando termine, en «Clips» eliges cuáles convertir.", href: "/clips" };
};

const ideasVideo: Hacer = async ({ d }) => {
  const r = await llamar<{ ideas: string[] }>(ideasTema, "/api/ideas-tema", { consulta: (d.tema ?? "").slice(0, 80) });
  if (!r.ideas.length) return { texto: "No encontré ideas para ese tema. Prueba con otras palabras." };
  return { texto: `Ideas para videos:\n${r.ideas.slice(0, 8).map((i) => `• ${i}`).join("\n")}\n\nPídeme «crea un video sobre…» con la que te guste.` };
};

const webDesdeOtra: Hacer = async ({ d }) => {
  const r = await llamar<{ id: string }>(replicarWeb, "/api/webs/replicar", { url: d.enlace, propia: d.propia === "si", ...(d.nombre ? { nombre: d.nombre } : {}) });
  return { texto: "Listo: armé una web parecida con tus datos. Ábrela en el editor para cambiar textos y fotos.", href: `/webs/${r.id}/disenar` };
};

const webCrear: Hacer = async ({ d }) => {
  const r = await llamar<{ id: string }>(crearWeb, "/api/webs", { negocio: { nombre: d.nombre, ...(d.descripcion ? { descripcion: d.descripcion } : {}) }, objetivo: d.objetivo ?? "escriban" });
  return { texto: `Creé la página de «${d.nombre}». Ábrela para revisarla y publicarla.`, href: `/webs/${r.id}` };
};

const paginaRevisar: Hacer = async ({ d }) => {
  await llamar(revisarPagina, "/api/diagnostico", { enlace: d.enlace });
  return { texto: "La estoy revisando. En uno o dos minutos ves la nota y qué arreglar primero.", href: "/diagnostico" };
};

const clientesBuscar: Hacer = async ({ d }) => {
  const r = await llamar<{ encontrados: number; sumados: number }>(buscarClientes, "/api/clientes", { giro: d.giro, zona: d.zona });
  return { texto: r.sumados ? `Sumé ${r.sumados} a tu lista, cada uno con un mensaje para que lo revises y lo mandes tú.` : r.encontrados ? "Todos los que encontré ya estaban en tu lista." : "No encontré negocios de ese tipo ahí. Prueba con una zona más grande.", href: "/diagnostico?ver=clientes" };
};

const cuentaSeguir: Hacer = async ({ d }) => {
  await llamar(seguirCuenta, "/api/que-funciona", { accion: "sumar", enlace: d.cuenta, red: d.red });
  return { texto: `Estoy mirando los videos de ${d.cuenta}. En uno o dos minutos ves qué tienen en común los que destacan.`, href: "/que-funciona" };
};

const gentePregunta: Hacer = async ({ d }) => {
  const c = await llamar<{ tema: string; buscan: { texto: string }[]; preguntan: unknown[] }>(mirarGente, "/api/conversacion", { tema: d.tema });
  const primeras = c.buscan.slice(0, 3).map((b) => `«${b.texto}»`).join(", ");
  return { texto: primeras ? `Sobre «${c.tema}» la gente busca ${primeras}. Ahí tienes el resto, sus dudas y un botón para hacer el video.` : `Encontré poco sobre «${c.tema}». Prueba con una palabra más general.`, href: "/diagnostico?ver=hablan" };
};

const campanaCrear: Hacer = async ({ d }) => {
  const r = await llamar<{ campana: { id: string } }>(crearCampana, "/api/anuncios", { nombre: d.nombre });
  return { texto: `Creé la campaña «${d.nombre}». Dentro la completas en pocos pasos.`, href: `/anuncios/${r.campana.id}` };
};

const juegoCrear: Hacer = async ({ d }) => {
  const r = await llamar<{ juego: string }>(crearJuego, "/api/juegos", { accion: "crear", descripcion: d.descripcion, motor: "calidad" });
  return { texto: "Estoy creando el juego. Lo ves avanzar en «En marcha».", href: `/juegos/${r.juego}` };
};

const appInstalar: Hacer = async ({ d, c }) => {
  const app = d.app!;
  try {
    await llamar(escritorio, `/api/media/${app}/escritorio`, { accion: "instalar" }, { app });
  } catch {
    await llamar(instalarWeb, `/api/media/${app}`, {}, { app });
  }
  return { texto: `Estoy instalando ${nombreApp(app, c)}. Cuando termine, pídeme «abre ${nombreApp(app, c)}».`, href: `/media/${app}` };
};

const appAbrir: Hacer = async ({ d, c }) => {
  const app = d.app!;
  try {
    await llamar(escritorio, `/api/media/${app}/escritorio`, { accion: "abrir", donde: "ventana" }, { app });
    return { texto: `Abrí ${nombreApp(app, c)} en su ventana.` };
  } catch {
    // Sólo versión web (o el programa no está instalado): se abre en su página de Media.
    return { texto: `${nombreApp(app, c)} se usa desde su página en «Apps».`, href: `/media/${app}` };
  }
};

const avatarCrear: Hacer = async ({ d, archivo }) => {
  const fd = new FormData();
  fd.set("pedido", JSON.stringify({ descripcion: d.descripcion ?? "", ...(d.estilo ? { estilo: d.estilo } : {}), ...(d.fondo ? { fondo: d.fondo } : {}) }));
  const foto = archivo("foto");
  if (foto) { fd.set("foto", foto); fd.set("consiento", d.consiento === "si" ? "si" : ""); }
  await llamarForm(crearAvatar, "/api/avatares", fd);
  return { texto: `Estoy creando ${foto ? "2 versiones" : "4 retratos"} del avatar. En «Avatares» eliges el que más te guste.`, href: "/avatares" };
};

const modeloCrear: Hacer = async ({ d }) => {
  const r = await llamar<{ id: string }>(crearModelo, "/api/video-modelo", { genero: d.genero || undefined, avatar: d.avatar || undefined });
  return { texto: "Estoy creando tu video de modelo. Al terminar queda en «Mis videos».", ...enVideo(r.id), ...ESPERAR };
};

const oneShotCrear: Hacer = async ({ d }) => {
  const r = await llamar<{ id: string }>(crearOneShot, "/api/one-shot", { imagen: d.imagen, movimiento: d.movimiento, duracion: d.duracion ? segundosDe(d.duracion) : undefined, animo: d.animo || undefined, avatar: d.avatar || undefined });
  return { texto: "Estoy creando tu one-shot. Al terminar queda en «Mis videos».", ...enVideo(r.id), ...ESPERAR };
};

const productoVideo: Hacer = async ({ d, archivo }) => {
  const token = await subirALaBiblioteca(archivo("foto")!);
  const r = await llamar<{ id: string }>(crearFotoVideo, "/api/foto-video", { modo: d.tipo || "producto", fotos: [token], texto: d.texto ?? "", lugar: d.lugar || undefined, animo: "upbeat" });
  return { texto: "Estoy pasando tu producto a video. Al terminar queda en «Mis videos».", ...enVideo(r.id), ...ESPERAR };
};

const escena3dCrear: Hacer = async ({ d, archivo }) => {
  // «Descríbelo y lo armo»: la misma interpretación que usa la página de Escenas 3D.
  const sugerencia = await interpretarDescripcion(d.descripcion!, (l) => console.info(`[asistente: escena 3D] ${l}`));
  const pedido = Pedido3d.parse(sugerencia);
  const fd = new FormData();
  fd.set("pedido", JSON.stringify(pedido));
  const a = archivo("archivo");
  if (a) fd.set("archivo", a);
  await llamarForm(crearEscena3d, "/api/escenas-3d", fd);
  return { texto: "Estoy armando la escena 3D. La ves avanzar en «En marcha» y queda en «Escenas 3D».", href: "/escenas-3d" };
};

const invitacionCrear: Hacer = async ({ d, archivo }) => {
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Mexico_City";
  const fd = new FormData();
  fd.set("datos", JSON.stringify({
    tipo: d.tipo, nombres: d.nombres, fecha: d.fecha, hora: d.hora, zona,
    lugar: { nombre: d.lugar, ...(d.direccion ? { direccion: d.direccion } : {}) },
    whatsapp: d.whatsapp, ...(d.mensaje ? { mensaje: d.mensaje } : {}),
  }));
  const foto = archivo("foto");
  if (foto) fd.set("foto", foto);
  const r = await llamarForm<{ slug: string; avisos?: string[] }>(crearInvitacion, "/api/invitaciones", fd);
  return { texto: `Creé la invitación.${r.avisos?.length ? ` Ojo: ${r.avisos.join(" ")}` : ""} Ábrela para revisarla y compartirla.`, href: `/invitaciones/${r.slug}` };
};

const vozClonar: Hacer = async ({ d, archivo }) => {
  const fd = new FormData();
  fd.set("nombre", d.nombre!);
  fd.set("idioma", d.idioma ?? "es");
  fd.set("consiento", d.consiento === "si" ? "si" : "");
  fd.set("audio", archivo("audio")!);
  await llamarForm(clonarVoz, "/api/voces/clonar", fd);
  return { texto: `Estoy preparando la voz «${d.nombre}». Cuando esté, la eliges al crear videos o audios.`, href: "/audio" };
};

const vozDisenar: Hacer = async ({ d }) => {
  await llamar(disenarVoz, "/api/voces/disenar", { descripcion: d.descripcion });
  return { texto: "Estoy diseñando la voz. En «Audio» escuchas las tomas y guardas la que te guste.", href: "/audio" };
};

const audioMusica: Hacer = async ({ d }) => {
  await llamar(audio, "/api/audio", { modo: "musica", animo: d.animo, descripcion: d.descripcion ?? "", letra: d.letra ?? "", ...(d.segundos ? { segundos: Number(d.segundos) } : {}), clave: crypto.randomUUID() });
  return { texto: "Estoy componiendo la música. Queda en «Audio» y en la biblioteca.", href: "/audio" };
};

const audioVoz: Hacer = async ({ d, c }) => {
  const voz = d.voz ?? c.opciones?.["voces"]?.[0]?.valor;
  if (!voz) throw new Error("No hay voces instaladas: prepáralas en «Sistema».");
  await llamar(audio, "/api/audio", { modo: "voz", texto: d.texto, voz, clave: crypto.randomUUID() });
  return { texto: "Estoy grabando la voz. Queda en «Audio» y en la biblioteca.", href: "/audio" };
};

const imagenCrear: Hacer = async ({ d }) => {
  const { trabajo } = await llamar<{ trabajo: string }>(estudio, "/api/estudio", { herramienta: "tablero", referencias: [], prompt: d.prompt, formato: d.formato ?? "cuadrada", cantidad: Number(d.cantidad ?? 1), clave: crypto.randomUUID() });
  return { trabajo, texto: "Estoy creando las imágenes. Quedan en la biblioteca.", href: "/biblioteca" };
};

/** Sube la imagen elegida a la biblioteca y devuelve su ficha, para que las herramientas de imagen la usen. */
async function subirALaBiblioteca(img: File): Promise<string> {
  const fd = new FormData();
  fd.set("archivo", img);
  fd.set("nombre", img.name.slice(0, 80));
  const { imagen } = await llamarForm<{ imagen: { token: string } }>(subirImagen, "/api/biblioteca", fd);
  return imagen.token;
}

const imagenFondo: Hacer = async ({ archivo }) => {
  const token = await subirALaBiblioteca(archivo("imagen")!);
  await llamar(estudio, "/api/estudio", { herramienta: "fondo", imagen: token, clave: crypto.randomUUID() });
  return { texto: "Estoy quitándole el fondo. La imagen nueva queda en «Quitar fondo» y en la biblioteca.", href: "/fondo" };
};

const imagenA3d: Hacer = async ({ archivo }) => {
  const token = await subirALaBiblioteca(archivo("imagen")!);
  await llamar(estudio, "/api/estudio", { herramienta: "foto3d", modo: "objeto", imagen: token, clave: crypto.randomUUID() });
  return { texto: "Estoy pasando la foto a 3D. Cuando termine lo ves girando en «De foto a 3D».", href: "/foto-a-3d" };
};

const LADO: Record<string, { giro: number; altura: number }> = {
  izquierda: { giro: -45, altura: 0 }, derecha: { giro: 45, altura: 0 }, perfil: { giro: 90, altura: 0 },
  atras: { giro: 180, altura: 0 }, arriba: { giro: 0, altura: 45 }, abajo: { giro: 0, altura: -30 },
};

const imagenAngulo: Hacer = async ({ d, archivo }) => {
  const token = await subirALaBiblioteca(archivo("imagen")!);
  const l = LADO[d.lado!] ?? LADO.derecha!;
  await llamar(estudio, "/api/estudio", { herramienta: "angulos", imagen: token, giro: l.giro, altura: l.altura, cerca: 0, detalle: d.detalle ?? "", clave: crypto.randomUUID() });
  return { texto: "Estoy creando la imagen desde ese ángulo. Queda en «Ángulos» y en la biblioteca.", href: "/angulos" };
};

const imagenAccion: Hacer = async ({ d, archivo }) => {
  const [id, ...variante] = d.accion!.split(":");
  const a = accionFoto(id!)!;
  if (a.texto === "obligatorio" && !d.texto) throw new Error("Para eso necesito tu frase: escríbela en la tarjeta.");
  const token = await subirALaBiblioteca(archivo("imagen")!);
  const que = [(accionesEs.lista as Record<string, { titulo: string }>)[a.id]!.titulo, d.texto].filter(Boolean).join(" · ").slice(0, 200);
  await llamar(estudio, "/api/estudio", { herramienta: "acciones", accion: a.id, opcion: variante.join(":") || undefined, fotos: [token], texto: d.texto ?? "", que, clave: crypto.randomUUID() });
  return { texto: "Ya está en la fila. Queda en «Tus imágenes», junto a la foto de antes.", href: "/imagen" };
};

const cuentaConectar: Hacer = async ({ d }) =>
  ({ texto: "Te llevo a la página de la red para que des permiso. Al volver, la cuenta queda conectada.", abrir: `/api/cuentas/conectar/${encodeURIComponent(d.red!)}` });

const tableroCrear: Hacer = async ({ d }) => {
  await llamar(crearTablero, "/api/tableros", { nombre: d.nombre });
  return { texto: `Creé el tablero «${d.nombre}». Junta ahí tus imágenes de referencia.`, href: "/tablero" };
};

const estiloCrear: Hacer = async ({ d }) => {
  const color = d.color && /^#[0-9a-fA-F]{6}$/.test(d.color) ? d.color : undefined;
  await llamar(crearEstilo, "/api/plantillas", { nombre: d.nombre, ...(color ? { color } : {}) });
  return { texto: `Creé el estilo «${d.nombre}». Ya lo puedes elegir al crear un video.`, href: "/negocios#estilos" };
};

const negocioCrear: Hacer = async ({ d }) => {
  await llamar(negocios, "/api/negocios", { accion: "guardar", datos: { nombre: d.nombre, enlace: d.enlace?.trim() || SIN_ENLACE, ...(d.ciudad ? { ciudad: d.ciudad } : {}) } });
  return { texto: `Sumé «${d.nombre}» a «Mis perfiles». Complétalo ahí con su logo y colores.`, href: "/negocios" };
};

const appPedir: Hacer = async ({ d, c }) =>
  ({ texto: `Te llevo a ${nombreApp(d.app!, c)} con tu pedido escrito: revísalo y envíalo.`, delegar: { a: "app", app: d.app!, pedido: d.pedido! } });

const programaPedir: Hacer = async ({ d }) =>
  ({ texto: "Te llevo a «Programas» con tu pedido escrito: te propondrá la orden y la corre si dices que sí.", delegar: { a: "programas", pedido: d.pedido! } });

const shadyPedir: Hacer = async ({ d }) =>
  ({ texto: "Le dejé tu pedido escrito a ShadyAI: revísalo y envíalo.", delegar: { a: "shady", pedido: d.pedido! } });

/** Qué hace cada mano, por su id (las ids salen de `manos.ts`). */
const HACEDORES: Record<string, Hacer> = {
  "video.crear": videoCrear, "video.armar": videoArmar, "video.traducir": videoTraducir, "video.musica": videoMusica, "video.sonidos": videoSonidos, "video.fotos": videoFotos,
  "video.voz": videoVoz, "video.publicar": videoPublicar, "clips.buscar": clipsBuscar, "ideas.video": ideasVideo,
  "web.desdeOtra": webDesdeOtra, "web.crear": webCrear, "pagina.revisar": paginaRevisar, "clientes.buscar": clientesBuscar, "cuenta.seguir": cuentaSeguir, "gente.pregunta": gentePregunta, "campana.crear": campanaCrear, "juego.crear": juegoCrear,
  "app.instalar": appInstalar, "app.abrir": appAbrir, "avatar.crear": avatarCrear, "modelo.crear": modeloCrear, "oneshot.crear": oneShotCrear, "producto.video": productoVideo, "escena3d.crear": escena3dCrear,
  "invitacion.crear": invitacionCrear, "voz.clonar": vozClonar, "voz.disenar": vozDisenar, "audio.musica": audioMusica,
  "audio.voz": audioVoz, "imagen.crear": imagenCrear, "imagen.fondo": imagenFondo, "imagen.a3d": imagenA3d, "imagen.angulo": imagenAngulo, "imagen.accion": imagenAccion,
  "cuenta.conectar": cuentaConectar, "tablero.crear": tableroCrear, "estilo.crear": estiloCrear, "negocio.crear": negocioCrear,
  "app.pedir": appPedir, "programa.pedir": programaPedir, "shady.pedir": shadyPedir,
};

/** Una pregunta obligatoria sin opciones no se puede contestar desde aquí: dice dónde se prepara. */
function errorSinOpciones(m: Mano, etiqueta: string): Error {
  return new Error(m.id === "cuenta.conectar" ? "Ninguna red está lista para conectar todavía: ábrela en «Cuentas» y sigue sus pasos."
    : m.id === "video.publicar" ? "No tienes cuentas conectadas: pídeme «conecta mi cuenta de YouTube» (o TikTok, Instagram…)."
    : `No hay opciones para «${etiqueta}» todavía.`);
}

/** Comprueba que el paso se puede hacer (nada obligatorio sin contestar, ningún archivo perdido) y devuelve sus datos limpios. */
function validarPaso(m: Mano, datosPedidos: Datos, c: Catalogo, archivos: Record<string, File>): Datos {
  const paso = armarPaso(m, datosPedidos, c);
  const sinOpciones = paso.campos.find((x) => paso.faltan.includes(x.clave) && x.tipo === "opcion" && !x.opciones?.length);
  if (sinOpciones) throw errorSinOpciones(m, sinOpciones.etiqueta);
  if (paso.faltan.length) throw new Error(`Falta: ${paso.campos.filter((x) => paso.faltan.includes(x.clave)).map((x) => x.etiqueta).join(", ")}`);
  const d = limpiarDatos(m, datosPedidos, c);
  // Un archivo pedido tiene que haber llegado (tras recargar la página, se elige otra vez).
  for (const campo of paso.campos) {
    if (campo.tipo === "archivo" && d[campo.clave] && !archivos[campo.clave]) throw new Error(`Vuelve a elegir «${campo.etiqueta}»: el archivo no llegó.`);
  }
  return d;
}

/** Hace un paso. `proyecto`: el video abierto o el que dejó el paso anterior; `archivos`: los que eligió en la tarjeta. */
export async function hacerMano(id: string, datosPedidos: Datos, proyecto: string | null, archivos: Record<string, File> = {}): Promise<ResultadoMano> {
  const m = manoPorId(id);
  if (!m) throw new Error("No sé hacer eso todavía.");
  const c = await catalogoManos();
  const d = validarPaso(m, datosPedidos, c, archivos);
  if (id === "video.publicar") d.confirmacion = datosPedidos.confirmacion ?? "";
  if (m.usaProyecto && !proyecto) throw new Error("Primero abre el video (o pídeme que cree uno) y vuelve a pedírmelo.");
  const hacer = HACEDORES[m.id];
  if (!hacer) throw new Error("No sé hacer eso todavía.");
  return hacer({ d, p: proyecto ?? "", c, archivo: (clave) => (d[clave] ? archivos[clave] : undefined) });
}
