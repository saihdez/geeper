"use client";
import { useState } from "react";
import { frasesReporte, type Reporte } from "@/lib/reporte";

/** «Tu semana en números», arriba en Resultados. Sin IA y sin enviar nada: sólo se puede copiar. */
export function ReporteSemana({ reporte }: { reporte: Reporte | null }) {
  const [estado, setEstado] = useState<"" | "ok" | "error">("");
  const frases = reporte ? frasesReporte(reporte) : [];
  return (
    <section className="tarjeta space-y-2 p-4" aria-labelledby="reporte-titulo">
      <h2 id="reporte-titulo" className="font-medium">Tu semana en números</h2>
      {!reporte ? (
        <p className="text-sm text-tenue">El próximo lunes podrás comparar.</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">{frases.map((f) => <li key={f}>{f}</li>)}</ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton" onClick={() => void navigator.clipboard.writeText(`Tu semana en números\n${frases.join("\n")}`).then(() => setEstado("ok"), () => setEstado("error"))}>Copiar resumen</button>
            <span className="text-xs text-tenue" role="status">{estado === "ok" ? "Copiado." : estado === "error" ? "No se pudo copiar: selecciona el texto a mano." : ""}</span>
          </div>
        </>
      )}
    </section>
  );
}
