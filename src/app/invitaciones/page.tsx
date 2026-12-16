import { PaginaInvitaciones } from "@/components/invitaciones";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("invitaciones");

export default function Invitaciones() {
  return <PaginaInvitaciones />;
}
