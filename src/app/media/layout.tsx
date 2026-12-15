import type { Metadata } from "next";

export const metadata: Metadata = { title: "Apps" };

export default function Seccion({ children }: { children: React.ReactNode }) {
  return children;
}
