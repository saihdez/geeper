/**
 * Que un texto para redes no suene a máquina: quita solo lo que nadie escribe a mano (caracteres invisibles y
 * rayas largas) y señala lo que pide criterio (frases hechas). Pura: la usa también el navegador.
 * Método de Jakeschincariol/linkedin-agent-skill (MIT); la lista en español es propia.
 */

/** Espacios duros y caracteres que no se ven. Los que unen emojis («👩‍🍳») y otros alfabetos se quedan. */
const ESPACIOS = /[\u00A0\u2007\u202F]/g;
const INVISIBLES = /[\u00AD\u200B\u2060-\u2064\uFEFF]|(?<=^|[\p{Script=Latin}\p{N}\p{P}\s])[\u200C\u200D]|(?<!\u{1F3F4}[\u{E0020}-\u{E007F}]*)[\u{E0000}-\u{E007F}]/gu;

export const sinInvisibles = (t: string) => t.replace(ESPACIOS, " ").replace(INVISIBLES, "");

/** Lo que escribió la IA, sin invisibles y con comas en vez de rayas. Una raya al principio es un diálogo y se queda. */
export function textoNatural(t: string): string {
  const limpio = sinInvisibles(t);
  if (!limpio.includes("—")) return limpio;
  return limpio
    .replace(/([.!?:;,…])[ \t]*—[ \t]*(?=\S)/g, "$1 ")
    .replace(/(?<=[^\s—])[ \t]*—[ \t]*(?=[^\s—])/g, ", ")
    .replace(/, (?=[.,;:!?…])/g, "");
}

/** Va en los pedidos a la IA que escriben textos para publicar. */
export const REGLA_NATURAL =
  "Suena a persona: mezcla frases cortas y largas y usa detalles concretos en vez de elogios. Sin rayas (—), sin «no es solo X, es Y», sin tríos de adjetivos y sin frases hechas («en el mundo actual», «al siguiente nivel», «un antes y un después»).";

const HECHAS = [
  /\ben (?:el mundo actual|la era digital|un mundo (?:cada vez más|en constante|donde))(?!\p{L})/iu,
  /\ben constante evolución(?!\p{L})/iu,
  /\bal siguiente nivel(?!\p{L})/iu,
  /\bun antes y un después(?!\p{L})/iu,
  /\bcambia(?:r|n|rá)? las reglas del juego(?!\p{L})/iu,
  /\bsin más preámbulos(?!\p{L})/iu,
  /\bno es ningún secreto(?!\p{L})/iu,
  /\b(?:me complace|(?:muy )?emocionad[oa]s? de|es un placer) (?:anunciar|compartir|presentar)(?!\p{L})/iu,
  /\b(?:sumérgete en|desbloquea (?:tu|el)|libera tu potencial)(?!\p{L})/iu,
  /\bno es s[oó]lo [^.!?\n]{2,60}[,;.] es (?=\p{L})/iu,
  /\bno se trata (?:s[oó]lo )?de [^.!?\n]{2,60}[,;.] se trata de(?!\p{L})/iu,
  /\bin today's (?:fast-paced|digital) (?:world|age)\b/i,
  /\b(?:to the next level|game[- ]changer|let that sink in)\b/i,
  /\b(?:thrilled|excited|humbled) to (?:announce|share)\b/i,
  /\bit's not just [^.!?\n]{2,60}[,;.] it's\b/i,
];

/** Las frases hechas que trae el texto, tal como están escritas. */
export const frasesHechas = (t: string): string[] => HECHAS.flatMap((re) => re.exec(t.replaceAll("’", "'"))?.[0].trim() ?? []);

/** Pedir «me gusta», etiquetas o que comenten una palabra: Facebook muestra menos esas publicaciones. */
const PIDE = /(?:^|[^\p{L}])(?:etiqueta a (?:un|una|alguien|tus?|ese|esa)|(?:dale|dame|deja(?:me)?) (?:un )?(?:like|me gusta) si|comparte (?:esto )?si|comenta (?:s[ií]|«|"|“|\p{Lu}{2,})|tag (?:a|someone|your)|like (?:this )?if|share (?:this )?if|comment (?:yes|"|“|\p{Lu}{2,}))(?!\p{Ll})/u;
export const pideReacciones = (t: string) => PIDE.test(t.replace(/(^|[.!?¡¿\n]\s*)(\p{Lu})(?=\p{Ll})/gu, (_, a: string, b: string) => a + b.toLowerCase()));
