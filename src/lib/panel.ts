/**
 * Panel de la izquierda (src/components/barra.tsx): abierto (iconos y nombres) o cerrado (sólo iconos).
 * Se recuerda en el navegador y se aplica antes de pintar la página (SCRIPT_PANEL en layout.tsx), para que
 * no salte al cargar.
 */
export const CLAVE_PANEL = "geeper-panel";

/** Va en <head>: marca <html data-panel="cerrado"> si así lo dejó la persona. */
export const SCRIPT_PANEL = `try{if(localStorage.getItem(${JSON.stringify(CLAVE_PANEL)})==="cerrado")document.documentElement.dataset.panel="cerrado"}catch(e){}`;
