export interface DatosCreditos {
  listo: boolean;
  hacenFalta?: boolean;
  lineas?: string[];
  avisos?: string[];
  cortesia?: string | null;
}

/** El texto de créditos que va al final de la descripción (vacío si no hace falta ninguno). */
export function textoCreditos(d: Pick<DatosCreditos, "hacenFalta" | "lineas"> | null): string {
  return d?.hacenFalta && d.lineas?.length ? `Créditos:\n${d.lineas.join("\n")}` : "";
}
