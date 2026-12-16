import { tituloDe } from "@/i18n/metadatos";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DesdeFormulario } from "@/components/invitacion-desde-formulario";
import { FormInvitacion } from "@/components/form-invitacion";
import { NuevaInvitacionWeb } from "@/components/pagina-web";
import { ES_WEB } from "@/lib/web";

export const generateMetadata = tituloDe("invitaciones");

export default async function NuevaInvitacion({ searchParams }: { searchParams: Promise<{ formulario?: string }> }) {
  const t = await getTranslations("invitaciones.nueva");
  const desdeCero = (
    <>
      <p className="text-sm text-tenue">
        {t("intro")}
      </p>
      <FormInvitacion />
    </>
  );
  // En la web los parámetros se leen en el navegador (el sitio es estático).
  const formulario = ES_WEB ? null : (await searchParams).formulario;
  return (
    <div className="space-y-5">
      <Link href="/invitaciones" className="text-xs text-tenue hover:text-white">{t("volver")}</Link>
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      {ES_WEB ? <NuevaInvitacionWeb desdeCero={desdeCero} /> : formulario ? <DesdeFormulario id={formulario} /> : desdeCero}
    </div>
  );
}
