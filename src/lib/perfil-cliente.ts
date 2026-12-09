/** El perfil visto desde el navegador: en la app, por /api/perfil; en la web, guardado en el navegador. */
import { ES_WEB } from "./web";
import { PerfilNegocio } from "./perfil";

const CLAVE = "geeper.perfil";

export async function cargarPerfil(): Promise<PerfilNegocio | null> {
  if (ES_WEB) {
    try {
      const r = PerfilNegocio.safeParse(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null"));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
  const r = await fetch("/api/perfil", { cache: "no-store" });
  if (!r.ok) return null;
  const d = (await r.json().catch(() => ({}))) as { perfil?: unknown };
  const p = PerfilNegocio.safeParse(d.perfil);
  return p.success ? p.data : null;
}

export async function guardarPerfilCliente(cambios: Partial<PerfilNegocio>): Promise<PerfilNegocio> {
  if (ES_WEB) {
    const previo = await cargarPerfil();
    const p = PerfilNegocio.parse({ ...(previo ?? {}), ...cambios });
    window.localStorage.setItem(CLAVE, JSON.stringify(p));
    return p;
  }
  const r = await fetch("/api/perfil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cambios) });
  const d = (await r.json().catch(() => ({}))) as { perfil?: unknown; error?: string };
  if (!r.ok) throw new Error(d.error ?? "No se pudo guardar. Prueba otra vez.");
  return PerfilNegocio.parse(d.perfil);
}
