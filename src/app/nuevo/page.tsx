import { SeccionWorkflows } from "@/components/workflows";
import { Suspense } from "react";
import { Nuevo as NuevoVideo } from "@/components/nuevo";

export default function Nuevo() {
  return (
    <Suspense>
      <SeccionWorkflows seccion="nuevo"><NuevoVideo /></SeccionWorkflows>
    </Suspense>
  );
}
