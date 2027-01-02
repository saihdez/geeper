/**
 * Traducción entre lo que habla Codex (API «Responses») y lo que hablan Nemotron y los modelos de esta PC
 * (chat/completions). Funciones puras; el servidor que las usa está en puente-codigo.ts.
 */

interface Parte { type?: string; text?: string; image_url?: string }
interface Item {
  type?: string; role?: string; content?: string | Parte[]; name?: string; namespace?: string; arguments?: string; call_id?: string;
  output?: string | Parte[];
}
interface Herramienta { type?: string; name?: string; description?: string; parameters?: unknown }
export interface PedidoResponses { instructions?: string; input?: string | Item[]; tools?: (Herramienta & { tools?: Herramienta[] })[] }

interface LlamadaChat { id: string; type: "function"; function: { name: string; arguments: string } }
export interface MensajeChat { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: LlamadaChat[]; tool_call_id?: string }

/** Las herramientas de Codex que sirven para código: la terminal (con ella también edita). Las demás sólo gastan contexto. */
const HERRAMIENTAS = new Set(["exec_command", "write_stdin", "shell", "shell_command", "apply_patch"]);

/** Las capturas que ve el modelo a la vez: cada una ocupa más de mil fichas y las viejas ya no dicen cómo está la pantalla. */
const CAPTURAS = 2;
type ParteChat = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
/** Un mensaje con imágenes, para los modelos que ven. */
export interface MensajeVisto { role: "user"; content: ParteChat[] }

const NO_LA_VE = "[imagen: este modelo no la ve]";
const texto = (c: string | Parte[] | undefined): string =>
  typeof c === "string" ? c : (c ?? []).map((p) => p.text ?? (p.type === "input_image" ? NO_LA_VE : "")).filter(Boolean).join("\n");

/** Los mensajes de `aMensajes` más las últimas capturas, cada una detrás de la herramienta que la devolvió. */
export function aMensajesConVista(p: PedidoResponses): (MensajeChat | MensajeVisto)[] {
  const salida: (MensajeChat | MensajeVisto)[] = aMensajes(p).map((m) => ({ ...m, content: m.content.replaceAll(NO_LA_VE, "").trimEnd() }));
  const imagenes = (typeof p.input === "string" ? [] : p.input ?? []).flatMap((it) =>
    it.type !== "function_call_output" || !Array.isArray(it.output) ? [] : it.output.flatMap((o) => (o.type === "input_image" && o.image_url ? [{ id: it.call_id, url: o.image_url }] : [])));
  for (const { id, url } of imagenes.slice(-CAPTURAS)) {
    let i = salida.findIndex((m) => m.role === "tool" && m.tool_call_id === id);
    // Entre las respuestas de una misma tanda no puede ir otro mensaje, y las capturas conservan su orden.
    while (salida[i + 1]?.role === "tool" || Array.isArray(salida[i + 1]?.content)) i++;
    salida.splice(i + 1, 0, { role: "user", content: [{ type: "text", text: "La captura que devolvió la herramienta:" }, { type: "image_url", image_url: { url } }] });
  }
  return salida;
}

/** Los mensajes de chat de un pedido de Codex: las instrucciones van juntas al principio y el razonamiento no se reenvía. */
export function aMensajes(p: PedidoResponses): MensajeChat[] {
  const sistema: string[] = p.instructions ? [p.instructions] : [];
  const salida: MensajeChat[] = [];
  const items: Item[] = typeof p.input === "string" ? [{ type: "message", role: "user", content: p.input }] : p.input ?? [];
  for (const it of items) {
    if (it.type === "function_call") {
      const llamada: LlamadaChat = { id: it.call_id ?? "", type: "function", function: { name: it.namespace ? `${it.namespace}__${it.name}` : it.name ?? "", arguments: argumentosValidos(it.arguments) } };
      const ultimo = salida.at(-1);
      if (ultimo?.role === "assistant") ultimo.tool_calls = [...(ultimo.tool_calls ?? []), llamada];
      else salida.push({ role: "assistant", content: "", tool_calls: [llamada] });
    } else if (it.type === "function_call_output") {
      salida.push({ role: "tool", tool_call_id: it.call_id ?? "", content: texto(it.output) || "(sin salida)" });
    } else if (it.type === "message" || (!it.type && it.role)) {
      const t = texto(it.content);
      if (!t) continue;
      if (it.role === "assistant") salida.push({ role: "assistant", content: t });
      // Muchos modelos sólo aceptan instrucciones de sistema al principio.
      else if (it.role !== "user" && !salida.length) sistema.push(t);
      else salida.push({ role: "user", content: t });
    }
  }
  return [...(sistema.length ? [{ role: "system" as const, content: sistema.join("\n\n") }] : []), ...salida];
}

/** Unos argumentos cortados o mal escritos hacen que el servidor rechace toda la charla: se mandan vacíos. */
function argumentosValidos(a: string | undefined): string {
  try {
    const v: unknown = JSON.parse(a ?? "");
    return v && typeof v === "object" ? a! : "{}";
  } catch {
    return "{}";
  }
}

