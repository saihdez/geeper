import { separarPensamiento } from "./charla";

/**
 * El modo «Esta PC» de ShadyAI: una tarea que trabaja directo en la computadora (instalar y configurar
 * programas fuera de los repos), no en una copia aparte. Decisiones del dueño (2026-12-16): permisos en
 * automático, como su Claude Code, y sólo desde la PC (nunca desde Geeper en la web; ver solo-pc.ts).
 */

/** El «repo» que elige trabajar en la PC. No es un repo: no hay copia, rama, cambios que ver ni integrar. */
export const REPO_PC = "esta-pc";

export function instruccionesPc(): string {
  return [
    "Trabajas desde ShadyAI directamente en la PC del dueño (Linux en WSL, no en una copia): lo que hagas queda hecho.",
    "Puedes instalar y configurar programas en su carpeta de usuario. Sin sudo: si algo lo necesita, dale el comando exacto y explica para qué.",
    "Antes de instalar, revisa si ya está (las notas del dueño en su CLAUDE.md dicen qué hay y dónde). No borres ni cambies datos que no son del pedido,",
    "no toques ~/geeper-data ni la tarjeta de video sin que lo pida, no subas nada a internet y no leas secretos.",
    "Ahorra contexto: filtra las salidas largas de los comandos (| tail -40).",
    "Al terminar, resume en español simple qué instalaste o cambiaste, dónde quedó, cómo se usa y qué falta que haga el dueño.",
  ].join(" ");
}

/** El pedido para una tarea a partir de una charla: lo último que pidió la persona y lo que le respondió ShadyAI. */
export function pedidoDesdeCharla(mensajes: { rol: "persona" | "ia"; texto: string }[], tope = 8000): string {
  const persona = [...mensajes].reverse().find((m) => m.rol === "persona")?.texto.trim() ?? "";
  const ultima = mensajes.at(-1);
  const ia = ultima?.rol === "ia" ? separarPensamiento(ultima.texto).respuesta : "";
  const texto = ia ? `${persona}\n\nLo que respondió ShadyAI en la charla (úsalo de guía, revisa antes de seguirlo):\n${ia}` : persona;
  return texto.length > tope ? `${texto.slice(0, tope - 1)}…` : texto;
}
