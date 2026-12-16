/**
 * Modo oscuro o claro de toda la interfaz. Se recuerda en el navegador y se aplica antes de pintar
 * (SCRIPT_TEMA en layout.tsx), igual que el panel: así la página no parpadea al cargar. «automatico» sigue
 * al sistema. Los colores del modo claro están en app/tema-claro.css.
 */
export type Tema = "oscuro" | "claro" | "automatico";
export const CLAVE_TEMA = "geeper-tema";
export const TEMAS: readonly Tema[] = ["oscuro", "claro", "automatico"];

/** El modo que se ve, según lo elegido y lo que prefiere el sistema (función pura). */
export const temaVisible = (elegido: Tema, sistemaClaro: boolean): "oscuro" | "claro" =>
  elegido === "automatico" ? (sistemaClaro ? "claro" : "oscuro") : elegido;

/** Lo guardado, o «oscuro» si no hay nada o no se entiende (función pura). */
export const leerTema = (guardado: string | null): Tema => (TEMAS as readonly string[]).includes(guardado ?? "") ? (guardado as Tema) : "oscuro";

/** Va en <head>: marca <html data-tema="claro"> si así lo dejó la persona (o si su sistema está en claro). */
export const SCRIPT_TEMA = `try{var t=localStorage.getItem(${JSON.stringify(CLAVE_TEMA)});if(t==="claro"||(t==="automatico"&&matchMedia("(prefers-color-scheme: light)").matches))document.documentElement.dataset.tema="claro"}catch(e){}`;
