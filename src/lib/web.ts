/**
 * Geeper en la web (docs/WEB.md): la misma interfaz publicada como sitio estático (geeper.vercel.app) que usa el
 * motor de la PC. Este módulo sirve en los dos lados (servidor y navegador) y no importa nada de Node.
 *
 * - `ES_WEB`: este build es el de la web (GEEPER_WEB=1 en next.config.ts lo deja en NEXT_PUBLIC_GEEPER_WEB).
 * - `ruta()`: las navegaciones a la API, a las apps Craft o a otra página que no pasan por <Link> llevan el
 *   prefijo de la web (GEEPER_WEB_BASE; vacío en geeper.vercel.app). Los fetch a /api no lo necesitan: el service worker los atiende igual.
 * - Las páginas con una parte variable (/proyectos/[id]) se exportan una sola vez con MARCADOR en su lugar;
 *   el service worker sirve esa página para cualquier valor y el componente lee el real de la dirección.
 */
export const ES_WEB = process.env.NEXT_PUBLIC_GEEPER_WEB === "1";
export const BASE_WEB = ES_WEB ? (process.env.NEXT_PUBLIC_GEEPER_WEB_BASE ?? "") : "";
export const MARCADOR = "_";

/** Donde está publicada (GEEPER_WEB_ORIGEN la cambia en el motor). */
export const ORIGEN_WEB_POR_DEFECTO = "https://geeper.vercel.app";

/** Puerta del motor para la web (src/lib/puerta-web.ts): sólo atiende a la web, con su clave. */
export const PUERTO_PUERTA = 3301;

/**
 * Instaladores de Geeper con un nombre que no cambia entre builds (los sube .github/workflows/escritorio.yml
 * a la release «integracion»): la web los ofrece como primer paso y cuando no encuentra la PC.
 */
const RELEASE = "https://github.com/saihdez/geeper/releases/download/integracion";
export const INSTALADOR_WINDOWS = `${RELEASE}/Geeper-instalar-win-x64.exe`;
export const INSTALADOR_MAC = `${RELEASE}/Geeper-instalar-mac-arm64.dmg`;
export const INSTALADOR_LINUX = `${RELEASE}/Geeper-instalar-linux-x64.AppImage`;

export type Sistema = "windows" | "mac" | "linux" | "otro";

/** Qué sistema usa la persona, por lo que dice el navegador (función pura; recibe plataforma y userAgent). */
export function sistemaDelNavegador(plataforma: string, userAgent: string): Sistema {
  const t = `${plataforma} ${userAgent}`.toLowerCase();
  if (/iphone|ipad|android/.test(t)) return "otro";
  if (/mac/.test(t)) return "mac";
  if (/win/.test(t)) return "windows";
  if (/linux|x11/.test(t)) return "linux";
  return "otro";
}

/**
 * Abre una página del motor en esta PC (no en la web): emparejar y conectar redes sociales (OAuth) se hacen
 * ahí. La puerta (src/lib/puerta-web.ts, /abrir) lleva a la dirección real del motor. En la PC, la misma ruta.
 */
export function enPc(p: string): string {
  return ES_WEB ? `http://127.0.0.1:${PUERTO_PUERTA}/abrir?ruta=${encodeURIComponent(p)}` : p;
}

/** Una dirección de Geeper («/api/…», «/craft/…», «/proyectos/x») como hay que escribirla en un href o src. */
export function ruta(p: string): string {
  return ES_WEB && p.startsWith("/") && !p.startsWith("//") ? `${BASE_WEB}${p}` : p;
}

/**
 * generateStaticParams de una página con parte variable: en la web, sólo la página del marcador. En la PC no
 * debe existir: con una función (aunque devuelva una lista vacía) Next trata la página como estática y, ya
 * armada, responde 500 (DYNAMIC_SERVER_USAGE) al leer el idioma de las cookies o la base.
 */
export function paramsWeb<K extends string>(clave: K, web = ES_WEB): (() => Promise<Record<K, string>[]>) | undefined {
  return web ? async () => [{ [clave]: MARCADOR } as Record<K, string>] : undefined;
}

/**
 * El valor real de la parte variable, leído de la dirección: `patron` es la ruta con «*» en su lugar
 * («/proyectos/*\/filmcraft»). Null si la dirección no encaja (función pura; recibe el pathname).
 */
export function valorDeRuta(pathname: string, patron: string, base = BASE_WEB): string | null {
  const resto = base && pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  const partes = resto.replace(/\/+$/, "").split("/");
  const molde = patron.split("/");
  if (partes.length !== molde.length) return null;
  let valor: string | null = null;
  for (let i = 0; i < molde.length; i++) {
    if (molde[i] === "*") {
      try {
        valor = decodeURIComponent(partes[i]!);
      } catch {
        return null;
      }
      if (!valor || valor === MARCADOR) return null;
    } else if (molde[i] !== partes[i]) return null;
  }
  return valor;
}
