/**
 * Lo que manda sobre la conversación por voz y no es un pedido: parar lo que se está haciendo o despedirse. Sólo si la
 * frase entera lo dice («para el video de mañana…» es un pedido). Idea de Opensky (MIT): «para» vale mientras trabaja.
 */
const limpio = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();

/** Whisper escribe un «para» suelto como «para eso» o «para esta». */
const PARA = /^(?:(?:no|ya|geepy|espera) )*(?:para|parate|paralo|detente|detenlo|alto|basta|stop|cancela|cancelalo|callate)(?: (?:ya|eso|este|esta|esto|por favor|geepy|para|stop|please|it))*$/;
const ADIOS = /^(?:(?:ok|okay|bueno|listo|gracias|muchas gracias|ya|thanks|thank you) )*(?:adios|chao|chau|hasta luego|eso es todo|es todo|nada mas|deja de escuchar|deja de escucharme|terminamos|goodbye|bye|that s all|stop listening)(?: (?:gracias|muchas gracias|geepy|por ahora|por hoy|thanks))*$/;

export function mandoHablado(dicho: string): "para" | "adios" | null {
  const t = limpio(dicho);
  return ADIOS.test(t) ? "adios" : PARA.test(t) ? "para" : null;
}
