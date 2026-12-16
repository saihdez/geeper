/**
 * Ejecuta las manos del asistente (manos.ts) llamando a las mismas rutas de la API que usan los botones de cada
 * sección: misma validación, misma cola de la tarjeta y los mismos errores en palabras simples. Así el chat no tiene
 * funciones propias que se puedan separar de la app.
 */
import { POST as crearCampana } from "@/app/api/anuncios/route";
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
import { ARTCRAFT } from "./artcraft";
import { AVNAC } from "./avnac";
import { APPS_CRAFT } from "./craft-web";
import { db } from "./db";
import { slugEnUso } from "./estilo-negocio";
import { armarPaso, limpiarDatos, manoPorId, type Catalogo, type Datos, type ResultadoMano } from "./manos";
import { ESTILO_INICIAL } from "./presets";
import { obtenerRed } from "./redes";

type Ruta = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Llama a una ruta de la API por dentro (sin red) y devuelve su JSON, o lanza su error tal cual lo vería la persona. */
async function llamar<T>(ruta: unknown, url: string, cuerpo: object, params: Record<string, string> = {}): Promise<T> {
  const req = new Request(`http://geeper.local${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  const r = await (ruta as Ruta)(req, { params: Promise.resolve(params) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || "No se pudo hacer este paso.");
  return j;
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
  return { apps: [...apps].map(([id, nombre]) => ({ id, nombre })), cuentas: [...cuentas].map(([red, nombre]) => ({ red, nombre })) };
}

const nombreApp = (id: string, c: Catalogo) => c.apps.find((a) => a.id === id)?.nombre ?? id;

/** Hace un paso. `proyecto`: el video abierto o el que dejó el paso anterior. */
export async function hacerMano(id: string, datosPedidos: Datos, proyecto: string | null): Promise<ResultadoMano> {
  const m = manoPorId(id);
  if (!m) throw new Error("No sé hacer eso todavía.");
  const c = await catalogoManos();
  const paso = armarPaso(m, datosPedidos, c);
  if (paso.faltan.length) throw new Error(`Falta: ${paso.campos.filter((x) => paso.faltan.includes(x.clave)).map((x) => x.etiqueta).join(", ")}`);
  const d = limpiarDatos(m, datosPedidos, c);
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
    case "app.pedir":
      return { texto: `Te llevo a ${nombreApp(d.app!, c)} con tu pedido escrito: revísalo y envíalo.`, delegar: { a: "app", app: d.app!, pedido: d.pedido! } };
    case "programa.pedir":
      return { texto: "Te llevo a «Programas» con tu pedido escrito: te propondrá la orden y la corre si dices que sí.", delegar: { a: "programas", pedido: d.pedido! } };
    case "shady.pedir":
      return { texto: "Le dejé tu pedido escrito a ShadyAI: revísalo y envíalo.", delegar: { a: "shady", pedido: d.pedido! } };
  }
  throw new Error("No sé hacer eso todavía.");
}
