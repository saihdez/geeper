"use client";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";

/** Una ventana (<dialog>) con título y cerrar: lo que no cabe bien dentro de una tarjeta angosta. Escape también pasa por `cerrar`. */
export function Ventana({ abierta, cerrar, titulo, ancho = "44rem", children }: { abierta: boolean; cerrar: () => void; titulo: string; ancho?: string; children: React.ReactNode }) {
  const t = useTranslations("comun");
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    if (!abierta && d.open) d.close();
  }, [abierta]);
  return (
    <dialog ref={ref} onClose={cerrar} onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); cerrar(); } }} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }} aria-labelledby={id}
      className="ventana" style={{ width: `min(${ancho}, calc(100vw - 2rem))` }}>
      {abierta && (
        <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 id={id} className="min-w-0 text-lg font-semibold break-words">{titulo}</h2>
            <button type="button" className="boton-cerrar" aria-label={t("cerrar")} onClick={cerrar}>
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
