import { Diagnostico } from "@/components/diagnostico";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("diagnostico");

export default function PaginaDiagnostico() {
  return <Diagnostico />;
}
