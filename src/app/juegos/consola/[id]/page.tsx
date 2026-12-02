import { notFound } from "next/navigation";
import { JuegoConsola } from "@/components/consola";
import { IdConsola } from "@/lib/consola";

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!IdConsola.safeParse(id).success) notFound();
  return <JuegoConsola id={id} />;
}
