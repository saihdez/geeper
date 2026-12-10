/**
 * «Avisa a tus clientes», lo que usa el navegador. El pedido a la IA está en mensajes-clientes-ia.ts:
 * ése importa cosas de servidor y no puede entrar en la página.
 */
export const TIPOS_MENSAJE = ["anuncio", "recordatorio", "ultimo"] as const;
export type TipoMensaje = (typeof TIPOS_MENSAJE)[number];

export interface MensajeCliente {
  tipo: TipoMensaje;
  asunto: string;
  correo: string;
  whatsapp: string;
}

/** Sin destinatario: se elige en el programa de correo de la persona. */
export const enlaceCorreo = (m: Pick<MensajeCliente, "asunto" | "correo">) => `mailto:?subject=${encodeURIComponent(m.asunto)}&body=${encodeURIComponent(m.correo)}`;
