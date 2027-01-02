import { getTranslations } from "next-intl/server";
import { ListaTrabajos } from "@/components/lista-trabajos";

export default async function Trabajos() {
  const t = await getTranslations("destinos");
  return (
    <section>
      <h1 className="titulo-pagina mb-4">{t("trabajos.titulo")}</h1>
      <ListaTrabajos />
    </section>
  );
}
