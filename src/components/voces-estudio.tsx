"use client";
import { useState } from "react";
import { Aviso, AvisoTarjeta, LineaFalta, archivo, faltanConGuardar, pedir, postJson, useGuardeAntes } from "./comun";

export interface DatosEstudio {
  listo: boolean;
  voces: { voz: string; nombre: string; detalle: string; muestra: string | null }[];
  /** Ya ordenados: por para qué sirven (`grupo`) y del más rápido al más lento. */
  clonadores: { motor: string; nombre: string; detalle: string; grupo?: string }[];
}

/**
 * Voces de estudio (voces-estudio.ts): las voces listas de ZONOS3 y tus voces de la biblioteca dichas por
 * otro modelo (Chatterbox o Qwen3-TTS). Más naturales que las rápidas; usan la tarjeta de video.
 */
export function VocesEstudio({ datos, guardadas, idioma, actual, usar, ocupado, alCambiar }: {
  datos: DatosEstudio;
  guardadas: { id: string; nombre: string }[];
  idioma: string;
  actual: { motor: string; voz: string };
  usar: (voz: string, nombre: string) => Promise<void>;
  ocupado: boolean;
  alCambiar: () => void;
}) {
  const guarde = useGuardeAntes();
  const [trabajo, setTrabajo] = useState<string | null>(null);
  const [etapa, setEtapa] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sinMuestra = datos.voces.filter((v) => !v.muestra).length;
  const faltan = faltanConGuardar(guarde);
  const enUso = (voz: string) => actual.motor === "wan2gp" && actual.voz === voz;

  if (!datos.listo) return <p className="text-xs text-tenue">Las voces de estudio necesitan Wan2GP: se instala desde Sistema.</p>;

  async function crearMuestras() {
    setError(null);
    try {
      const r = await postJson<{ trabajo: string }>("/api/voces/muestras", { idioma });
      setTrabajo(r.trabajo);
      // Se pregunta cada 4 s hasta que termine; al terminar se recargan las voces con sus muestras.
      const vigilar = async (): Promise<void> => {
        const e = await pedir<{ estado: string; etapa: string; error: string | null }>(`/api/voces/muestras?trabajo=${r.trabajo}`);
        setEtapa(e.estado === "pendiente" ? "En espera: la tarjeta de video está ocupada" : e.etapa);
        if (e.estado === "hecho") return void (setTrabajo(null), alCambiar());
        if (e.estado === "error" || e.estado === "cancelado" || e.estado === "interrumpido") return void (setTrabajo(null), setError(e.error ?? "No salieron las muestras."));
        await new Promise((ok) => setTimeout(ok, 4000));
        return vigilar();
      };
      await vigilar();
    } catch (e) {
      setTrabajo(null);
      setError((e as Error).message);
    }
  }

  const tarjeta = (clave: string, titulo: string, detalle: string, escuchar: React.ReactNode, voz: string) => (
    <li key={clave} className={`space-y-2 rounded-lg border p-3 ${enUso(voz) ? "border-sky-500 bg-sky-950/30" : "border-borde"}`}>
      <div>
        <p className="font-medium">{titulo}{enUso(voz) && <span className="ml-2 rounded bg-sky-800 px-1.5 py-0.5 text-xs">En uso</span>}</p>
        <p className="text-xs text-tenue">{detalle}</p>
      </div>
      {escuchar}
      {!enUso(voz) && <button type="button" className="boton" disabled={ocupado} onClick={() => void usar(voz, titulo)}>Usar esta voz</button>}
    </li>
  );

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-medium">Voces de estudio</h4>
        <p className="text-xs text-tenue">Más naturales y con más emoción. Usan la tarjeta de video al decir el guion, así que tardan un poco más.</p>
      </div>
      {datos.voces.length > 0 && (
        <ul className="rejilla-tarjetas gap-2">
          {datos.voces.map((v) => tarjeta(v.voz, v.nombre, v.detalle, v.muestra
            ? <audio controls preload="none" src={archivo(v.muestra)} className="h-8 w-full" />
            : <p className="text-xs text-tenue">Sin muestra todavía</p>, v.voz))}
        </ul>
      )}
      {sinMuestra > 0 && (
        <div className="space-y-2">
          {trabajo ? <p className="text-xs" role="status">{etapa || "Creando las muestras…"}</p> : (
            <>
              <AvisoTarjeta g={guarde}>Se crean las {sinMuestra} muestras juntas, en unos 2 minutos. La primera vez baja el modelo de voz (unos 3 GB).</AvisoTarjeta>
              <button type="button" className="boton" disabled={faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void crearMuestras()}>
                Crear las muestras para escucharlas
              </button>
              <LineaFalta id={guarde.idFalta} faltan={faltan} />
            </>
          )}
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {guardadas.length > 0 && datos.clonadores.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-tenue">Tus voces, dichas por otro modelo (la misma voz, otra forma de actuar):</p>
          <ul className="space-y-2">
            {guardadas.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-full min-w-0 font-medium">{g.nombre}</span>
                {datos.clonadores.map((c, i) => {
                  const voz = `${c.motor}:${g.id}`;
                  const titulo = c.grupo && c.grupo !== datos.clonadores[i - 1]?.grupo ? <span key={`g-${c.grupo}`} className="w-full text-xs text-tenue">{c.grupo}</span> : null;
                  return [titulo, enUso(voz)
                    ? <span key={c.motor} className="rounded bg-sky-800 px-1.5 py-0.5 text-xs">En uso · {c.detalle}</span>
                    : <button key={c.motor} type="button" className="boton text-xs" disabled={ocupado} onClick={() => void usar(voz, `${g.nombre} (${c.detalle})`)}>{c.detalle.replace(/^./, (x) => x.toUpperCase())}</button>];
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
