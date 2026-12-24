/**
 * El uso aproximado de todas las cuentas de un servicio juntas (puro, sirve en el navegador).
 * Cada límite con el mismo nombre («Sesión (5 h)», «Semana»…) se promedia entre las cuentas que lo tienen:
 * la disponibilidad se comprueba por cuenta, antes de promediar.
 */
export interface LimiteUso { nombre: string; usado: number; reinicia: string | null }

// Claude también informa cuotas por modelo. Agotar una de ellas no bloquea los demás modelos.
export function limitesAgotados(limites: LimiteUso[]) {
  return limites.filter((l) => l.usado >= 100 && (!l.nombre.startsWith("Semana (") || l.nombre === "Semana (todos los modelos)"));
}

export function usoTotal(usos: { limites: LimiteUso[] }[]) {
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
  const bloqueadas = conDatos.filter((u) => limitesAgotados(u.limites).length > 0).length;
  return { limites, cuentas: conDatos.length, bloqueadas };
}
