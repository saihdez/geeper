import type { Metadata } from "next";

export const metadata: Metadata = { title: "Juegos" };

export default function Seccion({ children }: { children: React.ReactNode }) {
  return children;
}
