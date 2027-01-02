/**
 * Encontrar sonidos con palabras, sin IA: lo que la persona escribe («puerta vieja que rechina») y lo que la voz
 * del video nombra («se oía la lluvia…»). Puro y sin disco, para que el buscador responda mientras se escribe.
 */
export const normalizarSonido = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

const VACIAS = new Set("a al algo como con de del el en es la las lo los mi para por que se si su sin sonido sonidos ruido efecto suena suene un una unas unos y the of an and in on sound effect with".split(" "));

/** «perros» y «perro», «gallinas» y «gallina»: la misma palabra para buscar. */
const raiz = (p: string) => (p.length > 4 && p.endsWith("es") ? p.slice(0, -2) : p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p);

/**
 * Los que coinciden con lo escrito, primero los que coinciden en más palabras y después los que lo llevan en el
 * nombre. `busca` va normalizado, con el nombre delante de un «|».
 */
export function buscarSonidos<T extends { busca: string }>(lista: readonly T[], texto: string): T[] {
  const pedido = [...new Set(normalizarSonido(texto).split(" ").filter((p) => p.length > 1 && !VACIAS.has(p)).map(raiz))];
  if (!pedido.length) return [];
  const empieza = (parte: string, p: string) => ` ${parte}`.includes(` ${p}`);
  return lista
    .map((x) => {
      const [nombre = "", resto = ""] = x.busca.split("|");
      let hay = 0;
      let puntos = 0;
      for (const p of pedido) {
        const enNombre = empieza(nombre, p);
        if (!enNombre && !empieza(resto, p)) continue;
        hay++;
        puntos += enNombre ? 1.5 : 1;
      }
      return { x, hay, puntos };
    })
    // Con varias palabras, coincidir en una sola suelta casi nunca es lo que se pidió.
    .filter((r) => r.hay >= Math.ceil(pedido.length / 2))
    .sort((a, b) => b.puntos - a.puntos)
    .map((r) => r.x);
}

export interface PalabraDicha { texto: string; inicio: number }
export interface Nombrado { id: string; dicho: string; inicio: number }

/** Entre dos sonidos nombrados: más seguidos distraen de lo que se dice. */
export const SEPARACION_NOMBRADOS = 5;
export const MAX_NOMBRADOS = 8;

/** Los sonidos de cosas que la voz nombra: cada uno una sola vez, cuando se dice, y nunca amontonados. */
export function sonidosNombrados(palabras: readonly PalabraDicha[], sonidos: readonly { id: string; oye: readonly string[] }[]): Nombrado[] {
  const porFrase = new Map(sonidos.flatMap((s) => s.oye.map((f) => [f, s.id] as const)));
  const maximo = Math.max(1, ...[...porFrase.keys()].map((f) => f.split(" ").length));
  const dichas = palabras.map((p) => normalizarSonido(p.texto));
  const out: Nombrado[] = [];
  for (let i = 0; i < dichas.length && out.length < MAX_NOMBRADOS; i++) {
    if (out.length && palabras[i]!.inicio - out[out.length - 1]!.inicio < SEPARACION_NOMBRADOS) continue;
    // Primero la frase más larga: «maquina de escribir» antes que otra cosa que empiece igual.
    for (let n = Math.min(maximo, dichas.length - i); n >= 1; n--) {
      const id = porFrase.get(dichas.slice(i, i + n).join(" "));
      if (!id || out.some((x) => x.id === id)) continue;
      out.push({ id, dicho: palabras.slice(i, i + n).map((p) => p.texto).join(" ").replace(/[.,;:!?¡¿«»"]/g, "").toLowerCase(), inicio: palabras[i]!.inicio });
      break;
    }
  }
  return out;
}
