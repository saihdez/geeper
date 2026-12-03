import type { Metadata } from "next";
import { ConectarWeb } from "@/components/conectar-web";

export const metadata: Metadata = { title: "Geeper en la web" };

export default function Pagina() {
  return <ConectarWeb />;
}
