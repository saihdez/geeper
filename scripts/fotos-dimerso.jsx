// Las imágenes de la página capturada tienen nombres distintos en cada exportación.
const fotos = new Map();
export function asociar(ruta, imagen) {
  if (imagen) fotos.set(ruta, imagen.getAttribute("src"));
}

export default function Imagen({ src, alt, className, width, height, fill, style }) {
  const local = fotos.get(src) || (src.startsWith("data:image/") ? src : null);
  if (!local) return null;
  const ajuste = fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" } : {};
  // Archivo local de la réplica, sin servidor de optimización de Next.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...{ alt, className, width, height }} style={{...ajuste, ...style}} src={local} />;
}
export const fotoEspecie = id => fotos.get("/img/species/" + id + ".webp");
