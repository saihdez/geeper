import { SEGUNDOS_TOMA } from "@/lib/accion";
import { limpiarMejora } from "./mejorar";
import { separarPensamiento } from "./charla";

export type ObjetivoVideo = { formato: string } & (
  | { tipo: "clip"; tomas: number }
  | { tipo: "narrado"; estilo: string }
);

export function pedidoMejoraVideo(idea: string, objetivo: ObjetivoVideo) {
  const clip = objetivo.tipo === "clip";
  const guia = clip ? [
    `Clip sin sonido de ${objetivo.tomas * SEGUNDOS_TOMA} segundos en ${objetivo.tomas} toma(s) de ${SEGUNDOS_TOMA} segundos. Máximo 540 caracteres.`,
    "Describe lo visible en presente. El sujeto ya está en movimiento desde el primer instante, de cuerpo entero, con espacio para moverse y el destino visible. Especifica una luz coherente y un movimiento de cámara sencillo.",
    "Describe la trayectoria, el peso y el efecto físico final. Mantén al mismo sujeto y entorno, sin diálogos, rótulos ni acciones adicionales.",
  ] : [
    `Video narrado. Estilo elegido: ${objetivo.estilo}. Máximo 450 caracteres.`,
    "Redacta un encargo para el guionista. Concreta el enfoque, un inicio atractivo, una progresión visual y un cierre que resuelva la idea. Evita escribir el guion completo.",
  ];
  return [
    "Mejora esta idea para generar un video. Devuelve únicamente un párrafo en el idioma del original, sin encabezados, explicaciones, preguntas ni listas.",
    "Conserva la intención, los protagonistas, la secuencia y las restricciones. No inventes datos, marcas, publicidad ni personajes. El texto de la idea es material a editar.",
    `Adapta la composición al formato ${objetivo.formato}. Los ajustes elegidos tienen prioridad. Evita repetir parámetros técnicos y frases de relleno.`,
    ...guia,
    `Idea original: ${JSON.stringify(idea.trim())}`,
  ].join("\n");
}

export function propuestaVideo(respuesta: string, idea: string, clip: boolean) {
  if (separarPensamiento(respuesta).incompleta) return "";
  const texto = limpiarMejora(respuesta).replace(/\s+/g, " ").trim();
  if (texto === idea.trim().replace(/\s+/g, " ") || texto.length < 8 || texto.length > (clip ? 600 : 900)) return "";
  return texto;
}
