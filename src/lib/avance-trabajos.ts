/** Media de la cola actual. Un trabajo en espera pesa lo mismo que uno en ejecución. */
export function avanceTrabajos(trabajos: { estado: string; progreso: number }[]) {
  let ejecutando = 0;
  let pendientes = 0;
  let suma = 0;
  for (const t of trabajos) {
    if (t.estado === "pendiente") pendientes++;
    else if (t.estado === "corriendo") ejecutando++;
    else continue;
    if (Number.isFinite(t.progreso)) suma += Math.max(0, Math.min(1, t.progreso));
  }
  const total = pendientes + ejecutando;
  // La cola activa aún no terminó, incluso si un motor avisa 1 antes de guardar.
  return { ejecutando, pendientes, total, porcentaje: total ? Math.min(99, Math.floor(suma * 100 / total)) : 0 };
}
