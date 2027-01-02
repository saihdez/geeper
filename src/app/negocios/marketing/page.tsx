import { Suspense } from "react";
import { PaginaMarketing } from "@/components/marketing-negocio";

export default function Pagina() {
  // El negocio va en la dirección (?negocio=): Next pide un Suspense alrededor de useSearchParams.
  return (
    <Suspense>
      <PaginaMarketing />
    </Suspense>
  );
}
