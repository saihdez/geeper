import { notFound } from "next/navigation";
import { Juego } from "@/components/juego";
import { IdJuego } from "@/lib/juegos-texto";

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!IdJuego.safeParse(id).success) notFound();
  return <Juego id={id} />;
}
