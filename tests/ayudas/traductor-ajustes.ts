/**
 * Un traductor en español para probar las funciones de Configuración, Sistema, Cuentas y Mi negocio que reciben
 * `t` (como lo da `useTranslations` en un componente): `tEs("ajustes.sistema")`.
 */
import { createTranslator } from "next-intl";
import es from "../../src/i18n/mensajes-es";

export const tEs = <N extends string>(namespace: N) => createTranslator({ locale: "es", messages: es, namespace: namespace as never }) as never;
