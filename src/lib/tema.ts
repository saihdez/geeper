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
/**
 * El color de la franja de arriba (--material) en cada modo, en <meta name="theme-color">: la app de escritorio
 * pinta su barra de título igual. Lo pone SCRIPT_TEMA y lo cambia components/tema.tsx; no va en el viewport de
 * Next, que lo volvería a poner al cambiar de página.
 */
export const COLOR_BARRA = { oscuro: "#161618", claro: "#f6f6f8" } as const;
/** La misma franja en oscuro con el estilo de vidrio. */
const BARRA_VIDRIO = "#131422";

/** El estilo de toda la interfaz: «mystify» (vidrio, app/vidrio.css) o «clasico», el de antes. */
export type Estilo = "mystify" | "clasico";
export const CLAVE_ESTILO = "geeper-estilo";
/** Lo guardado, o «mystify» si no hay nada o no se entiende (función pura). */
export const leerEstilo = (guardado: string | null): Estilo => (guardado === "clasico" ? "clasico" : "mystify");
export const colorBarra = (visible: "oscuro" | "claro", estilo: Estilo): string =>
  visible === "oscuro" && estilo === "mystify" ? BARRA_VIDRIO : COLOR_BARRA[visible];

export const SCRIPT_TEMA = `try{if(localStorage.getItem(${JSON.stringify(CLAVE_ESTILO)})==="clasico")document.documentElement.dataset.estilo="clasico"}catch(e){}try{var t=localStorage.getItem(${JSON.stringify(CLAVE_TEMA)});if(t==="claro"||(t==="automatico"&&matchMedia("(prefers-color-scheme: light)").matches))document.documentElement.dataset.tema="claro"}catch(e){}try{var m=document.createElement("meta");m.name="theme-color";m.content=document.documentElement.dataset.tema==="claro"?${JSON.stringify(COLOR_BARRA.claro)}:document.documentElement.dataset.estilo==="clasico"?${JSON.stringify(COLOR_BARRA.oscuro)}:${JSON.stringify(BARRA_VIDRIO)};document.head.appendChild(m)}catch(e){}`;
