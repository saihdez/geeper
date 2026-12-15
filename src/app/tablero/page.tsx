import { Suspense } from "react";
import { TableroIdeas } from "@/components/tablero-ideas";

export default function Tablero() {
  return (
    <Suspense fallback={<p className="text-tenue">Cargando…</p>}>
      <TableroIdeas />
    </Suspense>
  );
}
