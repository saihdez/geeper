/**
 * La grabación recién hecha, para pasarla de «Grabar la pantalla» a «Nuevo video» sin subirla dos veces: un
 * archivo no cabe en la dirección. Vive en la memoria de la pestaña; al recargar se pierde.
 */
let lista: File | null = null;

export const dejarGrabacion = (f: File | null) => { lista = f; };
export const grabacionLista = () => lista;
