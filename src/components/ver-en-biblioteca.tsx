import Link from "next/link";
import type { Categoria } from "@/lib/biblioteca";

/** «Ver todo en la Biblioteca», junto a la lista de lo hecho en cada ventana de crear. */
export function VerEnBiblioteca({ categoria }: { categoria: Categoria }) {
  return <Link href={`/biblioteca?c=${categoria}`} className="text-sm font-normal text-tenue underline">Ver todo en la Biblioteca</Link>;
}
