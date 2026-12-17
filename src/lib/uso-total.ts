/**
 * El uso aproximado de todas las cuentas de un servicio juntas (puro, sirve en el navegador).
 * Cada límite con el mismo nombre («Sesión (5 h)», «Semana»…) se promedia entre las cuentas que lo tienen:
 * con dos cuentas al 100 % y al 0 %, queda la mitad del total disponible.
 */
export interface LimiteUso { nombre: string; usado: number; reinicia: string | null }

export function usoTotal(usos: { limites: LimiteUso[] }[]): { limites: LimiteUso[]; cuentas: number } {
  const conDatos = usos.filter((u) => u.limites.length > 0);
  const suma = new Map<string, { total: number; n: number }>();
  for (const u of conDatos) {
    for (const l of u.limites) {
      const s = suma.get(l.nombre) ?? { total: 0, n: 0 };
      s.total += Math.max(0, Math.min(100, l.usado));
      s.n += 1;
      suma.set(l.nombre, s);
    }
  }
  const limites = [...suma].map(([nombre, s]) => ({ nombre, usado: Math.round(s.total / s.n), reinicia: null }));
  return { limites, cuentas: conDatos.length };
}
