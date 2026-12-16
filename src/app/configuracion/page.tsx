import { ConfiguracionGeeper } from "@/components/configuracion-geeper";

export default async function Pagina({ searchParams }: { searchParams: Promise<{ seccion?: string }> }) {
  const { seccion } = await searchParams;
  return <ConfiguracionGeeper inicial={seccion} />;
}
