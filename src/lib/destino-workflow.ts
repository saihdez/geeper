/**
 * Abrir los workflows desde cualquier lugar que genera: con el tipo ya filtrado (`categoria`, en el nombre en
 * español de comfyui.ts CATEGORIAS) y, si viene de una escena, el video y la escena donde poner el resultado.
 * Sin dependencias: lo usan la pantalla y las pruebas.
 */
export interface DestinoWorkflow {
  categoria?: string;
  proyecto?: string;
  escena?: string;
}

const SEGURO = /^[\w.-]{1,80}$/;
const CATEGORIA = /^[\p{L}\d &.-]{1,40}$/u;

export function agregarDestino(q: URLSearchParams, d: DestinoWorkflow) {
  if (d.categoria) q.set("categoria", d.categoria);
  if (d.proyecto && d.escena) {
    q.set("proyecto", d.proyecto);
    q.set("escena", d.escena);
  }
}

/** La dirección de la página de workflows con el destino y, en `para`, lo que se quiere hacer (función pura). */
export function enlaceWorkflows(d: DestinoWorkflow, para?: string): string {
  const q = new URLSearchParams();
  agregarDestino(q, d);
  if (para) q.set("para", para);
  const s = q.toString();
  return s ? `/workflows?${s}` : "/workflows";
}

/** Lee el destino de la dirección; lo que no tiene la forma esperada se ignora (función pura). */
export function leerDestinoWorkflow(search: string): DestinoWorkflow {
  const q = new URLSearchParams(search);
  const categoria = q.get("categoria") ?? "";
  const proyecto = q.get("proyecto") ?? "";
  const escena = q.get("escena") ?? "";
  return {
    ...(CATEGORIA.test(categoria) ? { categoria } : {}),
    ...(SEGURO.test(proyecto) && SEGURO.test(escena) ? { proyecto, escena } : {}),
  };
}
