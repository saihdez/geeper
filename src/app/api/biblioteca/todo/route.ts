import { CATEGORIAS, listarBiblioteca } from "@/servicios/biblioteca";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/biblioteca/todo → todo lo hecho con Geeper, por categorías, de lo más nuevo a lo más viejo. */
export async function GET() {
  return manejar(async () => {
    const { idioma, frase } = await contextoIdioma();
    const { elementos, fallaron } = await listarBiblioteca();
    // Con la interfaz en inglés: los títulos de relleno y las líneas de detalle («Publicada», «3 momentos») en inglés.
    const dichos = idioma === "es" ? elementos : elementos.map((e) => ({
      ...e,
      ...(e.tituloGenerico ? { titulo: frase(e.titulo) } : {}),
      ...(e.detalle ? { detalle: frase(e.detalle) } : {}),
    }));
    return json({ categorias: CATEGORIAS, elementos: dichos, fallaron });
  });
}
