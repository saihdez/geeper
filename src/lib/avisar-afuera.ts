/**
 * Qué decir cuando la persona está en otra ventana: el avance en el título de la pestaña y qué terminó.
 * Reglas tomadas de Veylit (github.com/code-savan/veylit, MIT): cada noticia una sola vez, al final y no a cada paso,
 * y varias juntas se dicen en una. Funciones puras; quien las usa es components/avisar-afuera.tsx.
 */
export interface TareaAfuera { id: string; tipo: string; estado: string; progreso: number; proyecto: { id: string } | null }

const activa = (t: TareaAfuera) => t.estado === "pendiente" || t.estado === "corriendo";
const seCorto = (t: TareaAfuera) => t.estado === "fallido" || t.estado === "interrumpido";
/** La misma tanda: los pasos de un video, o varias tareas iguales sin video (una tanda de clips). */
const mismaTanda = (a: TareaAfuera, b: TareaAfuera) => (a.proyecto || b.proyecto ? a.proyecto?.id === b.proyecto?.id : a.tipo === b.tipo);

/** «43 % · Clips · Geeper»; sin nada corriendo, el título de siempre. */
export function tituloConAvance(base: string, tareas: readonly TareaAfuera[]): string {
  const corriendo = tareas.find((t) => t.estado === "corriendo");
  return corriendo ? `${Math.round(Math.min(1, Math.max(0, corriendo.progreso)) * 100)} % · ${base}` : base;
}

/**
 * Las tareas que acaban de terminar y ya se pueden contar. Un fallo se dice enseguida; lo que salió bien espera a que
 * termine su tanda, y de la tanda queda la última. Lo que la persona detuvo o puso en pausa no es noticia.
 */
export function queTermino(antes: readonly TareaAfuera[], ahora: readonly TareaAfuera[]): string[] {
  const vivas = ahora.filter((t) => activa(t) || t.estado === "pausado");
  const acabaron = antes.filter(activa).flatMap((t) => {
    const hoy = ahora.find((x) => x.id === t.id);
    // La que salió bien deja de venir a los pocos segundos (api/trabajos/activos): si no está, terminó.
    return !hoy || hoy.estado === "hecho" || seCorto(hoy) ? [hoy ?? { ...t, estado: "hecho" }] : [];
  });
  return acabaron
    .filter((t, i) => seCorto(t) || (!vivas.some((v) => mismaTanda(v, t)) && !acabaron.slice(i + 1).some((v) => mismaTanda(v, t))))
    .map((t) => t.id);
}
