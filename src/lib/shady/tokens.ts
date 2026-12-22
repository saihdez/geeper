/** Consumo informado por los agentes. La caché ya forma parte de la entrada de Codex. */
export interface Tokens { entrada: number; cache: number; salida: number; parcial?: boolean }

/** Entrada nueva más salida. La cuota real depende del proveedor y del modelo. */
export function sinLecturasDeCache(t: Tokens) {
  return t.entrada - t.cache + t.salida;
}

export function sumarTokens(a: Tokens | undefined, b: Tokens): Tokens {
  if (!a) return b;
  return {
    entrada: a.entrada + b.entrada, cache: a.cache + b.cache, salida: a.salida + b.salida,
    ...(a.parcial || b.parcial ? { parcial: true } : {}),
  };
}

export function tokensDeUso(uso: unknown, claude = false): Tokens | undefined {
  if (!uso || typeof uso !== "object") return;
  const u = uso as Record<string, unknown>;
  const numero = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  const cache = (claude ? u.cache_read_input_tokens : u.cached_input_tokens) ?? 0;
  const escritura = claude ? u.cache_creation_input_tokens ?? 0 : 0;
  if (!numero(u.input_tokens) || !numero(u.output_tokens) || !numero(cache) || !numero(escritura)) return;
  const entrada = u.input_tokens + (claude ? cache + escritura : 0);
  if (cache > entrada) return;
  return { entrada, cache, salida: u.output_tokens };
}

/** Un resultado por ejecución. Ni los pasos intermedios ni la ventana de contexto se suman. */
export function tokensDeResultado(linea: string, claude: boolean): Tokens | undefined {
  if (!linea.includes('"usage"')) return;
  try {
    const e = JSON.parse(linea);
    if (e?.type === (claude ? "result" : "turn.completed")) return tokensDeUso(e.usage, claude);
  } catch { /* salida que no es JSON */ }
}
