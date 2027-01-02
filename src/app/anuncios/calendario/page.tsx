import { Suspense } from "react";
import { AgendaAnuncios } from "@/components/anuncios/agenda";

export default function Pagina() {
  // Los filtros viven en la dirección (useSearchParams): Next pide un Suspense alrededor.
  return (
    <Suspense>
      <AgendaAnuncios />
    </Suspense>
  );
}
