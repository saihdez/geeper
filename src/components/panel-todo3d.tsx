"use client";
/**
 * «Continuar el video 3D»: un video pedido «Todo en 3D» al que le faltan escenas (se canceló, se pausó o se
 * cortó a mitad) se puede seguir desde aquí. El director salta las escenas listas y retoma la que quedó a
 * medias desde el último cuadro; al terminar se vuelve a crear el video para verlo. Mientras se hace, se
 * puede pausar y reanudar.
 */
import { useState } from "react";
import { Aviso, AvisoTarjeta, Barra, BotonReintentar, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "./comun";
import { etapaSimple } from "@/lib/textos";

interface Datos {
  es3d: boolean;
  pendientes: { numero: number; bloque: string; segundos: number }[];
  minutos: number;
  trabajo: { id: string; estado: string; etapa: string; progreso: number; usaGpu: boolean } | null;
}

/** «unos 40 minutos», «una hora y media» (función pura). */
export function textoDuracion(minutos: number): string {
  if (minutos < 60) return `unos ${Math.max(5, Math.round(minutos / 5) * 5)} minutos`;
  const h = Math.round((minutos / 60) * 2) / 2;
  if (h === 1) return "una hora";
  if (h === 1.5) return "una hora y media";
  return `unas ${String(h).replace(".", ",")} horas`;
}

export function PanelTodo3d({ proyectoId, alCambiar }: { proyectoId: string; alCambiar?: () => void }) {
  // Con un trabajo en marcha se mira seguido; si no, cada minuto (y al volver a la pestaña).
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/todo-3d`, (d) => (d?.trabajo ? 3000 : 60_000), [`trabajos:${proyectoId}`]);
  const guarde = useGuardeAntes();
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!datos?.es3d) return null;
  const t = datos.trabajo;
  if (!t && !datos.pendientes.length) return null;

  async function hacer(f: () => Promise<unknown>) {
    setFallo(null);
    setEnviando(true);
    try {
      await f();
      await recargar();
      alCambiar?.();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }
  const accion = (a: "pausar" | "reanudar") => hacer(() => postJson(`/api/trabajos/${t!.id}`, { accion: a }));
  const faltan = faltanConGuardar(guarde);
  const n = datos.pendientes.length;

  return (
    <section className="tarjeta space-y-3 border-violet-900 p-4" aria-labelledby="todo3d-titulo">
      <h2 id="todo3d-titulo" className="font-medium">Video «Todo en 3D»</h2>
      {t?.estado === "corriendo" && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-sm">Haciendo las escenas en 3D: {etapaSimple(t.etapa, t.estado)}</p>
          <Barra valor={t.progreso} etiqueta="Avance de las escenas 3D" />
          <p className="text-xs text-tenue">Si necesitas la tarjeta para otra cosa, pausa: al reanudar sigue desde el último cuadro dibujado.</p>
          <button type="button" className="boton" disabled={enviando} onClick={() => void accion("pausar")}>Pausar</button>
        </div>
      )}
      {t?.estado === "pendiente" && (
        <div className="space-y-2">
          <p className="text-sm">En cola: empieza en cuanto se libere la tarjeta de video.</p>
          <button type="button" className="boton" disabled={enviando} onClick={() => void accion("pausar")}>Pausar</button>
        </div>
      )}
      {t?.estado === "pausado" && (
        <div className="space-y-2">
          <p className="text-sm">En pausa. Faltan {n} de las escenas en 3D; al reanudar sigue desde el último cuadro dibujado.</p>
          <BotonReintentar usaGpu texto="Reanudar" className="boton boton-primario" disabled={enviando} onClick={() => void accion("reanudar")} />
        </div>
      )}
      {!t && (
        <>
          <p className="text-sm">
            {n === 1 ? "Falta 1 escena" : `Faltan ${n} escenas`} por hacer en 3D (escena {datos.pendientes.map((x) => x.numero).join(", ")}): por ahora
            se ven con su imagen normal. Puedes continuar donde quedó; las que ya están listas no se repiten.
          </p>
          <p className="text-xs text-tenue">
            Tarda {textoDuracion(datos.minutos)} con la tarjeta de video (medido en tu PC: unos 5 segundos por cuadro). Al terminar se vuelve a
            crear el video para que veas el resultado. Puedes pausarlo cuando quieras.
          </p>
          <AvisoTarjeta g={guarde} />
          <button type="button" className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined}
            onClick={() => void hacer(() => postJson(`/api/proyectos/${proyectoId}/todo-3d`, {}))}>
            {enviando ? "Enviando…" : "Continuar el video 3D"}
          </button>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </>
      )}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </section>
  );
}
