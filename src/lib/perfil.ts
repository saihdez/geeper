/**
 * «Tu negocio»: lo que Geeper sabe de quién eres, guardado una vez. Sólo da valores iniciales a los
 * formularios (ver presets.ts): no cambia `geeper.json` ni ningún proyecto. Pura: sin disco ni red.
 * El disco está en perfil-disco.ts y la web guarda lo mismo en el navegador.
 */
import { z } from "zod";
import { IDS_UBICACION } from "./anuncios/catalogo";

export const IDS_PRESET = [
  "restaurante",
  "belleza",
  "tienda",
  "servicios",
  "tecnologia",
  "creador",
  "eventos",
  "generico",
] as const;
export const IdPreset = z.enum(IDS_PRESET);
export type IdPreset = z.infer<typeof IdPreset>;

const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const PerfilNegocio = z.object({
  nombre: z.string().trim().min(1).max(80),
  preset: IdPreset.default("generico"),
  /** A dónde llevar a la gente: una página o un WhatsApp. */
  enlace: z.string().trim().min(1).max(300),
  /** Dónde publica: ids de ubicación de Anuncios. Vacío = las que recomienda el preset. */
  redes: z.array(z.enum(IDS_UBICACION)).default([]),
  logo: z.string().max(500).optional(),
  colores: z.object({ principal: Color, secundario: Color.optional() }).optional(),
  /** Id de la voz que prefiere; sin ella, la del preset. */
  voz: z.string().max(80).optional(),
  idioma: z.string().min(2).max(10).default("es"),
  ciudad: z.string().trim().max(80).optional(),
  /** Simple (por defecto) esconde lo técnico; avanzado lo muestra. */
  modo: z.enum(["simple", "avanzado"]).default("simple"),
  creado: z.string().default(() => new Date().toISOString()),
});
export type PerfilNegocio = z.infer<typeof PerfilNegocio>;

/** Lo que se pide en el primer arranque: las tres obligatorias y, si quiere, las redes. */
export const EntradaPerfil = PerfilNegocio.pick({ nombre: true, preset: true, enlace: true, redes: true });

/** Qué falta para poder guardar: una frase por cada dato obligatorio, en el orden en que se piden. */
export function faltaDelPerfil(p: { nombre?: string; preset?: string; enlace?: string }): string[] {
  const falta: string[] = [];
  if (!p.nombre?.trim()) falta.push("el nombre de tu negocio");
  if (!p.preset) falta.push("el tipo de negocio");
  if (!p.enlace?.trim()) falta.push("tu enlace o WhatsApp");
  return falta;
}

/** Perfil de «Saltar por ahora»: el preset genérico, sin inventar un nombre ni un enlace. */
export function perfilGenerico(): PerfilNegocio {
  return PerfilNegocio.parse({ nombre: "Mi negocio", preset: "generico", enlace: "-" });
}
