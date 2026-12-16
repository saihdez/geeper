/**
 * Las pruebas pintan componentes sin el layout (y sin su NextIntlClientProvider): aquí los textos salen de
 * mensajes/es.json, como los ve quien usa Geeper en español. Se carga antes de cada archivo (vitest.config.ts).
 */
import { vi } from "vitest";
import es from "../../mensajes/es.json";

vi.mock("next-intl", async (original) => {
  const real = await original<typeof import("next-intl")>();
  return {
    ...real,
    useLocale: () => "es",
    useMessages: () => es,
    useTranslations: (namespace?: string) => real.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
  };
});
