/**
 * Ejecuta las manos del asistente (manos.ts) llamando a las mismas rutas de la API que usan los botones de cada
 * sección: misma validación, misma cola de la tarjeta y los mismos errores en palabras simples. Así el chat no tiene
 * funciones propias que se puedan separar de la app.
 */
import { POST as crearCampana } from "@/app/api/anuncios/route";
import { POST as audio } from "@/app/api/audio/route";
import { POST as crearAvatar } from "@/app/api/avatares/route";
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
import { POST as publicar } from "@/app/api/proyectos/[id]/publicar/route";
import { POST as render } from "@/app/api/proyectos/[id]/render/route";
import { POST as traducir } from "@/app/api/proyectos/[id]/traducir/route";
import { POST as voz } from "@/app/api/proyectos/[id]/voz/route";
import { POST as crearProyectos } from "@/app/api/proyectos/route";
import { POST as crearWeb } from "@/app/api/webs/route";
import { POST as webDesdeOtra } from "@/app/api/webs/replicar/route";
import { ARTCRAFT } from "@/lib/artcraft";
import { opcionesDeVoz } from "@/lib/audio-estudio";
import { SEGUNDOS_MUSICA } from "@/lib/audio-opciones";
import { ESTILOS as ESTILOS_AVATAR, FONDOS as FONDOS_AVATAR } from "@/lib/avatares";
import { AVNAC } from "@/lib/avnac";
import { APPS_CRAFT } from "@/lib/craft-web";
import { db } from "@/lib/db";
import { slugEnUso } from "@/lib/estilo-negocio";
import { armarPaso, limpiarDatos, manoPorId, type Catalogo, type Datos, type ResultadoMano } from "@/lib/manos";
import { ESTILO_INICIAL } from "@/lib/presets";
import { interpretarDescripcion, Pedido3d } from "@/lib/escenas3d";
import { obtenerRed } from "@/lib/redes";
import { disponible } from "@/lib/redes/config";
import { cargarAppsPuente } from "@/lib/redes/puente";
import { REDES_IDS } from "@/lib/redes/tipos";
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
  const redes = REDES_IDS.filter((r) => { try { return disponible(r) !== null; } catch { return false; } });
  return {
    "avatar.estilo": Object.entries(ESTILOS_AVATAR).map(([valor, e]) => ({ valor, etiqueta: e.nombre })),
    "avatar.fondo": Object.entries(FONDOS_AVATAR).map(([valor, f]) => ({ valor, etiqueta: f.nombre })),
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
  const filas = await db.cuenta.findMany({ where: { estado: "conectada" }, orderBy: { creado: "asc" }, select: { red: true, alias: true, usuario: true } }).catch(() => []);
  const cuentas = new Map<string, string>();
  for (const c of filas) {
    if (cuentas.has(c.red)) continue;
    let red = c.red;
    try { red = obtenerRed(c.red).nombre; } catch { /* red sin módulo: se muestra su id */ }
    cuentas.set(c.red, `${red} (${c.alias ?? c.usuario})`);
  }
  return { apps: [...apps].map(([id, nombre]) => ({ id, nombre })), cuentas: [...cuentas].map(([red, nombre]) => ({ red, nombre })), opciones: await opcionesDelServidor() };
}

const nombreApp = (id: string, c: Catalogo) => c.apps.find((a) => a.id === id)?.nombre ?? id;

