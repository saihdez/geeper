/**
 * Actualizar la app de escritorio desde Configuración: la web le pregunta al proceso principal de la app por
 * su control local (escritorio/main.ts, abrirControl). Fuera de la app (Geeper en vivo, la web) no hay control
 * y la respuesta lo dice.
 */
export interface EstadoApp {
  /** false: no corre dentro de la app de escritorio. */
  disponible: boolean;
  version?: string;
  /** La instalación trae canal de actualizaciones (builds de GitHub). */
  sePuede?: boolean;
  fase?: "quieto" | "buscando" | "bajando" | "lista" | "al-dia" | "fallo";
  nueva?: string | null;
  progreso?: number | null;
  revisado?: string | null;
  reiniciando?: boolean;
  /** macOS: hay que pasar Geeper a Aplicaciones para que se pueda actualizar. */
  mover?: boolean;
  /** Linux (.deb): al instalar, el equipo pide la contraseña. */
  pideClave?: boolean;
}

const ACCIONES = { buscar: "/actualizacion/buscar", instalar: "/actualizacion/instalar", mover: "/actualizacion/mover" } as const;
export type AccionApp = keyof typeof ACCIONES;

export async function pedirAlControl(accion?: AccionApp, env: Record<string, string | undefined> = process.env): Promise<EstadoApp> {
  const base = env.GEEPER_CONTROL_URL;
  const clave = env.GEEPER_CONTROL_CLAVE;
  if (!base || !clave || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return { disponible: false };
  const r = await fetch(base + (accion ? ACCIONES[accion] : "/actualizacion"), {
    method: accion ? "POST" : "GET",
    headers: { "x-geeper-clave": clave },
    signal: AbortSignal.timeout(5000),
  });
  const cuerpo = (await r.json().catch(() => ({}))) as Omit<EstadoApp, "disponible"> & { error?: string };
  if (!r.ok) throw new Error(cuerpo.error ?? `La app respondió ${r.status}.`);
  return { disponible: true, ...cuerpo };
}
