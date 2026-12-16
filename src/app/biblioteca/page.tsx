import type { Metadata } from "next";
import { Suspense } from "react";
import { Biblioteca } from "@/components/biblioteca";

export const metadata: Metadata = { title: "Biblioteca" };

export default function PaginaBiblioteca() {
  return (
    <Suspense fallback={<p className="text-tenue">Cargando…</p>}>
      <Biblioteca />
    </Suspense>
  );
}
