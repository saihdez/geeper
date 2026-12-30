import { useSyncExternalStore } from "react";
/**
 * El asistente de una app abierta (chat-programa.tsx) se dibuja dentro del panel de ShadyAI: la página dice qué
 * app hay y el panel (chat-asistente.tsx) dice dónde va la conversación.
 */
interface PanelApp {
  /** El nombre de la app abierta con asistente, o null. */
  app: string | null;
  chat: HTMLElement | null;
  botones: HTMLElement | null;
}
const VACIO: PanelApp = { app: null, chat: null, botones: null };
let actual = VACIO;
const oyentes = new Set<() => void>();

export function cambiarPanelApp(cambio: Partial<PanelApp>) {
  actual = { ...actual, ...cambio };
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };
export const usePanelApp = () => useSyncExternalStore(suscribir, () => actual, () => VACIO);

// Fuera del componente: con otra función en cada dibujo, React quitaría y pondría el lugar sin parar.
export const lugarChat = (chat: HTMLElement | null) => cambiarPanelApp({ chat });
export const lugarBotonesApp = (botones: HTMLElement | null) => cambiarPanelApp({ botones });
