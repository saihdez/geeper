import { connection } from "next/server";
import { ConfiguracionGeeper } from "@/components/configuracion-geeper";
import { ES_WEB } from "@/lib/web";

export default async function Pagina({ searchParams }: { searchParams: Promise<{ seccion?: string }> }) {
  // En la web el sitio es estático: abre en la primera sección.
  if (ES_WEB) return <ConfiguracionGeeper />;
  await connection();
  const { seccion } = await searchParams;
  return <ConfiguracionGeeper inicial={seccion} />;
}
