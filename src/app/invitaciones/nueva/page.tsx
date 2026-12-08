import Link from "next/link";
import { DesdeFormulario } from "@/components/invitacion-desde-formulario";
import { FormInvitacion } from "@/components/form-invitacion";
import { NuevaInvitacionWeb } from "@/components/pagina-web";
import { ES_WEB } from "@/lib/web";

export default async function NuevaInvitacion({ searchParams }: { searchParams: Promise<{ formulario?: string }> }) {
  const desdeCero = (
    <>
      <p className="text-sm text-tenue">
        Llena estos 5 datos y toca «Crear invitación». Se abre como un sobre, suena tu canción, tiene calendario, cuenta atrás,
        cómo llegar y un botón para confirmar por WhatsApp.
      </p>
      <FormInvitacion />
    </>
  );
  // En la web los parámetros se leen en el navegador (el sitio es estático).
  const formulario = ES_WEB ? null : (await searchParams).formulario;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/invitaciones" className="text-xs text-tenue hover:text-white">← Invitaciones</Link>
      <h1 className="text-xl font-semibold">Nueva invitación interactiva</h1>
      {ES_WEB ? <NuevaInvitacionWeb desdeCero={desdeCero} /> : formulario ? <DesdeFormulario id={formulario} /> : desdeCero}
    </div>
  );
}
