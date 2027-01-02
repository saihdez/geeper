"use client";
/** Piezas de interfaz de las pantallas de ajustes (Media → Configuración, Configuración de Geeper, actualizar apps). */

export const BOTON = "boton shrink-0";

export function Interruptor({ activo, cambiar, etiqueta }: { activo: boolean; cambiar: (v: boolean) => void; etiqueta: string }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} onClick={() => cambiar(!activo)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${activo ? "bg-[#30d158]" : "bg-[#78788052]"}`}>
      <span className={`absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/.15),0_3px_1px_rgb(0_0_0/.06)] transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${activo ? "translate-x-5" : "translate-x-0"}`} />
    </button>
  );
}

export function Fila({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 max-sm:gap-2 max-sm:py-2 [&+&]:border-t [&+&]:border-white/[.08]">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{titulo}</p>
        {ayuda && <p className="mt-0.5 text-sm text-tenue max-sm:line-clamp-2 max-sm:text-xs">{ayuda}</p>}
      </div>
      {children}
    </div>
  );
}

export const Caja = ({ titulo, children }: { titulo?: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    {titulo && <h2 className="titulo-grupo px-4">{titulo}</h2>}
    <div className="rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel">{children}</div>
  </section>
);

export const Lateral = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <aside className="space-y-3 self-start rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-5">
    <h2 className="text-[15px] font-semibold">{titulo}</h2>
    {children}
  </aside>
);
export const Dato = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-tenue">{k}</span><span className="text-right">{v}</span></div>
);
