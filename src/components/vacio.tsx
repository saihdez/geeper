import Link from "next/link";

/**
 * Sección todavía vacía (plan de renovación, T8): qué hay aquí, UNA acción principal y «Ver un ejemplo»
 * plegado, que cuenta con palabras cómo queda algo ya hecho (sin datos inventados en la pantalla).
 */
export function Vacio({ texto, accion, ejemplo }: { texto: string; accion?: { texto: string } & ({ href: string } | { alPulsar: () => void }); ejemplo: string }) {
  return (
    <div className="tarjeta space-y-3 p-6 text-center">
      <p className="text-sm text-tenue">{texto}</p>
      {accion && ("href" in accion
        ? <Link href={accion.href} className="boton boton-primario">{accion.texto}</Link>
        : <button type="button" className="boton boton-primario" onClick={accion.alPulsar}>{accion.texto}</button>)}
      <details className="text-sm text-tenue">
        <summary className="cursor-pointer">Ver un ejemplo</summary>
        <p className="mx-auto mt-2 max-w-md">{ejemplo}</p>
      </details>
    </div>
  );
}

/** Lleva a la persona al formulario de la misma pantalla y deja el cursor en su primer campo. */
export function irA(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ behavior: "smooth", block: "start" });
  el?.querySelector<HTMLElement>("textarea, input, button")?.focus({ preventScroll: true });
}
