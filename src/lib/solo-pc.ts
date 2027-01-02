/**
 * Rutas que sólo se usan sentado en la PC: ni desde Geeper en la web (puerta-web.ts las rechaza) ni desde
 * otro equipo que entre por GEEPER_URL (docs/VPN.md).
 */
export const SOLO_PC = ["/api/webs/desde-repo", "/api/opiniones/tablero/aprobar", "/api/web", "/api/carpetas", "/api/media/acciones", "/api/sistema/explorador", "/api/sistema/navegador", "/api/mi-carpeta", "/api/musica", "/api/spotify", "/api/brag", "/api/actualizar-geeper", "/api/tele", "/api/islote", "/api/telefono", "/api/pcs", "/api/shady/complementos/limpiar", "/api/shady/complementos/conectar", "/api/shady/pc", "/api/shady/packs", "/api/shady/harness", "/api/shady/github", "/api/shady/prs"];

export function pedidoDeEstaPc(req: Request): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.get("host") ?? "");
}

export function exigirEstaPc(req: Request): void {
  if (!pedidoDeEstaPc(req)) throw new Error("Esto sólo se usa desde la PC donde está Geeper.");
}
