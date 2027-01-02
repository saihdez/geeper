/**
 * País del evento → zona horaria. El equipo no siempre la sabe bien (Windows usa «Guatemala» para toda
 * Centroamérica), así que se elige por país; los países con varias horas llevan además la región.
 * Los nombres salen de Intl en el idioma de quien lee. Sirve en el navegador y en el servidor.
 */
export const ZONAS: readonly { zona: string; pais: string; region?: string }[] = [
  { zona: "America/Argentina/Buenos_Aires", pais: "AR" },
  { zona: "America/La_Paz", pais: "BO" },
  { zona: "America/Sao_Paulo", pais: "BR", region: "São Paulo, Brasília" },
  { zona: "America/Manaus", pais: "BR", region: "Manaus" },
  { zona: "America/Toronto", pais: "CA", region: "Toronto, Montreal" },
  { zona: "America/Winnipeg", pais: "CA", region: "Winnipeg" },
  { zona: "America/Edmonton", pais: "CA", region: "Calgary, Edmonton" },
  { zona: "America/Vancouver", pais: "CA", region: "Vancouver" },
  { zona: "America/Santiago", pais: "CL" },
  { zona: "America/Bogota", pais: "CO" },
  { zona: "America/Costa_Rica", pais: "CR" },
  { zona: "America/Havana", pais: "CU" },
  { zona: "America/Guayaquil", pais: "EC" },
  { zona: "America/El_Salvador", pais: "SV" },
  { zona: "Europe/Madrid", pais: "ES" },
  { zona: "Atlantic/Canary", pais: "ES", region: "Canarias" },
  { zona: "America/New_York", pais: "US", region: "Miami, Nueva York" },
  { zona: "America/Chicago", pais: "US", region: "Chicago, Houston" },
  { zona: "America/Denver", pais: "US", region: "Denver" },
  { zona: "America/Phoenix", pais: "US", region: "Phoenix" },
  { zona: "America/Los_Angeles", pais: "US", region: "Los Ángeles" },
  { zona: "America/Guatemala", pais: "GT" },
  { zona: "America/Tegucigalpa", pais: "HN" },
  { zona: "America/Mexico_City", pais: "MX", region: "Ciudad de México, Guadalajara, Monterrey" },
  { zona: "America/Cancun", pais: "MX", region: "Cancún" },
  { zona: "America/Hermosillo", pais: "MX", region: "Sonora" },
  { zona: "America/Mazatlan", pais: "MX", region: "Mazatlán, Los Cabos" },
  { zona: "America/Tijuana", pais: "MX", region: "Tijuana" },
  { zona: "America/Managua", pais: "NI" },
  { zona: "America/Panama", pais: "PA" },
  { zona: "America/Asuncion", pais: "PY" },
  { zona: "America/Lima", pais: "PE" },
  { zona: "America/Puerto_Rico", pais: "PR" },
  { zona: "America/Santo_Domingo", pais: "DO" },
  { zona: "America/Montevideo", pais: "UY" },
  { zona: "America/Caracas", pais: "VE" },
];

/** «Costa Rica», «México (Cancún)»; una zona fuera de la lista, por su ciudad. */
export function nombreDeZona(zona: string, idioma = "es"): string {
  const z = ZONAS.find((x) => x.zona === zona);
  if (!z) return (zona.split("/").pop() ?? zona).replace(/_/g, " ");
  const pais = new Intl.DisplayNames([idioma], { type: "region" }).of(z.pais) ?? z.pais;
  return z.region ? `${pais} (${z.region})` : pais;
}

/** Opciones del selector, por orden alfabético; con la actual aunque no esté en la lista. */
export function opcionesDeZona(actual: string, idioma = "es"): { zona: string; nombre: string }[] {
  const zonas = ZONAS.map((z) => z.zona);
  if (!zonas.includes(actual)) zonas.push(actual);
  return zonas.map((zona) => ({ zona, nombre: nombreDeZona(zona, idioma) })).sort((a, b) => a.nombre.localeCompare(b.nombre, idioma));
}

const CLAVE = "geeper-invitaciones-zona";

/** La última zona que eligió la persona en este navegador (null en el servidor o si nunca eligió). */
export function zonaRecordada(): string | null {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

export function recordarZona(zona: string): void {
  try {
    localStorage.setItem(CLAVE, zona);
  } catch {
    // Sin almacenamiento (modo privado): sólo no se recuerda.
  }
}

/** La zona que reporta el equipo. */
export function zonaLocal(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Mexico_City";
  } catch {
    return "America/Mexico_City";
  }
}
