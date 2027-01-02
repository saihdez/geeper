/** El texto para LinkedIn: se copia y lo publica la persona (Geeper no se conecta a LinkedIn). Pura, sirve en el navegador. */
export interface TextoLinkedIn {
  /** Tres primeras líneas para elegir. */
  ganchos: string[];
  /** Lo que sigue a la primera línea. */
  cuerpo: string;
  /** El enlace del negocio: va en el primer comentario, no en la publicación. */
  enlace?: string;
  /** Cifras que no están en el video ni en los datos del negocio. */
  sinRespaldo: string[];
  aviso?: string;
}

export const LINKEDIN = { maximo: 3000, gancho: 140 } as const;

export const publicacionLinkedIn = (gancho: string, cuerpo: string) => [gancho, cuerpo].filter(Boolean).join("\n\n");
