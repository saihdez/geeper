import { Suspense } from "react";
import { PaginaWorkflows } from "@/components/workflows";

export default function Workflows() {
  return (
    <Suspense fallback={<p className="text-tenue">Cargando…</p>}>
      <PaginaWorkflows />
    </Suspense>
  );
}
