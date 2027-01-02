import { connection } from "next/server";
import { Cuentas } from "@/components/cuentas";
import { CuentasWeb } from "@/components/pagina-web";
import { ES_WEB } from "@/lib/web";

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // En la web los parámetros se leen en el navegador (el sitio es estático).
  if (ES_WEB) return <CuentasWeb />;
  await connection();
  const q = await searchParams;
  return <Cuentas ok={uno(q.ok)} error={uno(q.error)} aviso={uno(q.aviso)} para={uno(q.para)} />;
}
