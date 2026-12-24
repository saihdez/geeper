// Los destinos cambian con el orden del rastreo. En vista previa también
// incluyen ?pagina=. Sólo se usan las páginas que el rastreador localizó.
const enlaces = new Map();
export function localizar(clave, elemento) {
  const ruta = elemento?.getAttribute("href");
  if (/^(?:\?pagina=)?(?:pagina-\d+|index)\.html(?:#|$)/.test(ruta)) enlaces.set(clave, ruta);
}

export default function Link({ href, ...props }) {
  const destino = enlaces.get(href.replace(/^\/(es|en)\//, ""));
  return destino ? <a {...props} href={destino} /> : null;
}
