import { tituloDe } from "@/i18n/metadatos";
import { NuevaWeb } from "@/components/webs";

export const generateMetadata = tituloDe("webs");

export default function Nueva() {
  return <NuevaWeb />;
}
