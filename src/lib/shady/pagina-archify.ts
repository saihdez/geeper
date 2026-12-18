/** Carga los controles desde la cabecera y espera al DOM completo con defer.
 * Solo retenemos los primeros bytes, incluso para mapas de decenas de MB. */
export function paginaArchify(html: ReadableStream<Uint8Array>, diagrama: boolean) {
  const base = diagrama ? "../../../../../../" : "../../../../";
  const script = new TextEncoder().encode(`<script defer src="${base}archify-vistas.js"></script>`);
  const inicio = new Uint8Array(4096);
  let usados = 0;
  let insertado = false;

  function insertar(salida: TransformStreamDefaultController<Uint8Array>, fin: boolean) {
    // Un carácter por byte para que el índice siga siendo válido con títulos UTF-8.
    const prefijo = inicio.subarray(0, usados);
    const texto = new TextDecoder("latin1").decode(prefijo);
    const head = /<head\b[^>]*>/i.exec(texto);
    if (!head && !fin && usados < inicio.length) return;
    const punto = head ? head.index + head[0].length : texto.match(/^\s*<!doctype[^>]*>/i)?.[0].length ?? 0;
    salida.enqueue(prefijo.subarray(0, punto));
    salida.enqueue(script);
    salida.enqueue(prefijo.subarray(punto));
    insertado = true;
  }

  return html.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, salida) {
      if (insertado) return salida.enqueue(chunk);
      const n = Math.min(chunk.length, inicio.length - usados);
      inicio.set(chunk.subarray(0, n), usados);
      usados += n;
      insertar(salida, false);
      if (n < chunk.length) salida.enqueue(chunk.subarray(n));
    },
    flush(salida) {
      if (!insertado) insertar(salida, true);
    },
  }));
}
