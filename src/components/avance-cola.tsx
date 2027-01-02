"use client";
import { useTranslations } from "next-intl";
import { avanceTrabajos } from "@/lib/avance-trabajos";
import { Barra } from "./comun";

export function AvanceCola({ trabajos }: { trabajos: { estado: string; progreso: number }[] }) {
  const t = useTranslations("trabajos");
  const avance = avanceTrabajos(trabajos);
  // Con una sola tarea, su propia barra ya lo dice.
  if (avance.total < 2) return null;
  const etiqueta = t("promedio", { n: avance.ejecutando, espera: avance.pendientes });
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-tenue">{etiqueta}</span>
        <span className="font-medium tabular-nums">{avance.porcentaje}%</span>
      </div>
      <Barra etiqueta={etiqueta} valor={avance.porcentaje / 100} />
    </div>
  );
}