/** `mcp`: en vez de la terminal, las herramientas de los servidores conectados (Codex las manda en grupos `mcp__servidor`). */
export function aHerramientas(p: PedidoResponses, mcp = false) {
  const todas: Herramienta[] = mcp
    ? (p.tools ?? []).filter((g) => g.type === "namespace" && g.name?.startsWith("mcp__")).flatMap((g) => (g.tools ?? []).map((h) => ({ ...h, name: `${g.name}__${h.name}` })))
    : (p.tools ?? []).filter((h) => h.name && HERRAMIENTAS.has(h.name));
  return todas
    .filter((h) => h.type === "function")
    .map((h) => ({ type: "function" as const, function: { name: h.name!, description: h.description ?? "", parameters: h.parameters ?? { type: "object", properties: {} } } }));
}

export interface RespuestaChat {
  texto: string;
  llamadas: { id: string; nombre: string; argumentos: string }[];
  entrada: number;
  salida: number;
  cortada: boolean;
  limiteSalida?: boolean;
}

interface Trozo { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }
interface Datos { choices?: { delta?: Trozo; message?: Trozo; finish_reason?: string | null }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } | null; error?: { message?: string } | string }

/** Lee la respuesta completa, venga de una vez (JSON) o en pedazos (SSE). Lanza si trae un error. */
export function leerRespuestaChat(cuerpo: string): RespuestaChat {
  const datos: Datos[] = /^\s*\{/.test(cuerpo)
    ? [JSON.parse(cuerpo) as Datos]
    : cuerpo.split("\n").filter((l) => l.startsWith("data:") && l.slice(5).trim() !== "[DONE]").map((l) => JSON.parse(l.slice(5)) as Datos);
  const incompleta = /^data:/m.test(cuerpo) && !/^data:\s*\[DONE\]\s*$/m.test(cuerpo) &&
    !datos.some(d => d.choices?.[0]?.finish_reason);
  const r: RespuestaChat = { texto: "", llamadas: [], entrada: 0, salida: 0, cortada: incompleta };
  const porIndice = new Map<number, RespuestaChat["llamadas"][number]>();
  for (const d of datos) {
    if (d.error) throw new Error(typeof d.error === "string" ? d.error : d.error.message ?? "error del modelo");
    if (d.usage) {
      r.entrada = d.usage.prompt_tokens ?? r.entrada;
      r.salida = d.usage.completion_tokens ?? r.salida;
    }
    const e = d.choices?.[0];
    if (e?.finish_reason === "length") r.cortada = r.limiteSalida = true;
    const trozo = e?.delta ?? e?.message;
    r.texto += trozo?.content ?? "";
    trozo?.tool_calls?.forEach((c, i) => {
      const k = c.index ?? i;
      const previa = porIndice.get(k) ?? { id: "", nombre: "", argumentos: "" };
      previa.id ||= c.id ?? "";
      previa.nombre ||= c.function?.name ?? "";
      previa.argumentos += c.function?.arguments ?? "";
      porIndice.set(k, previa);
    });
  }
  r.llamadas = [...porIndice.entries()].sort(([a], [b]) => a - b).map(([, c]) => c).filter((c) => c.nombre);
  // Algunos modelos dejan su razonamiento dentro del texto.
  r.texto = r.texto.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  return r;
}

/** El nombre con el que Codex reconoce una herramienta: las de un servidor van con su grupo aparte. */
function conGrupo(nombre: string): { name: string; namespace?: string } {
  const m = /^(mcp__.+?)__(.+)$/.exec(nombre);
  return m ? { name: m[2]!, namespace: m[1]! } : { name: nombre };
}

/** Los eventos de «Responses» con los que Codex entiende esa respuesta. */
export function aEventos(r: RespuestaChat, id: string): { type: string; [k: string]: unknown }[] {
  const items: Record<string, unknown>[] = [
    ...(r.texto ? [{ type: "message", role: "assistant", id: `msg_${id}`, content: [{ type: "output_text", text: r.texto }] }] : []),
    ...r.llamadas.map((c, i) => ({ type: "function_call", id: `fc_${id}_${i}`, call_id: c.id || `call_${id}_${i}`, ...conGrupo(c.nombre), arguments: c.argumentos || "{}" })),
  ];
  return [
    ...items.map((item, i) => ({ type: "response.output_item.done", output_index: i, item })),
    { type: "response.completed", response: { id: `resp_${id}`, usage: { input_tokens: r.entrada, input_tokens_details: null, output_tokens: r.salida, output_tokens_details: null, total_tokens: r.entrada + r.salida } } },
  ];
}

/** ¿El modelo dice que la charla ya no le cabe? Codex entonces la resume y sigue. */
export const noCabe = (t: string) => /context (length|window|size)|maximum context|exceeds? the (available )?context|too many tokens|prompt is too long/i.test(t);
