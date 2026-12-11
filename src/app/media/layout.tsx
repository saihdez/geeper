import type { Metadata } from "next";

export const metadata: Metadata = { title: "Mis archivos" };

export default function Seccion({ children }: { children: React.ReactNode }) {
  return children;
}
