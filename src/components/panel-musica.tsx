"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useEffect, useRef, useState } from "react";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, numero, postJson, useGuardeAntes, useSondeo } from "./comun";

interface Datos {
  listo: boolean;
  hayMusica?: boolean;
  actual?: { id: string; nombre: string; animo: string } | null;
  licencia?: string | null;
  sugerido?: string;
  animos?: Record<string, string>;
  canciones?: { id: string; nombre: string; animo: string; segundos: number; muestra: string }[];
  /** La canción creada con IA que suena, si es una de ésas. */
  creada?: { nombre: string; animo: string } | null;
  /** Crear música con ACE-Step (Wan2GP instalado) y cuánto tiene que durar. */
  ia?: { listo: boolean; segundos: number };
  creando?: { id: string; estado: string; etapa: string | null; progreso: number; error: string | null } | null;
}

const INTENSIDADES = [
  { id: "suave", nombre: "Suave", ayuda: "La imagen se acerca un poco cada tanto." },
  { id: "marcada", nombre: "Marcada", ayuda: "Golpes más seguidos y los textos entran con el ritmo." },
] as const;

/** «Que la imagen siga la música»: apagado de entrada; sin música o sin pulso estable, dice por qué. */
function SeguirMusica({ proyectoId, ocupado, alCambiar }: { proyectoId: string; ocupado: boolean; alCambiar: () => void }) {
  const { datos, recargar } = useSondeo<{ hayMusica: boolean; conPulso: boolean; intensidad: "suave" | "marcada" | null }>(`/api/proyectos/${proyectoId}/musica`, () => 60_000);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!datos) return null;
  const activa = datos.intensidad;
  const motivo = !datos.hayMusica ? "Primero elige una canción." : !datos.conPulso ? "Esta canción no tiene un ritmo claro: prueba con otra." : null;

  async function fijar(intensidad: "suave" | "marcada" | null) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion: { tipo: "fijarRitmo", intensidad } });
      await recargar();
      alCambiar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(activa)} disabled={ocupado || enviando || (!activa && Boolean(motivo))} onChange={(e) => void fijar(e.target.checked ? "suave" : null)} />
        Que la imagen siga la música
      </label>
      {motivo && <p className="text-xs text-tenue">{motivo}</p>}
      {activa && (
        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Cuánto sigue la música">
          {INTENSIDADES.map((i) => (
            <button key={i.id} type="button" role="radio" aria-checked={activa === i.id} disabled={ocupado || enviando} onClick={() => void fijar(i.id)}
              className={`rounded-full border px-3 py-1 text-sm ${activa === i.id ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {i.nombre}
            </button>
          ))}
          <span className="text-xs text-tenue">{INTENSIDADES.find((i) => i.id === activa)?.ayuda}</span>
        </div>
      )}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </div>
  );
}

/**
 * Música del video en 2 pasos: qué ánimo (viene marcado el que encaja con el tema) y qué canción,
 * escuchándolas antes. Son las canciones libres que vienen con Geeper (CC0): entran al instante, sin
 * tarjeta de video, y se pueden usar en videos con fines comerciales. Si ninguna convence, un tercer paso
 * crea una canción del ánimo elegido y del largo del video (ACE-Step, en esta computadora).
 */
export function PanelMusica({ proyectoId, ocupado, alCambiar }: { proyectoId: string; ocupado: boolean; alCambiar: () => void }) {
  // Mientras se crea una canción, se mira seguido para mostrar el avance y ponerla al terminar.
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/musica-libre`, (d) => (d?.creando && d.creando.estado !== "fallido" ? 3000 : 60_000));
  const [descripcion, setDescripcion] = useState("");
  // Al terminar de crearse, el editor recarga una vez para que «En vivo» suene con la canción nueva.
  const creadaVista = useRef<string | null | undefined>(undefined);
  const creadaAhora = datos?.creada?.nombre ?? null;
  useEffect(() => {
    if (creadaVista.current !== undefined && creadaAhora && creadaAhora !== creadaVista.current) alCambiar();
    if (datos) creadaVista.current = creadaAhora;
  }, [creadaAhora, datos, alCambiar]);
  const guarde = useGuardeAntes();
  // Hasta que la persona toque otro, se ve el ánimo de la canción que suena o el que sugiere el tema.
  const [elegido, setAnimo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  if (!datos?.listo || !datos.canciones?.length || !datos.animos) return null;
  const animo = elegido ?? datos.actual?.animo ?? datos.sugerido ?? "upbeat";

  async function enviar(cuerpo: { cancion: string } | { quitar: true }, ok: string) {
    setEnviando(true);
    setMsg(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/musica-libre`, cuerpo);
      setMsg({ tipo: "ok", texto: ok });
      await recargar();
      alCambiar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  async function crear() {
    setEnviando(true);
    setMsg(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/musica-ia`, { animo, descripcion: descripcion.trim() || undefined });
      setMsg({ tipo: "ok", texto: "Creando la canción. Entra sola al video cuando termine; el avance se ve aquí y en «Trabajos»." });
      await recargar();
    } catch (e) {
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  const creandoAhora = !!datos.creando && datos.creando.estado !== "fallido";
  const faltaCrear = faltanConGuardar(guarde);
  const suena = datos.creada
    ? `Suena una canción creada para este video («${datos.creada.nombre}»).`
    : datos.actual
    ? `Suena «${datos.actual.nombre}» (${datos.animos[datos.actual.animo]?.toLowerCase() ?? datos.actual.animo}).`
    : datos.hayMusica
      ? "Suena la música del estilo."
      : "Este video no tiene música.";
  const canciones = datos.canciones.filter((c) => c.animo === animo);

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-musica">
      <div>
        <h2 id="titulo-musica" className="font-medium">Música</h2>
        <p className="text-sm text-tenue">{suena} Las de aquí vienen con Geeper y se pueden usar en videos con fines comerciales.</p>
        {datos.hayMusica && !datos.actual && datos.licencia && /desconocid|revisar/i.test(datos.licencia) && (
          <p className="mt-1 text-sm text-amber-200">No se sabe si la música del estilo se puede usar con fines comerciales. Si vas a monetizar el video, mejor elige una de aquí.</p>
        )}
      </div>

      <div className="space-y-1">
        <p className="etiqueta">1. ¿Qué ánimo?</p>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Ánimo de la música">
          {Object.entries(datos.animos).map(([id, nombre]) => (
            <button key={id} type="button" aria-pressed={animo === id} onClick={() => setAnimo(id)}
              className={`rounded-full border px-3 py-1 text-sm ${animo === id ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {nombre}{id === datos.sugerido ? " · recomendado para este tema" : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <p className="etiqueta">2. Escúchalas y elige una</p>
        <ul className="space-y-2">
          {canciones.map((c) => {
            const es = datos.actual?.id === c.id;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-36 text-sm">{c.nombre} <span className="text-tenue">· {numero(c.segundos, 0)} s, se repite</span></span>
                <audio controls preload="none" src={c.muestra} className="h-7 max-w-56" aria-label={`Escuchar «${c.nombre}»`} />
                {es
                  ? <span className="text-sm text-emerald-300">Es la que suena</span>
                  : <button type="button" className="boton" disabled={ocupado || enviando}
                      onClick={() => void enviar({ cancion: c.id }, `Listo: ahora suena «${c.nombre}». Escúchalo en «En vivo». Para que los cortes caigan al ritmo, usa «Alinear cortes al ritmo» en «Más opciones».`)}>
                      Usar esta
                    </button>}
              </li>
            );
          })}
        </ul>
      </div>

      <SeguirMusica key={`${datos.actual?.id ?? ""}-${datos.creada?.nombre ?? ""}-${datos.hayMusica}`} proyectoId={proyectoId} ocupado={ocupado || enviando} alCambiar={alCambiar} />

      {datos.ia?.listo && (
        <div className="space-y-2 rounded-lg border border-borde p-3">
          <p className="etiqueta">3. ¿Ninguna te convence? Crea una para este video</p>
          <p className="text-sm text-tenue">
            Una canción nueva, sin letra, {datos.animos[animo]?.toLowerCase() ?? animo} y de {numero(datos.ia.segundos, 0)} segundos, como el video.
            Se hace en esta computadora con la tarjeta de video (unos 2 minutos; la primera vez baja el modelo, hasta 9 GB) y se puede usar con fines comerciales.
          </p>
          {creandoAhora ? (
            <div className="space-y-1" role="status">
              <p className="text-sm">{datos.creando!.etapa ?? "En la fila, esperando la tarjeta de video"}</p>
              <Barra valor={datos.creando!.progreso} etiqueta="Avance de la canción" />
            </div>
          ) : (
            <>
              <label className="block space-y-1 text-sm" htmlFor="musica-descripcion">
                <span className="text-tenue">Si quieres, di cómo la imaginas (opcional):</span>
                <input id="musica-descripcion" className="campo" maxLength={300} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Por ejemplo: con guitarra española y un poco de misterio" />
              </label>
              <AvisoTarjeta g={guarde} />
              <div className="space-y-1">
                <SelectorModelo tarea="musica" />
                <button type="button" className="boton boton-primario" disabled={ocupado || enviando || faltaCrear.length > 0}
                  aria-describedby={faltaCrear.length ? guarde.idFalta : undefined} onClick={() => void crear()}>
                  {enviando ? "Enviando…" : datos.creada ? "Crear otra" : "Crear la canción"}
                </button>
                <LineaFalta id={guarde.idFalta} faltan={faltaCrear} />
              </div>
              {datos.creando?.estado === "fallido" && <Aviso tipo="error">No se pudo crear la última: {datos.creando.error || "falló sin decir por qué"}. Puedes volver a intentarlo.</Aviso>}
            </>
          )}
        </div>
      )}

      {datos.hayMusica && (
        <button type="button" className="boton" disabled={ocupado || enviando}
          onClick={() => { if (confirm("¿Quitar la música de este video? Se puede volver a poner aquí mismo.")) void enviar({ quitar: true }, "Listo: el video quedó sin música."); }}>
          Quitar la música
        </button>
      )}
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
    </section>
  );
}
