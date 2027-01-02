import { Suspense } from "react";
import { ApruebaSemana } from "@/components/anuncios/aprueba-semana";

export default function Pagina() {
  // La semana y el negocio van en la dirección (?desde=&negocio=): Next pide un Suspense alrededor.
  return (
    <Suspense>
      <ApruebaSemana />
    </Suspense>
  );
}
