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

type Entorno = Record<string, string | undefined>;

async function llamar(ruta: string, metodo: "GET" | "POST", env: Entorno): Promise<Record<string, unknown> | null> {
  const base = env.GEEPER_CONTROL_URL;
  const clave = env.GEEPER_CONTROL_CLAVE;
  if (!base || !clave || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return null;
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { "x-geeper-clave": clave },
    signal: AbortSignal.timeout(5000),
  });
  const cuerpo = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(cuerpo.error ?? `La app respondió ${r.status}.`);
  return cuerpo;
}

export async function pedirAlControl(accion?: AccionApp, env: Entorno = process.env): Promise<EstadoApp> {
  const r = await llamar(accion ? ACCIONES[accion] : "/actualizacion", accion ? "POST" : "GET", env);
  return r ? { disponible: true, ...r } : { disponible: false };
}

/** ¿Geeper se abre solo al encender la computadora? null fuera de la app instalada. Con `poner`, lo cambia. */
export async function alEncender(poner?: boolean, env: Entorno = process.env): Promise<boolean | null> {
  const r = await llamar(poner === undefined ? "/inicio" : `/inicio/${poner ? "si" : "no"}`, poner === undefined ? "GET" : "POST", env);
  return typeof r?.puesto === "boolean" ? r.puesto : null;
}
