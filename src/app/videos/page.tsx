import type { Metadata } from "next";
import { ListaProyectos } from "@/components/lista-proyectos";

export const metadata: Metadata = { title: "Mis videos" };

export default function MisVideos() {
  return <ListaProyectos />;
}
