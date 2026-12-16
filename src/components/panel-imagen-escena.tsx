"use client";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { SelectorModelo } from "@/components/selector-modelo";
import { useState } from "react";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "./comun";

interface TrabajoV { id: string; estado: string; etapa: string | null; progreso: number; error: string | null; escena: string | null }
interface Datos { falta: string | null; trabajos: TrabajoV[] }

const MODOS = [
  { id: "retocar", titulo: "Cambiar algo de esta imagen", texto: "Dices qué cambiar y el resto queda igual.", ejemplo: "Por ejemplo: que sea de noche, con luces de ciudad" },
  { id: "crear", titulo: "Una imagen nueva", texto: "La describes y la IA la dibuja desde cero.", ejemplo: "Por ejemplo: un faro en un acantilado al atardecer, con olas grandes" },
] as const;
type Modo = (typeof MODOS)[number]["id"];

/**
 * «Imagen con IA» en cada escena: retocar la imagen que se ve con una instrucción o dibujar una nueva
 * (imagen-escena.ts, en la tarjeta de este equipo). La nueva reemplaza la de la escena; «Historial» la deshace.
 */
export function PanelImagenEscena({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <details className="text-sm" open={abierto} onToggle={(ev) => setAbierto((ev.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-tenue">Imagen con IA <span className="text-xs">(cambiar algo de la imagen o dibujar una nueva)</span></summary>
      {abierto && <Form proyectoId={proyectoId} escena={escena} numero={numero} ocupado={ocupado} />}
    </details>
  );
}

function Form({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/imagen-escena`, 3000);
  const [modo, setModo] = useState<Modo>("retocar");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  if (!datos) return <p className="mt-2 text-xs text-tenue">Cargando…</p>;
  if (datos.falta) return <div className="mt-3"><Aviso tipo="alerta">{datos.falta}</Aviso></div>;
  const trabajo = datos.trabajos.find((t) => t.escena === escena);
  const m = MODOS.find((x) => x.id === modo)!;
  const faltan = faltanConGuardar(guarde, texto.trim().length < 3 ? [modo === "crear" ? "describir la imagen" : "escribir qué cambiar"] : []);

  async function enviar() {
    setError(null);
    setEnviando(true);
    try {
      await postJson(`/api/proyectos/${proyectoId}/imagen-escena`, { escena, pedido: { modo, texto: texto.trim() } });
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (trabajo && trabajo.estado !== "fallido") {
    return (
      <div className="mt-3 space-y-1" role="status">
        <p>{trabajo.estado === "pendiente" ? "En la fila, esperando la tarjeta de video." : trabajo.etapa || "Dibujando…"} Al terminar, la imagen nueva entra sola en la escena {numero}.</p>
        <Barra valor={trabajo.progreso} etiqueta={`Avance de la imagen de la escena ${numero}`} />
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      {trabajo?.estado === "fallido" && <Aviso tipo="error">No se pudo hacer la última imagen: {trabajo.error || "falló sin decir por qué"}. Puedes volver a intentarlo.</Aviso>}
      <div className="space-y-1">
        <p className="etiqueta">1. ¿Qué quieres?</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Qué hacer con la imagen">
          {MODOS.map((o) => (
            <button key={o.id} type="button" aria-pressed={modo === o.id} onClick={() => setModo(o.id)}
              className={`rounded border p-2 text-left ${modo === o.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
              <span className="block text-sm font-medium">{o.titulo}</span>
              <span className="block text-xs text-tenue">{o.texto}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="block space-y-1" htmlFor={`imagen-ia-${escena}`}>
        <span className="etiqueta">2. {modo === "crear" ? "Descríbela" : "¿Qué le cambias?"}</span>
        <textarea id={`imagen-ia-${escena}`} className="campo min-h-16" maxLength={400} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={m.ejemplo} />
      </label>
      <p className="text-xs text-tenue">
        Tarda alrededor de un minuto. La imagen nueva reemplaza la de la escena {numero}; si no te gusta, vuelve atrás en «Historial».
        Después puedes darle movimiento con «Animar esta escena con IA». Se puede usar con fines comerciales.
      </p>
      <AvisoTarjeta g={guarde} />
      <div className="space-y-1">
        <SelectorModelo tarea="imagen-escena" />
        <button type="button" className="boton boton-primario" disabled={ocupado || enviando || faltan.length > 0}
          aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void enviar()}>
          {enviando ? "Enviando…" : modo === "crear" ? "3. Dibujar la imagen" : "3. Cambiar la imagen"}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <EnlaceWorkflows categoria="Imágenes" proyecto={proyectoId} escena={escena} />
    </div>
  );
}
