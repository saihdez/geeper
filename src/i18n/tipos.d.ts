import type es from "./mensajes-es";
import type { Idioma } from "./idiomas";

// Las claves en español son las válidas: t("clave-que-no-existe") no compila.
declare module "next-intl" {
  interface AppConfig {
    Locale: Idioma;
    Messages: typeof es;
  }
}
