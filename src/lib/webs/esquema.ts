/**
 * `web.json`: la fuente de verdad de cada web (docs/PLAN-WEBS.md). El compilador lo convierte en el
 * sitio; la IA nunca escribe HTML. Los campos nuevos van siempre opcionales. Puro: sirve en el navegador.
 */
import { z } from "zod";
import { IdPreset } from "../perfil";
import { Aspecto } from "./aspecto";
import { DIBUJOS } from "./dibujos";

export const VERSION = 1;
export const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

export const TEMAS = ["limpio", "nocturno", "calido", "huerta", "velada", "bosque", "galeria", "agua", "vitrina", "cancha", "fruta", "consulta", "cristal", "relieve"] as const;
export const IdTema = z.enum(TEMAS);
export type IdTema = z.infer<typeof IdTema>;

/** Uno de los de fábrica, o el de la marca. */
export const IdEstiloWeb = z.enum([...TEMAS, "marca"]);
export type IdEstiloWeb = z.infer<typeof IdEstiloWeb>;

export const OBJETIVOS = ["escriban", "vender", "mostrar", "lanzamiento", "evento"] as const;
export const IdObjetivo = z.enum(OBJETIVOS);
export type IdObjetivo = z.infer<typeof IdObjetivo>;

export const TIPOS_SECCION = ["menu", "portada", "objeto", "beneficios", "pasos", "muestra", "detalle", "precios", "opiniones", "equipo", "galeria", "aliados", "preguntas", "lugar", "llamado", "pie"] as const;
export const IdTipo = z.enum(TIPOS_SECCION);
export type IdTipo = z.infer<typeof IdTipo>;

const corto = (max: number) => z.string().trim().max(max);

export const Imagen = z.string().regex(/^[\w-]+\.(webp|png|jpg|jpeg|svg)$/);

export const Item = z.object({
  titulo: corto(160),
  texto: corto(600).default(""),
  /** El precio de un plan, o el texto pequeño de arriba en una muestra. */
  etiqueta: corto(60).optional(),
  /** Lo que incluye: una línea por punto. */
  puntos: z.array(corto(160)).max(40).optional(),
  /** Archivo de `medios/`. */
  imagen: Imagen.optional(),
  destacado: z.boolean().optional(),
});
export type Item = z.infer<typeof Item>;

/** Los textos de una sección. Cada tipo usa algunos (ver catalogo.ts). */
export const Datos = z.object({
  sobretitulo: corto(80).optional(),
  titulo: corto(160).optional(),
  texto: corto(600).optional(),
  boton: corto(30).optional(),
  items: z.array(Item).max(12).optional(),
  /** Imágenes dentro de `medios/`: las vueltas del objeto que gira, o la de la portada. */
  imagenes: z.array(Imagen).max(48).optional(),
  /** Imagen de fondo de la portada. */
  telon: Imagen.optional(),
  /** Dibujo de la portada que responde al cursor (dibujos.ts); con una foto no sale. */
  dibujo: z.enum(DIBUJOS).optional(),
});
export type Datos = z.infer<typeof Datos>;

export const FONDOS = ["base", "alterna", "oscura"] as const;

export const Seccion = z.object({
  id: z.string().regex(SLUG),
  tipo: IdTipo,
  variante: z.string().max(30),
  datos: Datos.default({}),
  /** Su fondo; sin esto se alternan solos. */
  fondo: z.enum(FONDOS).optional(),
  /** Textos de partida que escribió Geeper y la persona todavía no tocó. */
  borrador: z.boolean().optional(),
});
export type Seccion = z.infer<typeof Seccion>;

export const NegocioWeb = z.object({
  nombre: corto(80).min(1, "Escribe el nombre de tu negocio"),
  preset: IdPreset.default("generico"),
  descripcion: corto(400).optional(),
  whatsapp: z.string().trim().max(30).optional(),
  correo: z.union([z.literal(""), z.email("Ese correo no parece válido")]).optional(),
  telefono: corto(30).optional(),
  ciudad: corto(80).optional(),
  direccion: corto(160).optional(),
  /** Su página o red social de siempre. */
  enlace: corto(300).optional(),
  idioma: z.string().max(10).default("es"),
  color: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).optional(),
  /** Nombre del archivo en `medios/`. */
  logo: z.string().regex(/^[\w-]+\.(webp|png|jpg|jpeg|svg)$/).optional(),
});
export type NegocioWeb = z.infer<typeof NegocioWeb>;

export const Web = z.object({
  version: z.literal(VERSION),
  id: z.string().regex(SLUG),
  negocio: NegocioWeb,
  objetivo: IdObjetivo,
  estilo: z.object({
    tema: IdTema,
    movimiento: z.enum(["suave", "vivo", "profundo", "ninguno"]).default("suave"),
    /** Cómo se ve la marca, copiado al crear la web; se usa mientras `conMarca`. */
    marca: Aspecto.optional(),
    conMarca: z.boolean().optional(),
  }),
  secciones: z.array(Seccion).max(20),
  /** La persona ya eligió su estilo (paso 2). */
  elegido: z.boolean().optional(),
  /** Se diseña a mano en el editor visual: el sitio sale de `diseno.json` (diseno.ts). */
  libre: z.boolean().optional(),
  /** Procedencia inicial, independiente de las ediciones posteriores. */
  partida: z.enum(["copia", "repositorio"]).optional(),
  /**
   * Salió de otra web, capturada con el replicador de Craft Anything (webs/replica.ts). Sus fotos quedan
   * en `referencia/`. `propia`: la persona dijo que esa web es suya y se copiaron sus textos.
   */
  origen: z.object({ url: z.string().max(2000), titulo: z.string().max(200).default(""), propia: z.boolean().default(false), fecha: z.string() }).optional(),
  actualizada: z.string(),
});
export type Web = z.infer<typeof Web>;

export const estiloEnUso = (w: Pick<Web, "estilo">): IdEstiloWeb => (w.estilo.conMarca && w.estilo.marca ? "marca" : w.estilo.tema);

export function conEstilo(web: Web, estilo: IdEstiloWeb): Web {
  if (estilo !== "marca") return { ...web, estilo: { ...web.estilo, tema: estilo, conMarca: undefined } };
  if (!web.estilo.marca) throw new Error("Esta web no tiene guardada la identidad de una marca.");
  return { ...web, estilo: { ...web.estilo, conMarca: true } };
}
