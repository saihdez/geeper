import type es from "../../mensajes/es.json";
import type { Idioma } from "./idiomas";

// Las claves de es.json son las válidas: t("clave-que-no-existe") no compila.
declare module "next-intl" {
  interface AppConfig {
    Locale: Idioma;
    Messages: typeof es;
  }
}
