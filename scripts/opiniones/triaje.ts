/**
 * Ordenar solo los mensajes de «Cuéntanos» (docs/OPINIONES.md). Lo usa scripts/opiniones/triar.ts, una
 * vez al día en la PC del dueño. Lo automático sólo clasifica, junta, cuenta y sincroniza estados:
 * **nunca publica una idea nueva ni la aprueba**. Eso es del dueño, con `/opiniones revisar`.
 *
 * El texto del público es dato: no se ejecuta, no se pone en un comando (a `gh` le llega por stdin como
 * JSON) y nunca se copia al repo público. A kev le llega como el texto sobre el que decide (kev no tiene
 * herramientas: sólo elige entre opciones).
 */
import { createHash } from "node:crypto";

export const UMBRAL = 0.75;
const MAX_PUBLICOS = 30;
const MIN_TEXTO = 8;
const MARCA_INSTALACION = "<!-- geeper:instalacion=";

// ── Lo que se inyecta ───────────────────────────────────────────────────────────────────────────

/** La API de GitHub (con `gh` en la terminal del dueño, o una de mentira en las pruebas). */
export interface Gh {
  pedir(metodo: "GET" | "POST" | "PATCH", ruta: string, cuerpo?: unknown): Promise<unknown>;
}

export interface RespuestaKev {
  choice?: string;
  confidence?: number;
}

/** kev: elige una opción por pregunta, con su confianza. */
export interface Kev {
  decidir(texto: string, preguntas: Record<string, { type: "choice"; instructions: string; criteria: Record<string, string> }>): Promise<Record<string, RespuestaKev>>;
}

export interface OpcionesTriaje {
  buzon: string;
  publico: string;
  ensayo: boolean;
  gh: Gh;
  /** Null si kev no está: entonces no se toca nada que necesite clasificar. */
  kev: Kev | null;
  ahora?: () => Date;
  /** Cuánto puede subir «Lo pidieron» de una idea en una vuelta (por defecto TOPE_SUBIDA). */
  topeSubida?: number;
  /** El flujo automático exige una versión antes de avisar de una entrega. */
  exigirVersion?: boolean;
}

// ── Issues ──────────────────────────────────────────────────────────────────────────────────────

interface IssueGh {
  number: number;
  title: string;
  body?: string | null;
  state: "open" | "closed";
  state_reason?: string | null;
  labels: (string | { name?: string })[];
  created_at: string;
  closed_at?: string | null;
  pull_request?: unknown;
}

export interface Mensaje {
  numero: number;
  tipo: string;
  texto: string;
  /** El archivo que la persona adjuntó, sin la cita («» si no trajo). */
  adjunto: string;
  huella: string;
  ref?: number;
  trabajo?: { tipo?: string; etapa?: string; error?: string };
  valoracion?: string;
  etiquetas: string[];
  cuerpo: string;
  estado: "open" | "closed";
  creado: string;
}

const nombres = (i: IssueGh) => i.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean);

