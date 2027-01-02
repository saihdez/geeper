/** Colores escritos con palabras por el cliente («verde olivo, dorado») → #rrggbb para el código de vestimenta. */
const COLORES: Record<string, string> = {
  "azul marino": "#1f2a4d", "azul noche": "#1c2452", "azul rey": "#2346a8", "azul cielo": "#9cc7e8", "azul claro": "#9cc7e8", "azul": "#2f5fa8",
  "verde olivo": "#6b7340", "verde oliva": "#6b7340", "verde esmeralda": "#0f6b4f", "verde salvia": "#a9bba0", "verde bosque": "#24452f", "verde menta": "#b5dcc5", "verde": "#3d7a4c",
  "esmeralda": "#0f6b4f", "salvia": "#a9bba0", "menta": "#b5dcc5", "turquesa": "#3fb5b0", "celeste": "#9cc7e8",
  "rosa palo": "#e3bcb7", "rosa viejo": "#b9848a", "rosa pastel": "#f3cdd6", "palo de rosa": "#d8a7a0", "rosado": "#e8a5bb", "rosa": "#e8a5bb", "fucsia": "#c72c7c",
  "vino": "#5a1222", "borgona": "#5a1222", "tinto": "#5a1222", "rojo": "#b3202c", "coral": "#ef8070", "durazno": "#f5c3a3", "salmon": "#f0a08c",
  "terracota": "#b5583a", "naranja": "#e08a3a", "mostaza": "#c9992e", "amarillo": "#f0cf57", "dorado": "#c9a24a", "oro": "#c9a24a", "champana": "#e8d8b8", "champagne": "#e8d8b8",
  "beige": "#dcc9a8", "arena": "#d9c7a3", "crema": "#f3e9d2", "marfil": "#f4ecdf", "blanco": "#ffffff", "cafe": "#6b4630", "marron": "#6b4630", "chocolate": "#4b2e20",
  "lavanda": "#c3b4e0", "lila": "#c5a3d6", "morado": "#6b3a8c", "violeta": "#6b3a8c", "plateado": "#c3c6cb", "plata": "#c3c6cb", "gris": "#85888d", "negro": "#111111",
};
// Los nombres más largos primero: «verde olivo» antes que «verde».
const NOMBRES = Object.keys(COLORES).sort((a, b) => b.length - a.length);

/** Hasta 4 colores, sin repetir y en el orden en que se escribieron; los que no se conocen vuelven en `raros`. */
export function coloresDeTexto(texto: string): { colores: string[]; raros: string[] } {
  const colores = new Set<string>();
  const raros: string[] = [];
  for (const parte of texto.split(/[,;/\n]|\s+[ye]\s+/i).map((p) => p.trim()).filter(Boolean)) {
    const limpio = parte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const nombre = NOMBRES.find((n) => new RegExp(`\\b${n}\\b`).test(limpio));
    const color = /#[0-9a-f]{6}\b/.exec(limpio)?.[0] ?? (nombre && COLORES[nombre]);
    if (color) colores.add(color);
    else raros.push(parte);
  }
  return { colores: [...colores].slice(0, 4), raros };
}