/** Hace un paso. `proyecto`: el video abierto o el que dejó el paso anterior; `archivos`: los que eligió en la tarjeta. */
export async function hacerMano(id: string, datosPedidos: Datos, proyecto: string | null, archivos: Record<string, File> = {}): Promise<ResultadoMano> {
  const m = manoPorId(id);
  if (!m) throw new Error("No sé hacer eso todavía.");
  const c = await catalogoManos();
  const paso = armarPaso(m, datosPedidos, c);
  // Una pregunta obligatoria sin opciones no se puede contestar desde aquí: decir dónde se prepara.
  const sinOpciones = paso.campos.find((x) => paso.faltan.includes(x.clave) && x.tipo === "opcion" && !x.opciones?.length);
  if (sinOpciones) {
    throw new Error(m.id === "cuenta.conectar" ? "Ninguna red está lista para conectar todavía: ábrela en «Cuentas» y sigue sus pasos."
      : m.id === "video.publicar" ? "No tienes cuentas conectadas: pídeme «conecta mi cuenta de YouTube» (o TikTok, Instagram…)."
      : `No hay opciones para «${sinOpciones.etiqueta}» todavía.`);
  }
  if (paso.faltan.length) throw new Error(`Falta: ${paso.campos.filter((x) => paso.faltan.includes(x.clave)).map((x) => x.etiqueta).join(", ")}`);
  const d = limpiarDatos(m, datosPedidos, c);
  // Un archivo pedido tiene que haber llegado (tras recargar la página, se elige otra vez).
  for (const campo of paso.campos) {
    if (campo.tipo === "archivo" && d[campo.clave] && !archivos[campo.clave]) throw new Error(`Vuelve a elegir «${campo.etiqueta}»: el archivo no llegó.`);
  }
  const archivo = (clave: string) => (d[clave] ? archivos[clave] : undefined);
  if (m.usaProyecto && !proyecto) throw new Error("Primero abre el video (o pídeme que cree uno) y vuelve a pedírmelo.");
  const p = proyecto ?? "";

  switch (m.id) {
    case "video.crear": {
      const plantilla = (await slugEnUso()) ?? ESTILO_INICIAL;
      const r = await llamar<{ proyectos: { id: string }[] }>(crearProyectos, "/api/proyectos", { temas: d.tema, formato: d.formato ?? "9:16", plantilla });
      const nuevo = r.proyectos[0]!.id;
      return { texto: `Empecé el video sobre «${d.tema}». Lo ves avanzar en «En marcha».`, href: `/proyectos/${nuevo}`, proyecto: nuevo, esperar: true };
    }
    case "video.armar":
      await llamar(render, `/api/proyectos/${p}/render`, {}, { id: p });
      return { texto: "Estoy armando la versión final del video.", href: `/proyectos/${p}`, proyecto: p, esperar: true };
    case "video.traducir": {
      const r = await llamar<{ proyecto: { id: string; nombre: string } }>(traducir, `/api/proyectos/${p}/traducir`, { idioma: d.idioma }, { id: p });
      return { texto: `Estoy haciendo «${r.proyecto.nombre}».`, href: `/proyectos/${r.proyecto.id}`, proyecto: r.proyecto.id, esperar: true };
    }
    case "video.musica":
      await llamar(musicaIa, `/api/proyectos/${p}/musica-ia`, { animo: d.animo, descripcion: d.descripcion }, { id: p });
      return { texto: "Estoy componiendo la música; al terminar queda puesta en el video.", href: `/proyectos/${p}`, proyecto: p, esperar: true };
    case "video.voz":
      await llamar(voz, `/api/proyectos/${p}/voz`, {}, { id: p });
      return { texto: "Estoy rehaciendo la voz y después armo el video de nuevo.", href: `/proyectos/${p}`, proyecto: p, esperar: true };
    case "video.publicar": {
      const proy = await db.proyecto.findUnique({ where: { id: p }, select: { nombre: true } });
      if (!proy) throw new Error("Ese video ya no existe.");
      const renderOk = await db.render.findFirst({ where: { proyectoId: p, estado: "aprobado" }, orderBy: { creado: "desc" }, select: { id: true } });
      if (!renderOk) throw new Error("Este video todavía no tiene una versión final aprobada. Pídeme «termina el video» y después lo publico.");
      const cuenta = await db.cuenta.findFirst({ where: { red: d.red, estado: "conectada" }, orderBy: { creado: "asc" }, select: { id: true } });
      if (!cuenta) throw new Error("No hay una cuenta conectada en esa red. Conéctala en «Cuentas».");
      await llamar(publicar, `/api/proyectos/${p}/publicar`, {
        renderId: renderOk.id,
        destinos: [{ cuentaId: cuenta.id, titulo: proy.nombre.slice(0, 100) || "Video", descripcion: "", privacidad: d.privacidad ?? "publico" }],
      }, { id: p });
      return { texto: `Lo estoy subiendo a ${c.cuentas.find((x) => x.red === d.red)?.nombre ?? d.red}. Verás cómo va en «Resultados».`, href: "/resultados", proyecto: p };
    }
    case "clips.buscar":
      await llamar(buscarMomentos, "/api/clips/momentos", { src: d.enlace });
      return { texto: "Estoy buscando los mejores momentos. Cuando termine, en «Clips» eliges cuáles convertir.", href: "/clips" };
    case "ideas.video": {
      const r = await llamar<{ ideas: string[] }>(ideasTema, "/api/ideas-tema", { consulta: (d.tema ?? "").slice(0, 80) });
      if (!r.ideas.length) return { texto: "No encontré ideas para ese tema. Prueba con otras palabras." };
      return { texto: `Ideas para videos:\n${r.ideas.slice(0, 8).map((i) => `• ${i}`).join("\n")}\n\nPídeme «crea un video sobre…» con la que te guste.` };
    }
    case "web.desdeOtra": {
      const r = await llamar<{ id: string }>(webDesdeOtra, "/api/webs/replicar", { url: d.enlace, propia: d.propia === "si", ...(d.nombre ? { nombre: d.nombre } : {}) });
      return { texto: "Listo: armé una web parecida con tus datos. Ábrela en el editor para cambiar textos y fotos.", href: `/webs/${r.id}/disenar` };
    }
    case "web.crear": {
      const r = await llamar<{ id: string }>(crearWeb, "/api/webs", { negocio: { nombre: d.nombre, ...(d.descripcion ? { descripcion: d.descripcion } : {}) }, objetivo: d.objetivo ?? "escriban" });
      return { texto: `Creé la página de «${d.nombre}». Ábrela para revisarla y publicarla.`, href: `/webs/${r.id}` };
    }
    case "campana.crear": {
      const r = await llamar<{ campana: { id: string } }>(crearCampana, "/api/anuncios", { nombre: d.nombre });
      return { texto: `Creé la campaña «${d.nombre}». Dentro la completas en pocos pasos.`, href: `/anuncios/${r.campana.id}` };
    }
    case "juego.crear": {
      const r = await llamar<{ juego: string }>(crearJuego, "/api/juegos", { accion: "crear", descripcion: d.descripcion, motor: "calidad" });
      return { texto: "Estoy creando el juego. Lo ves avanzar en «En marcha».", href: `/juegos/${r.juego}` };
    }
    case "app.instalar": {
      const app = d.app!;
      try {
        await llamar(escritorio, `/api/media/${app}/escritorio`, { accion: "instalar" }, { app });
      } catch {
        await llamar(instalarWeb, `/api/media/${app}`, {}, { app });
      }
      return { texto: `Estoy instalando ${nombreApp(app, c)}. Cuando termine, pídeme «abre ${nombreApp(app, c)}».`, href: `/media/${app}` };
    }
    case "app.abrir": {
      const app = d.app!;
      try {
        await llamar(escritorio, `/api/media/${app}/escritorio`, { accion: "abrir", donde: "ventana" }, { app });
        return { texto: `Abrí ${nombreApp(app, c)} en su ventana.` };
      } catch {
        // Sólo versión web (o el programa no está instalado): se abre en su página de Media.
        return { texto: `${nombreApp(app, c)} se usa desde su página en «Apps».`, href: `/media/${app}` };
      }
    }
    case "avatar.crear": {
      const fd = new FormData();
      fd.set("pedido", JSON.stringify({ descripcion: d.descripcion ?? "", ...(d.estilo ? { estilo: d.estilo } : {}), ...(d.fondo ? { fondo: d.fondo } : {}) }));
      const foto = archivo("foto");
      if (foto) { fd.set("foto", foto); fd.set("consiento", d.consiento === "si" ? "si" : ""); }
      await llamarForm(crearAvatar, "/api/avatares", fd);
      return { texto: `Estoy creando ${foto ? "2 versiones" : "4 retratos"} del avatar. En «Avatares» eliges el que más te guste.`, href: "/avatares" };
    }
    case "escena3d.crear": {
      // «Descríbelo y lo armo»: la misma interpretación que usa la página de Escenas 3D.
      const sugerencia = await interpretarDescripcion(d.descripcion!, (l) => console.info(`[asistente: escena 3D] ${l}`));
      const pedido = Pedido3d.parse(sugerencia);
      const fd = new FormData();
      fd.set("pedido", JSON.stringify(pedido));
      const a = archivo("archivo");
      if (a) fd.set("archivo", a);
      await llamarForm(crearEscena3d, "/api/escenas-3d", fd);
      return { texto: "Estoy armando la escena 3D. La ves avanzar en «En marcha» y queda en «Escenas 3D».", href: "/escenas-3d" };
    }
    case "invitacion.crear": {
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
    }
    case "voz.clonar": {
      const fd = new FormData();
      fd.set("nombre", d.nombre!);
      fd.set("idioma", d.idioma ?? "es");
      fd.set("consiento", d.consiento === "si" ? "si" : "");
      fd.set("audio", archivo("audio")!);
      await llamarForm(clonarVoz, "/api/voces/clonar", fd);
      return { texto: `Estoy preparando la voz «${d.nombre}». Cuando esté, la eliges al crear videos o audios.`, href: "/audio" };
    }
    case "voz.disenar":
      await llamar(disenarVoz, "/api/voces/disenar", { descripcion: d.descripcion });
      return { texto: "Estoy diseñando la voz. En «Audio» escuchas las tomas y guardas la que te guste.", href: "/audio" };
    case "audio.musica":
      await llamar(audio, "/api/audio", { modo: "musica", animo: d.animo, descripcion: d.descripcion ?? "", letra: d.letra ?? "", ...(d.segundos ? { segundos: Number(d.segundos) } : {}), clave: crypto.randomUUID() });
      return { texto: "Estoy componiendo la música. Queda en «Audio» y en la biblioteca.", href: "/audio" };
    case "audio.voz": {
      const voz = d.voz ?? c.opciones?.["voces"]?.[0]?.valor;
      if (!voz) throw new Error("No hay voces instaladas: prepáralas en «Sistema».");
      await llamar(audio, "/api/audio", { modo: "voz", texto: d.texto, voz, clave: crypto.randomUUID() });
      return { texto: "Estoy grabando la voz. Queda en «Audio» y en la biblioteca.", href: "/audio" };
    }
    case "imagen.crear":
      await llamar(estudio, "/api/estudio", { herramienta: "tablero", referencias: [], prompt: d.prompt, formato: d.formato ?? "cuadrada", cantidad: Number(d.cantidad ?? 1), clave: crypto.randomUUID() });
      return { texto: "Estoy creando las imágenes. Quedan en la biblioteca.", href: "/biblioteca" };
    case "imagen.fondo":
    case "imagen.angulo": {
      const fd = new FormData();
      const img = archivo("imagen")!;
      fd.set("archivo", img);
      fd.set("nombre", img.name.slice(0, 80));
      const { imagen } = await llamarForm<{ imagen: { token: string } }>(subirImagen, "/api/biblioteca", fd);
      if (m.id === "imagen.fondo") {
        await llamar(estudio, "/api/estudio", { herramienta: "fondo", imagen: imagen.token, clave: crypto.randomUUID() });
        return { texto: "Estoy quitándole el fondo. La imagen nueva queda en «Quitar fondo» y en la biblioteca.", href: "/fondo" };
      }
      const LADO: Record<string, { giro: number; altura: number }> = {
        izquierda: { giro: -45, altura: 0 }, derecha: { giro: 45, altura: 0 }, perfil: { giro: 90, altura: 0 },
        atras: { giro: 180, altura: 0 }, arriba: { giro: 0, altura: 45 }, abajo: { giro: 0, altura: -30 },
      };
      const l = LADO[d.lado!] ?? LADO.derecha!;
      await llamar(estudio, "/api/estudio", { herramienta: "angulos", imagen: imagen.token, giro: l.giro, altura: l.altura, cerca: 0, detalle: d.detalle ?? "", clave: crypto.randomUUID() });
      return { texto: "Estoy creando la imagen desde ese ángulo. Queda en «Ángulos» y en la biblioteca.", href: "/angulos" };
    }
    case "cuenta.conectar":
      return { texto: "Te llevo a la página de la red para que des permiso. Al volver, la cuenta queda conectada.", abrir: `/api/cuentas/conectar/${encodeURIComponent(d.red!)}` };
    case "tablero.crear":
      await llamar(crearTablero, "/api/tableros", { nombre: d.nombre });
      return { texto: `Creé el tablero «${d.nombre}». Junta ahí tus imágenes de referencia.`, href: "/tablero" };
    case "estilo.crear": {
      const color = d.color && /^#[0-9a-fA-F]{6}$/.test(d.color) ? d.color : undefined;
      await llamar(crearEstilo, "/api/plantillas", { nombre: d.nombre, ...(color ? { color } : {}) });
      return { texto: `Creé el estilo «${d.nombre}». Ya lo puedes elegir al crear un video.`, href: "/plantillas" };
    }
    case "negocio.crear":
      await llamar(negocios, "/api/negocios", { accion: "guardar", datos: { nombre: d.nombre, enlace: d.enlace, ...(d.ciudad ? { ciudad: d.ciudad } : {}) } });
      return { texto: `Sumé «${d.nombre}» a «Mi negocio». Complétalo ahí con su logo y colores.`, href: "/negocios" };
    case "app.pedir":
      return { texto: `Te llevo a ${nombreApp(d.app!, c)} con tu pedido escrito: revísalo y envíalo.`, delegar: { a: "app", app: d.app!, pedido: d.pedido! } };
    case "programa.pedir":
      return { texto: "Te llevo a «Programas» con tu pedido escrito: te propondrá la orden y la corre si dices que sí.", delegar: { a: "programas", pedido: d.pedido! } };
    case "shady.pedir":
      return { texto: "Le dejé tu pedido escrito a ShadyAI: revísalo y envíalo.", delegar: { a: "shady", pedido: d.pedido! } };
  }
  throw new Error("No sé hacer eso todavía.");
}
