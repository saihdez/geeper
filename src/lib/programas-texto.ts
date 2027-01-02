/**
 * Partes puras de «Programas» (CLI-Anything), sin `node:`: las usan la página, las rutas y el worker.
 *
 * CLI-Anything (HKUDS, Apache-2.0) da a cada programa de escritorio una línea de comandos pensada para
 * agentes (`cli-anything-<programa>`), y CLI-Hub es su catálogo. Geeper los usa así (decisiones del
 * dueño, 2026-12-01):
 *  - La IA local traduce lo que pide la persona a una orden, Geeper la muestra en palabras y sólo corre
 *    cuando la persona pulsa «Hacerlo». Siempre por la cola; lo que usa la tarjeta, en su fila.
 *  - Un programa que no está en el catálogo no lo crea Geeper solo: le da a la persona la instrucción
 *    para Claude Code (`/cli-anything:cli-anything <repo>`) y, cuando el CLI existe, lo usa.
 */
import { z } from "zod";

export interface ProgramaCatalogo {
  name: string;
  display_name?: string;
  description?: string;
  requires?: string | null;
  homepage?: string | null;
  install_cmd?: string;
  entry_point?: string;
  skill_md?: string | null;
  category?: string;
  _source?: string;
}

/** Los programas que Geeper ya usa o que sirven para hacer videos, con qué hacen en palabras simples. */
export type GrupoPrograma = "Los que Geeper ya usa" | "Tus apps de Media" | "Video, sonido e imagen" | "Conexiones";
export const GRUPOS_PROGRAMAS: readonly GrupoPrograma[] = ["Los que Geeper ya usa", "Tus apps de Media", "Video, sonido e imagen", "Conexiones"];

export const DE_GEEPER: Record<string, { que: string; grupo: GrupoPrograma }> = {
  blender: { que: "Escenas 3D: abrir, cambiar y dibujar archivos de Blender.", grupo: "Los que Geeper ya usa" },
  comfyui: { que: "Recetas de imagen y video con IA (Workflows).", grupo: "Los que Geeper ya usa" },
  ollama: { que: "La IA de texto que usa Geeper: ver y cambiar modelos.", grupo: "Los que Geeper ya usa" },
  lmstudio: { que: "LM Studio, la IA de texto de esta computadora: ver, cargar, cambiar y bajar modelos, y hacerle preguntas.", grupo: "Los que Geeper ya usa" },
  videocaptioner: { que: "Subtítulos automáticos para un video.", grupo: "Los que Geeper ya usa" },
  kdenlive: { que: "Editar proyectos de Kdenlive y exportarlos.", grupo: "Video, sonido e imagen" },
  shotcut: { que: "Editar proyectos de Shotcut y exportarlos.", grupo: "Video, sonido e imagen" },
  openscreen: { que: "Grabaciones de pantalla con zoom y fondo bonito.", grupo: "Video, sonido e imagen" },
  "obs-studio": { que: "Escenas y grabaciones de OBS.", grupo: "Video, sonido e imagen" },
  audacity: { que: "Cortar, limpiar y mezclar audio.", grupo: "Video, sonido e imagen" },
  musescore: { que: "Partituras: transportar y exportar a audio o PDF.", grupo: "Video, sonido e imagen" },
  gimp: { que: "Retocar fotos.", grupo: "Video, sonido e imagen" },
  krita: { que: "Dibujo y pintura digital.", grupo: "Video, sonido e imagen" },
  inkscape: { que: "Dibujos vectoriales y logos (SVG).", grupo: "Video, sonido e imagen" },
  drawio: { que: "Diagramas y esquemas.", grupo: "Video, sonido e imagen" },
  mermaid: { que: "Diagramas a partir de texto.", grupo: "Video, sonido e imagen" },
  libreoffice: { que: "Documentos, hojas y presentaciones: crear y convertir a PDF.", grupo: "Video, sonido e imagen" },
  n8n: { que: "Automatizaciones entre apps.", grupo: "Conexiones" },
  obsidian: { que: "Notas de Obsidian: buscar y escribir.", grupo: "Conexiones" },
  notebooklm: { que: "Cuadernos de NotebookLM.", grupo: "Conexiones" },
  zoom: { que: "Reuniones y grabaciones de Zoom.", grupo: "Conexiones" },
  mailchimp: { que: "Listas y campañas de correo.", grupo: "Conexiones" },
};

/**
 * Programas que usan la tarjeta gráfica: corren en la fila de lo que usa toda la tarjeta y esperan el
 * candado (PC del dueño inestable con carga en la GPU).
 */