/** Lee un issue del buzón: el texto (sin la cita), el bloque JSON del contexto y la huella de la instalación. */
export function leerMensaje(i: IssueGh): Mensaje {
  const cuerpo = i.body ?? "";
  const etiquetas = nombres(i);
  const tipo = etiquetas.find((e) => e.startsWith("tipo:"))?.slice(5) ?? "desconocido";
  const huella = /<!-- geeper:instalacion=([0-9a-f]{64}) -->/.exec(cuerpo.slice(cuerpo.lastIndexOf(MARCA_INSTALACION)))?.[1] ?? "";
  const bloque = /```json\n([\s\S]*?)\n```/.exec(cuerpo)?.[1];
  let datos: { ref?: unknown; contexto?: { trabajo?: Mensaje["trabajo"]; valoracion?: unknown } } = {};
  try {
    datos = bloque ? (JSON.parse(bloque.replace(/​/g, "")) as typeof datos) : {};
  } catch {
    // Un bloque roto no detiene el triaje: el mensaje se lee sin contexto.
  }
  const antes = cuerpo.split(/\n\n(?:\*\*Contacto|```json)/)[0] ?? "";
  const texto = antes === "_(sin texto)_" ? "" : antes.split("\n").map((l) => l.replace(/^> ?/, "")).join("\n").replace(/​/g, "").trim();
  const bloqueAdjunto = /<details><summary>Archivo adjunto: \.[a-z]+[^<]*<\/summary>\n\n([\s\S]*?)\n\n<\/details>/.exec(cuerpo)?.[1] ?? "";
  const adjunto = bloqueAdjunto.split("\n").map((l) => l.replace(/^> ?/, "")).join("\n").replace(/​/g, "").trim();
  return {
    numero: i.number,
    tipo,
    texto,
    adjunto,
    huella,
    ref: typeof datos.ref === "number" ? datos.ref : undefined,
    trabajo: datos.contexto?.trabajo,
    valoracion: typeof datos.contexto?.valoracion === "string" ? datos.contexto.valoracion : undefined,
    etiquetas,
    cuerpo,
    estado: i.state,
    creado: i.created_at,
  };
}

/** Para comparar repetidos: minúsculas, sin acentos ni signos. */
export const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Lo que un motivo puede decir dentro de una marca: una línea, sin «<» ni «>». */
const motivoSeguro = (t: string) => t.replace(/[\n\r<>]/g, " ").replace(/-{2,}/g, "–").slice(0, 200).trim();

/** Quita y pone marcas al final del cuerpo (después de la huella; ahí sólo escribe el triaje). */
export function conMarca(cuerpo: string, nombre: "publico" | "motivo", valor: string): string {
  const desde = cuerpo.lastIndexOf(MARCA_INSTALACION);
  const cabeza = desde < 0 ? cuerpo : cuerpo.slice(0, desde);
  const cola = desde < 0 ? "" : cuerpo.slice(desde).replace(new RegExp(`\\n?<!-- geeper:${nombre}=[^\\n]*? -->`, "g"), "");
  return `${cabeza}${cola}\n<!-- geeper:${nombre}=${nombre === "motivo" ? motivoSeguro(valor) : valor} -->`;
}

/** Cambia las etiquetas de estado: quita `nuevo`, el estado anterior y las que se reemplazan. */
export function etiquetasCon(actuales: string[], poner: string[], quitarPrefijos: string[] = []): string[] {
  const prefijos = new Set(poner.map((p) => (p.includes(":") ? `${p.split(":")[0]}:` : p)));
  for (const q of quitarPrefijos) prefijos.add(q);
  const quedan = actuales.filter((e) => e !== "nuevo" && e !== "para-revisar" && e !== "revisar-a-mano" && ![...prefijos].some((p) => (p.endsWith(":") ? e.startsWith(p) : e === p)));
  return [...new Set([...quedan, ...poner])];
}

// ── Preguntas a kev ─────────────────────────────────────────────────────────────────────────────

export const CLASES = {
  error: "Algo de Geeper no funciona o falla",
  idea: "Pide algo nuevo o una mejora",
  duda: "Pregunta cómo hacer algo",
  elogio: "Sólo agradece o dice que le gusta",
  ruido: "No se entiende, es una prueba, spam o no tiene que ver con Geeper",
};
export const AREAS = {
  "crear-video": "Crear un video nuevo desde una idea o un tema",
  editar: "Editar un video: escenas, cortes, música, efectos",
  subtitulos: "Subtítulos y textos en pantalla",
  voz: "Voces, narración y doblaje",
  clips: "Sacar clips de un video largo o un directo",
  avatares: "Avatares y presentadores",
  anuncios: "Anuncios y campañas",
  publicar: "Publicar en redes y cuentas",
  instalar: "Instalar Geeper, el equipo, la tarjeta de video, lentitud",
  web: "Geeper en la web o en el teléfono",
  juegos: "Juegos",
  "3d": "Escenas 3D y objetos 3D",
  otra: "Otra cosa",
};
export const GRAVEDADES = {
  "no-puedo-trabajar": "No puede usar Geeper o perdió su trabajo",
  molesta: "Molesta pero puede seguir",
  detalle: "Un detalle chico o algo de gusto",
};

type Clase = keyof typeof CLASES;

/** Los mensajes con archivo llevan `con-archivo`: de ahí sale un plan de implementación. */
const conArchivo = (m: Mensaje) => (m.adjunto ? ["con-archivo"] : []);

function textoParaKev(m: Mensaje): string {
  const partes = [m.texto];
  // Del archivo basta el comienzo para clasificar: kev decide con el sentido, no con cada paso.
  if (m.adjunto) partes.push(`Archivo adjunto:\n${m.adjunto.slice(0, 3000)}`);
  if (m.trabajo?.error) partes.push(`Error del trabajo (${m.trabajo.tipo ?? ""}, ${m.trabajo.etapa ?? ""}): ${m.trabajo.error}`);
  return partes.filter(Boolean).join("\n").slice(0, 6000);
}

// ── El triaje ───────────────────────────────────────────────────────────────────────────────────

export interface Accion {
  repo: "buzon" | "publico";
  numero: number;
  que: string;
}

export interface Resultado {
  llegaron: number;
  votos: number;
  usos: number;
  gustos: { bien: number; mal: number };
  descartados: number;
  juntados: number;
  paraRevisar: number;
  revisarAMano: number;
  sincronizados: number;
  sinKev: number;
  acciones: Accion[];
  /** Para el resumen: lo que espera al dueño. Sin el texto del público (lo lee en el buzón, como dato). */
  espera: { numero: number; clase?: string; area?: string; gravedad?: string; archivo?: boolean; parecido?: number }[];
  /** Lo que salió raro y conviene mirar (errores de un mensaje, topes alcanzados). */
  avisos: string[];
}

const REPO = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
/** Cuánto puede subir «Lo pidieron N» de una idea en una sola vuelta sin que el dueño lo mire. */
export const TOPE_SUBIDA = 20;
const MAX_BUZON = 5000;
/** Sólo ideas y fallos que publicó el dueño (llevan `idea`, `bug` o `area:*`): nada se escribe en issues de otros. */
const delDueno = (i: IssueGh) => nombres(i).some((e) => e === "idea" || e === "bug" || e.startsWith("area:"));
const marcadas = (cuerpo: string) => Number(/<!-- geeper:personas=(\d+) -->/.exec(cuerpo)?.[1] ?? 0);

async function listar(gh: Gh, repo: string, consulta: string, max = 1000): Promise<IssueGh[]> {
  const todos: IssueGh[] = [];
  for (let pagina = 1; todos.length < max; pagina++) {
    const lista = (await gh.pedir("GET", `/repos/${repo}/issues?${consulta}&per_page=100&page=${pagina}`)) as IssueGh[];
    if (!Array.isArray(lista)) break;
    todos.push(...lista.filter((i) => !i.pull_request));
    if (lista.length < 100) break;
  }
  return todos.slice(0, max);
}

type Cambios = { labels?: string[]; body?: string; state?: "open" | "closed"; state_reason?: string };
type ExtraCierre = { labels?: string[]; motivo?: string; publico?: number; cerrar?: boolean };

/** Lo que comparten los pasos de una vuelta del triaje. */
interface Vuelta {
  o: OpcionesTriaje;
  r: Resultado;
  mes: string;
  ahora: Date;
  todos: Mensaje[];
  publicosAbiertos: IssueGh[];
  abiertoPublico: Map<number, IssueGh>;
  /** Ideas públicas a las que se sumó alguien en esta vuelta: se recuenta su línea «Lo pidieron». */
  recontar: Set<number>;
  yaVistos: Map<string, number>; // huella + texto normalizado → primer número
  editar(repo: "buzon" | "publico", numero: number, que: string, cambios: Cambios): Promise<void>;
  cerrarComo(m: Mensaje, estado: "descartada" | "en-lista" | "recibida", que: string, extra?: ExtraCierre): Promise<void>;
}

const claveDe = (m: Mensaje) => `${m.huella}|${normalizar(m.texto)}|${m.trabajo?.error ?? ""}`;
const archivoDe = (m: Mensaje) => (m.adjunto ? { archivo: true } : {});

/** Si un mensaje falla (GitHub o kev), queda «a mano» y la vuelta sigue con los demás. */
async function aMano(v: Vuelta, m: Mensaje, e: unknown) {
  v.r.revisarAMano++;
  v.r.avisos.push(`#${m.numero}: ${e instanceof Error ? e.message.slice(0, 120) : "falló"}; quedó para revisar a mano.`);
  v.r.espera.push({ numero: m.numero, ...archivoDe(m) });
  try {
    m.etiquetas = etiquetasCon(m.etiquetas, ["revisar-a-mano", ...conArchivo(m)]);
    await v.editar("buzon", m.numero, "falló: a mano", { labels: m.etiquetas });
  } catch {
    // Si GitHub tampoco responde, sigue «nuevo» y se intenta la próxima vuelta.
  }
}

async function atenderVoto(v: Vuelta, m: Mensaje) {
  v.r.votos++;
  const ref = m.ref;
  const repetido = v.todos.some((x) => x !== m && x.tipo === "voto" && x.ref === ref && x.huella === m.huella && !x.etiquetas.includes("nuevo") && x.etiquetas.includes(`publico:${ref}`));
  if (ref === undefined || !v.abiertoPublico.has(ref)) await v.cerrarComo(m, "descartada", "voto a una idea que ya no está abierta", { motivo: "Esa idea ya no está abierta", cerrar: true });
  else if (repetido) await v.cerrarComo(m, "descartada", `voto repetido a #${ref}`, { motivo: "Ya habías apoyado esta idea", cerrar: true });
  else {
    await v.cerrarComo(m, "en-lista", `voto a #${ref}`, { labels: [`publico:${ref}`], publico: ref, cerrar: true });
    v.recontar.add(ref);
  }
}

async function atenderGusto(v: Vuelta, m: Mensaje) {
  if (m.valoracion === "mal") v.r.gustos.mal++;
  else v.r.gustos.bien++;
  await v.cerrarComo(m, "recibida", `valoración (${m.valoracion ?? "?"})`, { labels: [`gusto:${m.valoracion === "mal" ? "mal" : "bien"}`, `mes:${v.mes}`], cerrar: true });
}

/** Voto, uso o gusto se resuelven sin kev. Devuelve false si el mensaje es otra cosa. */
async function atenderSencillo(v: Vuelta, m: Mensaje): Promise<boolean> {
  if (m.tipo === "voto") await atenderVoto(v, m);
  else if (m.tipo === "uso") {
    v.r.usos++;
    await v.cerrarComo(m, "recibida", `conteos de ${v.mes}`, { labels: [`uso:${v.mes}`], cerrar: true });
  } else if (m.tipo === "gusto") await atenderGusto(v, m);
  else return false;
  return true;
}

/** Descarta lo vacío o repetido. Devuelve true si el mensaje sigue para clasificar. */
async function pasaFiltros(v: Vuelta, m: Mensaje): Promise<boolean> {
  const clave = claveDe(m);
  const vacio = normalizar(m.texto).length < MIN_TEXTO && !m.adjunto && !(m.tipo === "error" && m.trabajo?.error);
  if (vacio) {
    v.r.descartados++;
    await v.cerrarComo(m, "descartada", "vacío o muy corto", { motivo: "No se entendió", cerrar: true });
    return false;
  }
  if (v.yaVistos.has(clave)) {
    v.r.descartados++;
    await v.cerrarComo(m, "descartada", `repetido de #${v.yaVistos.get(clave)}`, { motivo: "Ya lo habías enviado", cerrar: true });
    return false;
  }
  v.yaVistos.set(clave, m.numero);
  return true;
}

/** Primera pasada: lo que se resuelve sin kev. Devuelve lo que falta clasificar. */
async function resolverSinKev(v: Vuelta, nuevos: Mensaje[]): Promise<Mensaje[]> {
  const porClasificar: Mensaje[] = [];
  for (const m of nuevos) {
    try {
      if (await atenderSencillo(v, m)) continue;
      if (await pasaFiltros(v, m)) porClasificar.push(m);
    } catch (e) {
      await aMano(v, m, e);
    }
  }
  return porClasificar;
}

type Decision = { clase: Clase; area: string; gravedad: string };

/** Las tres preguntas a kev; null si alguna no llega al umbral de confianza. */
async function preguntarClasificacion(kev: Kev, m: Mensaje): Promise<Decision | null> {
  const resp = await kev.decidir(textoParaKev(m), {
    clase: { type: "choice", instructions: "¿Qué es este mensaje que alguien le mandó a Geeper, un estudio de video?", criteria: CLASES },
    area: { type: "choice", instructions: "¿De qué parte de Geeper habla?", criteria: AREAS },
    gravedad: { type: "choice", instructions: "¿Cuánto le afecta a la persona?", criteria: GRAVEDADES },
  });
  const seguro = (k: string, opciones: object) => {
    const a = resp[k];
    return a?.choice && Object.hasOwn(opciones, a.choice) && (a.confidence ?? 0) >= UMBRAL ? a.choice : null;
  };
  const clase = seguro("clase", CLASES) as Clase | null;
  const area = seguro("area", AREAS);
  const gravedad = seguro("gravedad", GRAVEDADES);
  return clase && area && gravedad ? { clase, area, gravedad } : null;
}

/** ¿Es lo mismo que una idea o un fallo público abierto de esa área? Devuelve su número o null. */
async function buscarIgual(v: Vuelta, kev: Kev, m: Mensaje, area: string): Promise<number | null> {
  const candidatos = v.publicosAbiertos.filter((i) => nombres(i).includes(`area:${area}`)).slice(0, MAX_PUBLICOS);
  if (!candidatos.length) return null;
  const criterios: Record<string, string> = { ninguna: "No es lo mismo que ninguna de las otras" };
  for (const c of candidatos) criterios[`n${c.number}`] = c.title.slice(0, 160);
  const d = (await kev.decidir(textoParaKev(m), { igual: { type: "choice", instructions: "¿Este mensaje pide lo mismo que alguno de estos?", criteria: criterios } })).igual;
  if (d?.choice && d.choice !== "ninguna" && Object.hasOwn(criterios, d.choice) && (d.confidence ?? 0) >= UMBRAL) return Number(d.choice.slice(1));
  return null;
}

async function clasificar(v: Vuelta, kev: Kev, m: Mensaje) {
  const decision = await preguntarClasificacion(kev, m);
  if (!decision) {
    v.r.revisarAMano++;
    m.etiquetas = etiquetasCon(m.etiquetas, ["revisar-a-mano", ...conArchivo(m)]);
    await v.editar("buzon", m.numero, "kev no está seguro: a mano", { labels: m.etiquetas });
    v.r.espera.push({ numero: m.numero, ...archivoDe(m) });
    return;
  }
  const { clase, area, gravedad } = decision;
  const etiquetas = [`clase:${clase}`, `area:${area}`, `gravedad:${gravedad}`];
  if (clase === "ruido") {
    v.r.descartados++;
    await v.cerrarComo(m, "descartada", "ruido", { labels: etiquetas, motivo: "No se entendió", cerrar: true });
    return;
  }
  if (clase === "elogio") {
    await v.cerrarComo(m, "recibida", "elogio", { labels: etiquetas, cerrar: true });
    return;
  }
  const igual = await buscarIgual(v, kev, m, area);
  // Con un archivo no se junta solo: su plan tiene que llegar a quien revisa (puede sumarse a esa idea).
  if (igual !== null && !m.adjunto) {
    v.r.juntados++;
    await v.cerrarComo(m, "en-lista", `es lo mismo que #${igual} del público`, { labels: [...etiquetas, `publico:${igual}`], publico: igual });
    v.recontar.add(igual);
    return;
  }
  v.r.paraRevisar++;
  m.etiquetas = etiquetasCon(m.etiquetas, [...etiquetas, "para-revisar", ...conArchivo(m)]);
  await v.editar("buzon", m.numero, `para revisar (${clase}, ${area}, ${gravedad})${m.adjunto ? " con archivo" : ""}`, { labels: m.etiquetas });
  v.r.espera.push({ numero: m.numero, clase, area, gravedad, ...archivoDe(m), ...(igual !== null ? { parecido: igual } : {}) });
}

async function clasificarConKev(v: Vuelta, porClasificar: Mensaje[]) {
  for (const m of porClasificar) {
    if (!v.o.kev) {
      v.r.sinKev++;
      continue;
    }
    try {
      await clasificar(v, v.o.kev, m);
    } catch (e) {
      await aMano(v, m, e);
    }
  }
}

/**
 * «Lo pidieron N personas»: instalaciones distintas que apoyan cada idea pública. Se revisan todas (no
 * sólo las tocadas hoy), así una vuelta cortada a medias se corrige en la siguiente.
 */
async function actualizarPersonas(v: Vuelta) {
  const { o, r } = v;
  for (const publico of v.publicosAbiertos) {
    const n = publico.number;
    const personas = new Set(v.todos.filter((m) => m.etiquetas.includes(`publico:${n}`) && !m.etiquetas.includes("estado:descartada")).map((m) => m.huella)).size;
    const yaMarcadas = marcadas(publico.body ?? "");
    if (personas === yaMarcadas || (personas === 0 && !v.recontar.has(n))) continue;
    if (personas - yaMarcadas > (o.topeSubida ?? TOPE_SUBIDA)) {
      r.avisos.push(`#${n} del público subiría de ${yaMarcadas} a ${personas} personas de una vez: no lo cambié. Míralo en el buzón (publico:${n}); si está bien, corre el triaje con --sin-tope.`);
      continue;
    }
    try {
      // Se lee de nuevo justo antes de escribir, para no pisar lo que el dueño haya cambiado mientras tanto.
      const fresco = o.ensayo ? publico : ((await o.gh.pedir("GET", `/repos/${o.publico}/issues/${n}`)) as IssueGh);
      if (fresco.state !== "open") continue;
      await v.editar("publico", n, `ahora lo pidieron ${personas}`, { body: conPersonas(fresco.body ?? "", personas) });
    } catch (e) {
      r.avisos.push(`#${n} del público: no pude actualizar «Lo pidieron» (${e instanceof Error ? e.message.slice(0, 80) : "falló"}).`);
    }
  }
}

/** Hacia atrás: una idea pública cerrada cierra los mensajes del buzón que se sumaron a ella. */
async function sincronizarCerradas(v: Vuelta) {
  const desde = new Date(v.ahora.getTime() - 60 * 24 * 3600_000).toISOString();
  const cerrados = (await listar(v.o.gh, v.o.publico, `state=closed&since=${desde}`, 500)).filter(delDueno);
  for (const p of cerrados) {
    const hecho = p.state_reason !== "not_planned";
    const version = nombres(p).find((e) => /^version:\d+\.\d+\.\d+$/.test(e));
    if (hecho && v.o.exigirVersion && !version) continue;
    const motivo = /<!-- geeper:motivo=([^\n<>]{1,200}?) -->/.exec(p.body ?? "")?.[1] ?? "No está en los planes por ahora";
    for (const m of v.todos.filter((x) => x.etiquetas.includes(`publico:${p.number}`) && !x.etiquetas.includes("estado:hecha") && !x.etiquetas.includes("estado:descartada"))) {
      v.r.sincronizados++;
      if (hecho) {
        m.etiquetas = etiquetasCon(m.etiquetas, ["estado:hecha", ...(version ? [version] : [])], ["version:"]);
        await v.editar("buzon", m.numero, `#${p.number} ya está${version ? ` (${version})` : ""}`, { labels: m.etiquetas, state: "closed" });
      } else await v.cerrarComo(m, "descartada", `#${p.number} no se hará`, { motivo, cerrar: true });
    }
  }
}

/** Arma la vuelta: lee el buzón y lo público, y deja listas las funciones que escriben. */
async function prepararVuelta(o: OpcionesTriaje, r: Resultado): Promise<{ v: Vuelta; nuevos: Mensaje[] }> {
  const ahora = (o.ahora ?? (() => new Date()))();
  const editar: Vuelta["editar"] = async (repo, numero, que, cambios) => {
    r.acciones.push({ repo, numero, que });
    if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${repo === "buzon" ? o.buzon : o.publico}/issues/${numero}`, cambios);
  };
  const cerrarComo: Vuelta["cerrarComo"] = (m, estado, que, extra = {}) => {
    let body = m.cuerpo;
    if (extra.publico !== undefined) body = conMarca(body, "publico", String(extra.publico));
    if (extra.motivo) body = conMarca(body, "motivo", extra.motivo);
    const labels = etiquetasCon(m.etiquetas, [`estado:${estado}`, ...(extra.labels ?? [])]);
    const cambiaCuerpo = body !== m.cuerpo;
    m.etiquetas = labels;
    m.cuerpo = body;
    return editar("buzon", m.numero, que, { labels, ...(cambiaCuerpo ? { body } : {}), ...(extra.cerrar ? { state: "closed" } : {}) });
  };

  // Todo el buzón (abiertos y cerrados): para votos repetidos, repetidos de la misma instalación y conteos.
  // Los nuevos se piden aparte, así nunca quedan fuera por el tope de la historia.
  const nuevosCrudos = await listar(o.gh, o.buzon, "state=open&labels=nuevo&sort=created&direction=asc", 1000);
  const historia = await listar(o.gh, o.buzon, "state=all&sort=created&direction=desc", MAX_BUZON);
  if (historia.length >= MAX_BUZON) r.avisos.push(`El buzón pasa de ${MAX_BUZON} mensajes: los repetidos y votos sólo se comparan con los más recientes. Conviene archivar los viejos.`);
  const porNumero = new Map([...historia, ...nuevosCrudos].map((i) => [i.number, i]));
  const todos = [...porNumero.values()].map(leerMensaje).sort((a, b) => a.numero - b.numero);
  const nuevos = todos.filter((m) => m.etiquetas.includes("nuevo") && m.estado === "open");
  r.llegaron = nuevos.length;
  const publicosAbiertos = (await listar(o.gh, o.publico, "state=open", 1000)).filter(delDueno);
  const yaVistos = new Map<string, number>();
  for (const m of todos) {
    if (m.etiquetas.includes("nuevo")) continue;
    if (m.texto || m.trabajo?.error) yaVistos.set(claveDe(m), m.numero);
  }
  const v: Vuelta = { o, r, mes: ahora.toISOString().slice(0, 7), ahora, todos, publicosAbiertos, abiertoPublico: new Map(publicosAbiertos.map((i) => [i.number, i])), recontar: new Set(), yaVistos, editar, cerrarComo };
  return { v, nuevos };
}

export async function triar(o: OpcionesTriaje): Promise<Resultado> {
  if (!REPO.test(o.buzon) || !REPO.test(o.publico)) throw new Error("GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO tienen la forma dueño/repo.");
  if (o.buzon.toLowerCase() === o.publico.toLowerCase()) throw new Error("El buzón y el repo público no pueden ser el mismo.");
  const r: Resultado = { llegaron: 0, votos: 0, usos: 0, gustos: { bien: 0, mal: 0 }, descartados: 0, juntados: 0, paraRevisar: 0, revisarAMano: 0, sincronizados: 0, sinKev: 0, acciones: [], espera: [], avisos: [] };
  const { v, nuevos } = await prepararVuelta(o, r);
  await clasificarConKev(v, await resolverSinKev(v, nuevos));
  await actualizarPersonas(v);
  await sincronizarCerradas(v);
  return r;
}

/** La línea visible «Lo pidieron N personas» y su marca, en el cuerpo de una idea pública. */
export function conPersonas(cuerpo: string, n: number): string {
  const linea = `**Lo pidieron ${n} ${n === 1 ? "persona" : "personas"}** desde Geeper.\n<!-- geeper:personas=${n} -->`;
  const re = /\*\*Lo pidieron \d+ personas?\*\* desde Geeper\.\n<!-- geeper:personas=\d+ -->/;
  return re.test(cuerpo) ? cuerpo.replace(re, linea) : `${cuerpo.trimEnd()}\n\n${linea}`;
}

/** El resumen para el dueño (ultimo.md): números y etiquetas, nunca el texto del público. */
export function resumenMd(r: Resultado, o: { buzon: string; ensayo: boolean; cuando: Date; aviso?: string }): string {
  const l = [
    `# Opiniones: ${o.cuando.toISOString().slice(0, 16).replace("T", " ")}${o.ensayo ? " (ensayo: no se cambió nada)" : ""}`,
    "",
    ...(o.aviso ? [`> ${o.aviso}`, ""] : []),
    ...r.avisos.map((a) => `> ⚠ ${a}`),
    ...(r.avisos.length ? [""] : []),
    `- Llegaron: ${r.llegaron} (votos ${r.votos}, conteos ${r.usos}, valoraciones 👍 ${r.gustos.bien} / 👎 ${r.gustos.mal})`,
    `- Juntados con una idea pública: ${r.juntados}`,
    `- Descartados (vacíos, repetidos o ruido): ${r.descartados}`,
    `- Ideas públicas cerradas que cerraron mensajes: ${r.sincronizados}`,
    `- Para revisar: ${r.paraRevisar} · a mano: ${r.revisarAMano}${r.sinKev ? ` · sin clasificar (kev no estaba): ${r.sinKev}` : ""}`,
    "",
  ];
  if (r.espera.length) {
    l.push("## Te esperan (`/opiniones revisar`)", "");
    // Primero los que traen archivo: de ellos sale un plan de implementación.
    const orden = [...r.espera].sort((a, b) => Number(!!b.archivo) - Number(!!a.archivo));
    for (const e of orden) {
      const extra = [e.archivo ? "📎 con archivo: armar el plan" : "", e.parecido ? `parecido a #${e.parecido} del público` : ""].filter(Boolean).join(" · ");
      l.push(`- ${o.buzon}#${e.numero} ${e.clase ? `${e.clase} · ${e.area} · ${e.gravedad}` : "a mano"}${extra ? ` · ${extra}` : ""}`);
    }
    l.push("");
  }
  if (o.ensayo && r.acciones.length) {
    l.push("## Lo que haría", "");
    for (const a of r.acciones) l.push(`- ${a.repo} #${a.numero}: ${a.que}`);
    l.push("");
  }
  return l.join("\n");
}

/** Huella de una instalación como la pone el relevo (para las pruebas y ejemplos). */
export const huellaDe = (instalacion: string) => createHash("sha256").update(instalacion.toLowerCase()).digest("hex");

// ── Órdenes del dueño (las usa la skill /opiniones con scripts/opiniones/buzon.ts) ──────────────

/**
 * Suma mensajes del buzón a una idea pública que el dueño ya creó o eligió: los marca «en la lista» con
 * `publico:N` y sube la línea «Lo pidieron N personas» de esa idea. No copia nada del buzón al público.
 */
export async function enlazar(o: Pick<OpcionesTriaje, "buzon" | "publico" | "gh" | "ensayo">, publico: number, numeros: number[]): Promise<Accion[]> {
  if (!REPO.test(o.buzon) || !REPO.test(o.publico)) throw new Error("Los repos tienen la forma dueño/repo.");
  const acciones: Accion[] = [];
  const idea = (await o.gh.pedir("GET", `/repos/${o.publico}/issues/${publico}`)) as IssueGh;
  if (idea.state !== "open") throw new Error(`La idea #${publico} no está abierta.`);
  for (const n of numeros) {
    const m = leerMensaje((await o.gh.pedir("GET", `/repos/${o.buzon}/issues/${n}`)) as IssueGh);
    const labels = etiquetasCon(m.etiquetas, ["estado:en-lista", `publico:${publico}`], ["publico:"]);
    acciones.push({ repo: "buzon", numero: n, que: `sumado a #${publico}` });
    if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${o.buzon}/issues/${n}`, { labels, body: conMarca(m.cuerpo, "publico", String(publico)) });
  }
  const todos = (await listar(o.gh, o.buzon, `state=all&labels=${encodeURIComponent(`publico:${publico}`)}`, 5000)).map(leerMensaje);
  const huellas = new Set(todos.filter((m) => !m.etiquetas.includes("estado:descartada")).map((m) => m.huella));
  // En ensayo los recién sumados todavía no tienen la etiqueta: se cuentan igual.
  if (o.ensayo) for (const n of numeros) huellas.add(`ensayo-${n}`);
  acciones.push({ repo: "publico", numero: publico, que: `ahora lo pidieron ${huellas.size}` });
  if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${o.publico}/issues/${publico}`, { body: conPersonas(idea.body ?? "", huellas.size) });
  return acciones;
}

/** Cierra un mensaje del buzón como «No se hará», con el motivo que verá la persona en su app. */
export async function descartar(o: Pick<OpcionesTriaje, "buzon" | "gh" | "ensayo">, numero: number, motivo: string): Promise<Accion> {
  if (!REPO.test(o.buzon)) throw new Error("El buzón tiene la forma dueño/repo.");
  if (!motivoSeguro(motivo)) throw new Error("Falta el motivo.");
  const m = leerMensaje((await o.gh.pedir("GET", `/repos/${o.buzon}/issues/${numero}`)) as IssueGh);
  const labels = etiquetasCon(m.etiquetas, ["estado:descartada"]);
  if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${o.buzon}/issues/${numero}`, { labels, body: conMarca(m.cuerpo, "motivo", motivo), state: "closed" });
  return { repo: "buzon", numero, que: `no se hará: ${motivoSeguro(motivo)}` };
}

// ── Publicar una propuesta (la usa /opiniones revisar con el «sí» del dueño) ────────────────────

export const TITULO_PLAN = "## Plan de implementación";
const SECCIONES_PLAN = ["Qué se pide", "Pasos", "Pruebas"];

/** Frases del público de 60 o más caracteres: si aparecen igual en el texto público, se copiaron. */
function frasesDe(m: Mensaje): string[] {
  return [m.texto, m.adjunto]
    .flatMap((t) => t.split(/[\n.!?]+/))
    .map(normalizar)
    .filter((f) => f.length >= 60);
}

/**
 * Lo que impide publicar un título y un cuerpo en el repo público: datos de la persona, marcas, frases
 * copiadas de los mensajes y, si alguno trae archivo, el plan de implementación (con sus partes).
 */
export function problemasPublicos(titulo: string, cuerpo: string, mensajes: Mensaje[]): string[] {
  const p: string[] = [];
  const todo = `${titulo}\n${cuerpo}`;
  if (!titulo.trim() || titulo.length > 120) p.push("El título va de 1 a 120 caracteres.");
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(todo)) p.push("Tiene un correo.");
  if (/\b[a-z][a-z0-9+.-]*:\/\//i.test(todo)) p.push("Tiene un enlace.");
  if (/(^|[^\w.+-])@[\w-]/.test(todo)) p.push("Tiene una mención con @.");
  if (/(^|[^\w&])#\d/.test(todo)) p.push("Nombra otro issue con #N: escríbelo con palabras.");
  if (todo.includes("‹…›")) p.push("Tiene un ‹…› del texto limpio: rehazlo con tus palabras.");
  if (/<!--|\*\*Contacto/i.test(todo)) p.push("Tiene marcas o el contacto del buzón.");
  if (/(?<![\w.])\+?\d[\d\s().-]{7,}\d(?![\w])/.test(todo.replace(/\d{4}-\d{2}-\d{2}/g, ""))) p.push("Tiene algo que parece un teléfono.");
  const publico = normalizar(todo);
  if (mensajes.some((m) => frasesDe(m).some((f) => publico.includes(f)))) p.push("Copia una frase de un mensaje: escríbelo con tus palabras.");
  if (mensajes.some((m) => m.adjunto)) {
    const plan = cuerpo.split(TITULO_PLAN)[1];
    if (plan === undefined) p.push(`Algún mensaje trae archivo: falta «${TITULO_PLAN}».`);
    else for (const s of SECCIONES_PLAN) if (!plan.includes(`**${s}`)) p.push(`Al plan le falta «${s}».`);
  }
  return p;
}

/** Pone (o cambia) la sección del plan en un cuerpo público, antes de «Lo pidieron N». */
export function conPlan(cuerpo: string, plan: string): string {
  const seccion = plan.slice(plan.indexOf(TITULO_PLAN)).trim();
  const desdeLinea = cuerpo.search(/\n*\*\*Lo pidieron \d+/);
  const [base, cola] = desdeLinea < 0 ? [cuerpo, ""] : [cuerpo.slice(0, desdeLinea), cuerpo.slice(desdeLinea)];
  const sinPlan = base.split(TITULO_PLAN)[0]!.trimEnd();
  return `${sinPlan ? `${sinPlan}\n\n` : ""}${seccion}${cola ? `\n\n${cola.trimStart()}` : ""}\n`;
}

export interface Propuesta {
  titulo: string;
  tipo: "idea" | "bug";
  area: string;
  /** Escrito por quien revisa, nunca copiado del buzón. Con archivo, lleva el plan. */
  cuerpo: string;
  /** Mensajes del buzón que se suman. */
  mensajes: number[];
  /** Sumar a una idea pública que ya existe (se le pone o cambia el plan) en vez de crear otra. */
  en?: number;
}

/**
 * Publica una propuesta ya aprobada por el dueño: comprueba que no lleve nada del público, crea el issue
 * público (o le pone el plan a uno que ya existe) y le suma los mensajes. Nunca pone «aprobada».
 */
export async function publicar(o: Pick<OpcionesTriaje, "buzon" | "publico" | "gh" | "ensayo">, p: Propuesta): Promise<Accion[]> {
  if (!REPO.test(o.buzon) || !REPO.test(o.publico)) throw new Error("Los repos tienen la forma dueño/repo.");
  if (!Object.hasOwn(AREAS, p.area)) throw new Error(`Área desconocida: ${p.area}. Son: ${Object.keys(AREAS).join(", ")}.`);
  if (!p.mensajes.length) throw new Error("Falta al menos un mensaje del buzón.");
  const mensajes: Mensaje[] = [];
  for (const n of p.mensajes) mensajes.push(leerMensaje((await o.gh.pedir("GET", `/repos/${o.buzon}/issues/${n}`)) as IssueGh));
  const problemas = problemasPublicos(p.en === undefined ? p.titulo : "título", p.cuerpo, mensajes);
  if (problemas.length) throw new Error(`No se publica:\n- ${problemas.join("\n- ")}`);

  const acciones: Accion[] = [];
  let numero: number;
  if (p.en !== undefined) {
    const idea = (await o.gh.pedir("GET", `/repos/${o.publico}/issues/${p.en}`)) as IssueGh;
    if (idea.state !== "open" || !delDueno(idea)) throw new Error(`#${p.en} no es una idea abierta publicada por el dueño.`);
    numero = p.en;
    if (p.cuerpo.includes(TITULO_PLAN)) {
      acciones.push({ repo: "publico", numero, que: "plan de implementación puesto" });
      if (!o.ensayo) await o.gh.pedir("PATCH", `/repos/${o.publico}/issues/${numero}`, { body: conPlan(idea.body ?? "", p.cuerpo) });
    }
  } else {
    const labels = [p.tipo, `area:${p.area}`];
    if (o.ensayo) numero = 0;
    else numero = Number(((await o.gh.pedir("POST", `/repos/${o.publico}/issues`, { title: p.titulo.trim(), body: `${p.cuerpo.trim()}\n`, labels })) as { number?: unknown }).number);
    if (!o.ensayo && (!Number.isSafeInteger(numero) || numero < 1)) throw new Error("GitHub no devolvió el número del issue.");
    acciones.push({ repo: "publico", numero, que: `creado: ${p.titulo.trim()}` });
    if (o.ensayo) {
      for (const n of p.mensajes) acciones.push({ repo: "buzon", numero: n, que: "se sumaría a la idea nueva" });
      return acciones;
    }
  }
  return [...acciones, ...(await enlazar(o, numero, p.mensajes))];
}
