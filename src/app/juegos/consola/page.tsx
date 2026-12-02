import type { Metadata } from "next";
import { JuegosConsola } from "@/components/consola";

export const metadata: Metadata = { title: "Tus juegos de consola" };

export default function Pagina() {
  return <JuegosConsola />;
}
