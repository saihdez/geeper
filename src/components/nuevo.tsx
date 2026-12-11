"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DesdeCarpeta } from "./desde-carpeta";
import { FormDemo } from "./form-demo";
import { FormNuevo } from "./form-nuevo";

const MODOS = [
  { id: "tema", titulo: "Desde un tema", desc: "Escribes de qué trata y Geeper hace guion, voz e imágenes." },
  { id: "web", titulo: "Desde mi página", desc: "Muestra tu sitio o producto con tu voz." },
  { id: "carpeta", titulo: "Brag: desde una carpeta", desc: "Un proyecto o tus fotos y videos de esta PC." },
] as const;

/** Página Nuevo: elegir de dónde sale el video. `?modo=web` o `?modo=carpeta` abren directo esa opción. */
export function Nuevo() {
  const router = useRouter();
  const pedido = useSearchParams().get("modo");
  const modo = MODOS.find((m) => m.id === pedido)?.id ?? "tema";
  const elegir = (id: (typeof MODOS)[number]["id"]) => router.replace(id === "tema" ? "/nuevo" : `/nuevo?modo=${id}`, { scroll: false });
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-xl font-semibold">Nuevo video</h1>
      <div className="grid gap-2">
        {/* El enlace a Clips va fuera del grupo de opciones (A11-09): no es una de ellas, lleva a otra página. */}
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="¿De dónde sale el video?"
          onKeyDown={(e) => {
            // Flechas entre las opciones, como en cualquier grupo de opciones.
            const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!paso) return;
            e.preventDefault();
            const i = MODOS.findIndex((m) => m.id === modo);
            const sig = MODOS[(i + paso + MODOS.length) % MODOS.length]!;
            elegir(sig.id);
            (e.currentTarget.querySelector(`[data-modo="${sig.id}"]`) as HTMLElement | null)?.focus();
          }}>
          {MODOS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={modo === m.id} tabIndex={modo === m.id ? 0 : -1} data-modo={m.id}
              className="opcion-tarjeta p-3"
              onClick={() => elegir(m.id)}>
              <span className="block text-sm font-medium">{m.titulo}</span>
              <span className="block text-xs text-tenue">{m.desc}</span>
            </button>
          ))}
        </div>
        <Link href="/clips" className="tarjeta p-3 hover:bg-white/5">
          <span className="block text-sm font-medium">Desde un video largo →</span>
          <span className="block text-xs text-tenue">Saca clips de un directo o una grabación.</span>
        </Link>
      </div>
      {/* Los dos quedan montados (UX-42): cambiar de tarjeta no borra lo que ya se escribió. */}
      <div hidden={modo !== "tema"}><FormNuevo /></div>
      <div hidden={modo !== "web"}><FormDemo /></div>
      {/* Éste sí se monta al elegirlo: mira las carpetas de la PC. */}
      {modo === "carpeta" && <DesdeCarpeta />}
    </div>
  );
}
