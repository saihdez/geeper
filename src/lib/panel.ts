/**
 * Panel de la izquierda (src/components/barra.tsx): abierto (iconos y nombres) o cerrado (sólo iconos).
 * Se recuerda en el navegador y se aplica antes de pintar la página (SCRIPT_PANEL en layout.tsx), para que
 * no salte al cargar.
 */
export const CLAVE_PANEL = "geeper-panel";

/** Va en <head>: marca <html data-panel="cerrado"> si así lo dejó la persona. */
export const SCRIPT_PANEL = `try{if(localStorage.getItem(${JSON.stringify(CLAVE_PANEL)})==="cerrado")document.documentElement.dataset.panel="cerrado"}catch(e){}`;

/**
 * Aviso «Geeper está en pausa» (components/motor.tsx): el último estado conocido del motor se aplica antes
 * de pintar, igual que el panel. Así el aviso ya está en su sitio al cargar y no empuja la página hacia
 * abajo un segundo después; sólo se mueve algo cuando el motor de verdad se apaga o vuelve.
 */
export const CLAVE_MOTOR = "geeper-motor";

/** Va en <head>: marca <html data-motor="apagado"> si así estaba la última vez. */
export const SCRIPT_MOTOR = `try{if(localStorage.getItem(${JSON.stringify(CLAVE_MOTOR)})==="apagado")document.documentElement.dataset.motor="apagado"}catch(e){}`;
