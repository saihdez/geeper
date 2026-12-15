import type { Metadata } from "next";
import { JuegosPc } from "@/components/juegos-pc";

export const metadata: Metadata = { title: "Los juegos de tu computadora" };

export default function Pagina() {
  return <JuegosPc />;
}
