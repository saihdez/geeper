import { DESTINOS } from "@/lib/destinos";
import { DENTRO_DEL_VIDEO, lineaParte, MAPA, textoMapa } from "@/lib/plataforma-mapa";
import { INICIO_RESUMEN } from "./contexto";
import { clasificar } from "./enrutador";

type Mensaje = { rol: "persona" | "ia"; texto: string };

// El asistente flotante adjunta la ubicación incluso en consultas ajenas a Geeper.
// Se conserva en el mensaje, pero no debe activar por sí sola el manual ni el acceso al repo.
function preguntas(mensajes: readonly Mensaje[]) {
  return mensajes.filter(m => m.rol === "persona").slice(-3).map(m =>
    m.texto.startsWith(INICIO_RESUMEN) ? "" :
    m.texto.replace(/\n\n\(Contexto: lo pido desde Geeper, en la página .+\)\s*$/, ""));
}

const rutas = Object.fromEntries(DESTINOS.map(d => [d.id, d.ruta]));
const partes = [
  ...Object.entries(MAPA).map(([id, parte]) => ({ parte, donde: rutas[id] ?? id, claves: id })),
  ...DENTRO_DEL_VIDEO.map(parte => ({ parte, donde: "en el video", claves: parte.palabras })),
];
const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const palabras = (s: string) => new Set(normalizar(s).match(/[a-z0-9]{3,}/g));
const indice = partes.map(({ parte, donde, claves }) => ({
  nombre: palabras(parte.nombre + " " + claves),
  descripcion: palabras(parte.que + " " + parte.cuando),
  linea: lineaParte(parte, donde),
}));
const menu = partes.map(({ parte, donde }) => parte.nombre + " (" + donde + ")").join(", ");
const comunes = palabras("como que con una por para del las los uso usar hago hacer quiero puedo esta este desde geeper video videos donde cuando hay despues");

/** Las consultas generales conservan el mapa completo. Para las concretas basta el índice y las secciones relevantes. */
export function mapaParaCharla(mensajes: readonly Mensaje[]): string {
  const recientes = preguntas(mensajes);
  const texto = recientes.join(" ");
  if (!/\b(geeper|shadyai|[a-z]+craft|editor de v[ií]deo|subt[ií]tulos|editar (un |el |mi )?v[ií]deo)\b/i.test(texto)) return "";
  const buscar = [...palabras(texto)].filter(p => !comunes.has(p));
  const relevantes = indice.map(f => ({
    linea: f.linea,
    puntos: buscar.reduce((n, p) => n + (f.nombre.has(p) ? 5 : f.descripcion.has(p) ? 1 : 0), 0),
  })).filter(f => f.puntos).sort((a, b) => b.puntos - a.puntos);
  if (!relevantes.length || /\b(todas las (secciones|opciones|herramientas)|mapa completo|todo lo que)\b/i.test(texto)) return textoMapa(rutas);
  return [menu, ...relevantes.slice(0, 4).map(f => f.linea)].join("\n");
}

/** Claude sólo necesita las herramientas de lectura si hay una consulta sobre proyectos. */
export function necesitaRepos(mensajes: readonly Mensaje[], repos: Record<string, string>): boolean {
  const nombres = new Set(Object.keys(repos).map(n => n.toLowerCase()));
  return preguntas(mensajes).some(texto =>
    clasificar([{ rol: "persona", texto }]).tipo === "codigo" ||
    /\b(repositorios?|repos|github|archivos?|proyectos?|implementa\w*|carpetas?|worktrees?|dependencias|arquitectura|codebase)\b/i.test(texto) ||
    texto.toLowerCase().split(/[^a-z0-9_.-]+/).some(n => nombres.has(n.replace(/\.$/, ""))));
}
