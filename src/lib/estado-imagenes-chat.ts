/** Sólo preguntas de estado. Una orden compuesta («ya están, ahora anímalas») sigue al modelo. */
export function consultaImagenes(texto: string, contexto: string) {
  const limpio = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[¿?¡!.,]/g, "").replace(/\s+/g, " ").trim();
  if (/^(?:(?:ya )?(?:estan|quedaron|salieron|terminaron|se generaron)(?: (?:listas|hechas|generadas))?|como (?:van|estan)|donde estan) (?:las |mis )?(?:\d+ |dos |tres |cuatro )?(?:imagenes|fotos)(?: (?:listas|hechas|generadas))?$/.test(limpio)) return true;
  if (/^(?:are (?:the |my )?(?:images|photos) ready|the images are ready)$/.test(limpio)) return true;
  return /^(?:como va[ns]?|ya estan(?: listas)?|ya terminaste|como va todo|how is it going)$/.test(limpio)
    && /\b(?:im[aá]gen(?:es)?|fotos?|images?|photos?)\b/i.test(contexto);
}

export interface EstadoImagenes {
  estado: string;
  cantidad: number;
  progreso: number;
}

/** Sólo se repite una petición rechazada antes de obtener la GPU. Nunca un fallo de red o de generación. */
export async function alLiberarGpu<T>(pedir: () => Promise<T>, esperar: (aviso: string) => Promise<void>) {
  for (;;) {
    try {
      return await pedir();
    } catch (error) {
      if (!(error instanceof Error) || !/^(?:La tarjeta de video está ocupada con otro trabajo\.|The video card is busy with another job\.|La tarea de código(?: #[a-f0-9]+)? reserva la tarjeta\.)/.test(error.message)) throw error;
      await esperar(error.message);
    }
  }
}
