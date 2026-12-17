import { Suspense } from "react";
import { ReporteNegocio } from "@/components/reporte-negocio";

export default function Pagina() {
  // El negocio y el mes van en la dirección (?negocio=&mes=): Next pide un Suspense alrededor.
  return (
    <Suspense>
      <ReporteNegocio />
    </Suspense>
  );
}
