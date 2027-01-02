/**
 * Un perfil de «Mis perfiles»: para quién se crea (un negocio, una persona o un grupo), guardado una vez. Sólo da valores iniciales a los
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
  "organizacion",
  "personal",
  "generico",
] as const;
export const IdPreset = z.enum(IDS_PRESET);
export type IdPreset = z.infer<typeof IdPreset>;

/** Para quién se crea. Sale del tipo: no se guarda aparte. */
export const USOS = ["negocio", "persona", "grupo"] as const;
export type Uso = (typeof USOS)[number];
export const usoDe = (preset: IdPreset): Uso => (preset === "personal" || preset === "creador" ? "persona" : preset === "organizacion" ? "grupo" : "negocio");

/** Nombre de un perfil personal sin nombre; «Mi negocio» es el que ponía «Saltar por ahora» hasta 2026. */
export const NOMBRE_PERSONAL = "Personal";
/** El nombre es de relleno: no se escribe en un video, un mensaje ni una campaña. */
export const esNombreDeRelleno = (nombre: string) => ["", NOMBRE_PERSONAL, "Mi negocio"].includes(nombre.trim());
/** El enlace de quien no puso ninguno. */
export const SIN_ENLACE = "-";

const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const PerfilNegocio = z.object({
  nombre: z.string().trim().min(1).max(80),
  preset: IdPreset.default("generico"),
  /** A dónde llevar a la gente: una página o un WhatsApp; «-» si no tiene. */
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

/** Perfil de «Saltar por ahora»: personal, sin inventar un nombre, un enlace ni una empresa. */
export function perfilGenerico(): PerfilNegocio {
  return PerfilNegocio.parse({ nombre: NOMBRE_PERSONAL, preset: "personal", enlace: SIN_ENLACE });
}
