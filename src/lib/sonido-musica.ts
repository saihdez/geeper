/**
 * «Cómo suena la música»: sonidos listos para la música del video, con filtros que ya trae ffmpeg (CPU).
 * Los valores de los efectos (agua, teléfono, grabación vieja, sala) y de «Más graves» salen del
 * ecualizador de Mystify (MIT, crates/mystify-audio/src/eq.rs); aquí se reescriben como filtros.
 *
 * `ajuste` (dB) devuelve la canción a su volumen de siempre: así cambiar el sonido no tapa la voz ni
 * apaga la música. Es la mediana medida con las 24 canciones de audio-libre/ (docs/HEREDADO.md, Mystify).
 * «Deja oír la voz» va sin ajuste: que baje un poco es lo que se busca.
 *
 * Sin nada de Node: lo usan también las pantallas.
 */
export const SONIDOS_MUSICA = ["voz", "graves", "suave", "agua", "telefono", "vieja", "sala"] as const;
export type SonidoMusica = (typeof SONIDOS_MUSICA)[number];

const banda = (f: number, g: number) => `equalizer=f=${f}:t=q:w=1.15:g=${g}`;

/**
 * La sala son tres ecos que se repiten cada vez más bajo. `aecho` no se realimenta: se escriben las
 * repeticiones una por una hasta que ya no se oyen.
 */
function sala(): string {
  const retardos: string[] = [];
  const niveles: string[] = [];
  for (const [ms, queda] of [[29.7, 0.72], [37.1, 0.7], [41.1, 0.68]] as const) {
    for (let k = 1; k <= 12; k++) {
      retardos.push((ms * k).toFixed(1));
      niveles.push(((1.15 / 3) * queda ** (k - 1)).toFixed(4));
    }
  }
  return `aecho=0.8:1:${retardos.join("|")}:${niveles.join("|")}`;
}

export const FILTROS_SONIDO: Record<SonidoMusica, { filtro: string; ajuste: number }> = {
  voz: { filtro: [banda(1000, -4), banda(2400, -5)].join(","), ajuste: 0 },
  graves: { filtro: [banda(60, 5), banda(150, 4), banda(400, 3), banda(1000, 1)].join(","), ajuste: -3.5 },
  suave: { filtro: "highshelf=f=2400:g=-7", ajuste: 0.6 },
  agua: { filtro: "lowpass=f=480:t=q:w=1.08,lowpass=f=696:t=q:w=0.72", ajuste: 0.7 },
  telefono: { filtro: "highpass=f=320:t=q:w=0.75,lowpass=f=3200:t=q:w=0.7,volume=1.7,asoftclip=type=tanh", ajuste: -1.3 },
  vieja: { filtro: "lowpass=f=3400:t=q:w=0.7,acrusher=bits=7.585:samples=4:mode=lin:mix=1", ajuste: 0.2 },
  sala: { filtro: sala(), ajuste: -1.1 },
};

/** Los filtros de ffmpeg de un sonido, con su volumen emparejado; vacío si la música va como es. */
export function filtroSonido(sonido: SonidoMusica | undefined): string {
  if (!sonido) return "";
  const { filtro, ajuste } = FILTROS_SONIDO[sonido];
  return `${filtro},volume=${ajuste}dB`;
}
