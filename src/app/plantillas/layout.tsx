import type { Metadata } from "next";

export const metadata: Metadata = { title: "Tu estilo" };

export default function Seccion({ children }: { children: React.ReactNode }) {
  return children;
}
