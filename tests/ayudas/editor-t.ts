/** Traductores en español de los apartados de mensajes/es/editor.json, para probar funciones que reciben «t». */
import { createTranslator, type useTranslations } from "next-intl";
import es from "../../src/i18n/mensajes-es";

const crear = (namespace?: string) => createTranslator({ locale: "es", messages: es, namespace: namespace as never });

export const teEditor = () => crear("editor.editorProyecto") as unknown as ReturnType<typeof useTranslations<"editor.editorProyecto">>;
export const teAvanzada = () => crear("editor.edicionAvanzada") as unknown as ReturnType<typeof useTranslations<"editor.edicionAvanzada">>;
/** El texto en español de una clave completa («editor.editorProyecto.tuVideoListo»). */
export const textoEs = (ruta: string, valores?: Record<string, string | number>): string =>
  (crear() as unknown as (k: string, v?: unknown) => string)(ruta, valores);