const USAN_TARJETA = new Set(["blender", "comfyui", "ollama", "lmstudio", "craft-anything", "unimol_tools", "videocaptioner", "magnific"]);
/** Ante la duda (un programa nuevo de IA o 3D que no está en la lista), con candado: sólo hace esperar. */
export const usaTarjeta = (nombre: string, categoria?: string | null) => USAN_TARJETA.has(nombre) || categoria === "ai" || categoria === "3d";

/**
 * Geeper sólo instala lo que va por pip (cada CLI en el entorno de CLI-Hub). Lo de npm, brew, go o un
 * `curl | bash` toca todo el equipo: eso se instala a mano o con Claude.
 */
export function instalablePorGeeper(p: Pick<ProgramaCatalogo, "install_cmd" | "_source">): boolean {
  // Las apps de Media (Craft de storytold): Geeper baja su versión de escritorio, verificada con SHA-256.
  if (p._source === "craft") return true;
  const c = p.install_cmd?.trim() ?? "";
  // cli-hub pasa el resto de la línea a pip: nada de otro índice de paquetes ni de encadenar comandos.
  return /^(python3? -m )?pip install /.test(c) && !/(\s-i\b|--index-url|--extra-index-url|--trusted-host|[;&|`$<>])/.test(c);
}

/**
 * Los argumentos de pip del `install_cmd` del catálogo, sin Git: cada `git+https://github.com/<dueño>/<repo>`
 * pasa a ser el .zip del repo que da GitHub (pip lo baja y lo instala igual, también con
 * `#subdirectory=`). Así se instala en computadoras sin Git, como un Windows recién instalado.
 */
export function argsPipSinGit(installCmd: string): string[] {
  const args = installCmd.trim().replace(/^(python3? -m )?pip install\s+/, "").split(/\s+/).filter(Boolean);
  return args.map((a) => {
    const m = /^git\+https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:@([^#\s]+))?(#.*)?$/.exec(a);
    if (!m) return a;
    const [, dueno, repo, ref, fragmento] = m;
    return `https://github.com/${dueno}/${repo}/archive/${ref ?? "HEAD"}.zip${fragmento ?? ""}`;
  });
}

/** En qué grupo de la página va un programa (null: en «Todos los demás»). */
export function grupoPrograma(p: Pick<ProgramaCatalogo, "name" | "_source">): GrupoPrograma | null {
  return DE_GEEPER[p.name]?.grupo ?? (p._source === "craft" ? "Tus apps de Media" : null);
}

/** Una orden del registro de una app Craft (`<app>-cli commands`). */
export interface ComandoApp { id: string; texto: string }

/**
 * Lee la lista de `<app>-cli commands`, que cada app escribe a su manera: un JSON con `id` (VectorCraft,
 * AniCraft), un JSON con `command` (Craft Anything) o una tabla de texto «id  nombre  menú» (PhotoCraft).
 */
export function leerComandosApp(salida: string): ComandoApp[] {
  const t = salida.trim();
  if (t.startsWith("[") || t.startsWith("{")) {
    try {
      const d = JSON.parse(t) as unknown;
      const lista = Array.isArray(d) ? d : ((d as { commands?: unknown }).commands ?? []);
      if (Array.isArray(lista)) {
        return lista.flatMap((o) => {
          if (!o || typeof o !== "object") return [];
          const r = o as Record<string, unknown>;
          const id = typeof r.id === "string" ? r.id : typeof r.command === "string" ? r.command : null;
          if (!id) return [];
          const partes = [r.label ?? r.title, r.summary, Array.isArray(r.menu) ? r.menu.join(" › ") : r.menu, r.params ? `params: ${String(r.params)}` : null];
          return [{ id, texto: partes.filter((x) => typeof x === "string" && x).join(" — ") }];
        });
      }
    } catch {
      /* no era JSON: se lee como tabla */
    }
  }
  return t.split("\n").flatMap((l) => {
    const m = /^([a-z][\w.-]*[.-][\w.-]+)\s{2,}(.*)$/i.exec(l.trim());
    return m ? [{ id: m[1]!, texto: m[2]!.replace(/\s{2,}/g, " — ").trim() }] : [];
  });
}

/** Palabras comunes del pedido en español → cómo se llaman en las órdenes (que están en inglés). */
const EN_INGLES: Record<string, string[]> = {
  abrir: ["open"], abre: ["open"], guardar: ["save"], guarda: ["save"], exportar: ["export"], exporta: ["export"], nuevo: ["new"], nueva: ["new"],
  crear: ["new", "create"], crea: ["new", "create"], texto: ["text", "type"], imagen: ["image", "place"], foto: ["image", "photo"], tamano: ["size", "resize"],
  recortar: ["crop", "trim"], recorta: ["crop"], girar: ["rotate"], gira: ["rotate"], voltear: ["flip"], capa: ["layer"], capas: ["layer"], filtro: ["filter"],
  brillo: ["brightness"], contraste: ["contrast"], desenfocar: ["blur"], desenfoque: ["blur"], color: ["color", "colour"], colores: ["color", "colour"],
  convertir: ["convert", "export"], convierte: ["convert", "export"], quitar: ["delete", "remove", "clear"], quita: ["delete", "remove"], borrar: ["delete", "clear"],
  fondo: ["background"], animacion: ["animation", "frame", "tween"], cuadro: ["frame"], cuadros: ["frame"], dibujo: ["draw", "shape", "path"], forma: ["shape"],
  linea: ["line", "stroke"], rectangulo: ["rectangle", "rect"], circulo: ["ellipse", "circle"], estrella: ["star"], escala: ["scale"], escalar: ["scale"],
  mover: ["move", "transform"], alinear: ["align"], agrupar: ["group"], pagina: ["page", "artboard"], tabla: ["table", "cell"], celda: ["cell"], hoja: ["sheet"],
  diapositiva: ["slide"], titulo: ["title", "text"], fuente: ["font"], letra: ["font", "type"], sonido: ["audio", "clip"], audio: ["audio"], volumen: ["volume", "gain"],
  cortar: ["cut", "split", "trim"], unir: ["merge", "join"], analizar: ["triage", "analyze", "inspect"], revisar: ["triage", "inspect"], informe: ["report"],
};

/**
 * Las órdenes que más tienen que ver con el pedido (por palabras del pedido, también traducidas al
 * inglés), para que la ayuda que lee la IA quepa en su contexto. Si nada coincide, las primeras.
 */
export function elegirComandos(lista: ComandoApp[], pedido: string, cuantos = 25): ComandoApp[] {
  const sin = (x: string) => x.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  const palabras = sin(pedido).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const buscar = new Set(palabras.flatMap((w) => [w, ...(EN_INGLES[w] ?? [])]));
  if (!buscar.size) return lista.slice(0, cuantos);
  const puntos = lista.map((c, i) => {
    const id = sin(c.id);
    const texto = sin(c.texto);
    let n = 0;
    for (const w of buscar) n += (id.includes(w) ? 3 : 0) + (texto.includes(w) ? 1 : 0);
    return { c, n, i };
  });
  const con = puntos.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c);
  return (con.length ? con : lista).slice(0, cuantos);
}

/** Nombre válido de un programa del catálogo (también sirve de carpeta). */
export const NombrePrograma = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,59}$/);

/** El comando de un CLI-Anything (lo que se busca en la carpeta del entorno). */
export const ComandoCli = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);

/** Una orden: los argumentos tal cual, sin shell (nada de `;`, `|` ni `$()` que se interpreten). */
export const ArgsOrden = z.array(z.string().max(2000).refine((a) => !a.includes("\0"), "argumento inválido")).max(40);

export const PropuestaOrden = z.object({
  /** Qué va a hacer, en una o dos frases simples. */
  explicacion: z.string(),
  /** Los argumentos después del comando, uno por elemento. */
  args: z.array(z.string()),
  /** Si crea, cambia o borra algo (si sólo mira, false). */
  cambia: z.boolean(),
  /** Si no se puede con este programa: por qué (y args vacío). */
  imposible: z.string().nullable().default(null),
});
export type PropuestaOrden = z.infer<typeof PropuestaOrden>;

/** Lo que la IA devuelve, limpio: sin argumentos vacíos, con `--json` delante si el CLI lo admite. */
export function limpiarPropuesta(p: PropuestaOrden, admiteJson: boolean): PropuestaOrden {
  let args = p.args.map((a) => a.trim()).filter((a) => a.length > 0);
  // La IA a veces repite el nombre del comando como primer argumento.
  if (args[0]?.startsWith("cli-anything-") || /^[a-z0-9-]+-cli(\.exe)?$/.test(args[0] ?? "")) args = args.slice(1);
  if (admiteJson && args.length && !args.includes("--json")) args = ["--json", ...args];
  const explicacion = p.explicacion.replace(/\s+/g, " ").trim().slice(0, 500);
  return { ...p, args: p.imposible ? [] : ArgsOrden.parse(args), explicacion };
}

/** Prompt para que la IA local arme la orden a partir de la ayuda del programa. */
export function promptOrden(o: { programa: string; comando: string; ayuda: string; pedido: string; carpeta: string; alternativas?: string | null }): string {
  return [
    `Eres el ayudante de Geeper que maneja el programa «${o.programa}» desde su línea de comandos \`${o.comando}\`.`,
    "Convierte el pedido de la persona en UNA orden de ese comando. Usa sólo subcomandos y opciones que aparezcan en la ayuda de abajo; no inventes.",
    "Si hace falta un archivo de salida, guárdalo dentro de la carpeta de trabajo. Si el pedido no se puede hacer con este programa, dilo en «imposible» y deja args vacío.",
    "Si la ayuda dice «Cómo está configurado ahora», usa los nombres tal cual aparecen ahí (con espacios y paréntesis: cada nombre es un solo elemento de args). Si lo pedido ya está así, dilo en la explicación y propone una orden que sólo lo muestre.",
    o.alternativas
      ? `Si el pedido no se puede hacer con este programa (o otra parte de Geeper lo hace claramente mejor), en «imposible» di dónde hacerlo, con una de éstas:\n${o.alternativas}`
      : "",
    `Carpeta de trabajo (ahí corre la orden): ${o.carpeta}`,
    "",
    "Ayuda del programa:",
    o.ayuda,
    "",
    `Pedido de la persona: ${o.pedido}`,
    "",
    'Devuelve SOLO un JSON: {"explicacion": "qué va a hacer, en español simple y con tuteo", "args": ["subcomando", "--opcion", "valor"], "cambia": true, "imposible": null}',
    "«args» no incluye el nombre del comando. «cambia» es false sólo si la orden únicamente mira o lista.",
  ].filter((l, i) => l !== "" || i > 0).join("\n");
}

/**
 * Lo que dijo el programa al fallar, legible: las apps de Media responden con
 * `{"error":{"message":…,"remediation":…}}`; lo demás va tal cual (sus últimas 10 líneas).
 */
export function motivoFallo(texto: string): string {
  const t = texto.trim();
  try {
    const e = (JSON.parse(t) as { error?: { message?: unknown; remediation?: unknown } }).error;
    if (e && typeof e.message === "string") return typeof e.remediation === "string" ? `${e.message}\n${e.remediation}` : e.message;
  } catch {
    // No es JSON.
  }
  return t.split("\n").slice(-10).join("\n");
}

/** La orden para mostrar («cli-anything-gimp --json project new …»), con comillas donde hacen falta. */
export function ordenEnTexto(comando: string, args: string[]): string {
  return [comando, ...args.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`))].join(" ");
}

/**
 * La instrucción para Claude Code que crea el CLI de un programa que no está en el catálogo. Sin IA en
 * Geeper (decisión del dueño): la persona la pega en Claude Code.
 */
export function instruccionClaude(fuente: string, pip: string): string {
  return [
    `/cli-anything:cli-anything ${fuente.trim()}`,
    "",
    `Cuando el CLI esté listo y sus pruebas pasen, instálalo para Geeper con: ${pip} install -e <carpeta agent-harness del CLI>`,
  ].join("\n");
}

/** ¿Parece un repositorio o una carpeta con el código del programa? (si no, hay que pedirlo). */
export const pareceFuente = (t: string) => /^(https?:\/\/|github\.com\/|[~/.]|[A-Za-z]:\\)/.test(t.trim());

/** Para buscar en el catálogo: cada palabra tiene que aparecer en el nombre, la descripción o la categoría. */
export function coincidePrograma(p: ProgramaCatalogo, busqueda: string): boolean {
  const sin = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  const texto = sin(`${p.name} ${p.display_name ?? ""} ${p.description ?? ""} ${p.category ?? ""} ${DE_GEEPER[p.name]?.que ?? ""}`);
  return sin(busqueda).split(/\s+/).filter(Boolean).every((w) => texto.includes(w));
}

/** Los subcomandos que lista la ayuda de un CLI de click («Commands:» y sus líneas con sangría). */
export function subcomandosDeAyuda(ayuda: string): string[] {
  const lineas = ayuda.split("\n");
  const desde = lineas.findIndex((l) => /^Commands:\s*$/.test(l));
  if (desde < 0) return [];
  const out: string[] = [];
  for (const l of lineas.slice(desde + 1)) {
    if (l.trim() && !/^\s/.test(l)) break;
    const m = /^ {2}([a-z0-9][\w-]*)(?:\s|$)/.exec(l);
    if (m) out.push(m[1]!);
  }
  return out;
}
