export const normalizarBusqueda = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const palabrasBusqueda = (consulta: string) => normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);

export function coincideBusqueda(palabras: string[], ...campos: string[]) {
  if (!palabras.length) return true;
  const texto = normalizarBusqueda(campos.join(" "));
  return palabras.every(p => texto.includes(p));
}

export function relevanciaTitulo(palabras: string[], nombre: string) {
  const titulo = normalizarBusqueda(nombre);
  return palabras.reduce((n, p) => n + (titulo.startsWith(p) ? 3 : titulo.includes(p) ? 2 : 0), 0);
}
