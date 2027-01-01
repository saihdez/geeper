import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { IdiomaFormato } from "@/i18n/formato-cliente";
import { AvisarAfuera } from "@/components/avisar-afuera";
import { AvisoVersion } from "@/components/aviso-version";
import { Barra } from "@/components/barra";
import { BarraMusica } from "@/components/barra-musica";
import { ChatAsistente } from "@/components/chat-asistente";
import { DialogoOpinion, FranjaLoPediste } from "@/components/dialogo-opinion";
import { MotorWeb } from "@/components/motor-web";
import { TrabajosFlotantes } from "@/components/trabajos-flotantes";
import { PestanasSeccion } from "@/components/pestanas-seccion";
import { SCRIPT_MOTOR, SCRIPT_PANEL } from "@/lib/panel";
import { SCRIPT_TEMA } from "@/lib/tema";
import { CabeceraGlobal } from "@/components/cabecera";
import { BASE_WEB, ES_WEB } from "@/lib/web";
import { dondeCorre, nombreDondeCorre } from "@/lib/donde-corre";
import "./globals.css";
import "./tema-claro.css";
import "./vidrio.css";
import "./musica.css";
import "./movimiento.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  // Con varios Geeper en la misma PC, el título (y la barra de tareas) dice cuál es: «Clips · Geeper · Windows».
  const donde = dondeCorre();
  const sufijo = donde ? ` · ${nombreDondeCorre(donde, t("ajustes.layout.enVivo"))}` : "";
  return {
    // Cada sección pone el suyo («Clips · Geeper»); así se distinguen las pestañas y el historial.
    title: { default: `${t("ajustes.layout.titulo")}${sufijo}`, template: `%s · Geeper${sufijo}` },
    description: t("ajustes.layout.descripcion"),
    // En la web se puede instalar como app (docs/WEB.md).
    ...(ES_WEB ? { manifest: `${BASE_WEB}/manifest.webmanifest` } : {}),
  };
}

// En el teléfono el teclado achica la página (así el chat y lo que va pegado abajo no quedan tapados). El color
// de la barra del navegador y de la ventana de la app lo pone SCRIPT_TEMA (lib/tema.ts).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  interactiveWidget: "resizes-content",
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const idioma = await getLocale();
  const donde = await etiquetaDonde();
  return (
    // data-panel y data-motor los ponen SCRIPT_PANEL y SCRIPT_MOTOR antes de pintar (panel de la izquierda cerrado o abierto).
    <html lang={idioma} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_PANEL + SCRIPT_MOTOR + SCRIPT_TEMA }} />
        {/* Las letras instaladas desde Media → Fuentes (el navegador baja sólo las que se usan). */}
        {/* eslint-disable-next-line @next/next/no-css-tags -- es CSS dinámico de la API, no un archivo del proyecto */}
        {!ES_WEB && <link id="letras-instaladas" rel="stylesheet" href="/api/fuentes/css" />}
      </head>
      <body className="min-h-dvh">
        {/* En la web, la interfaz aparece cuando el Geeper de la PC responde (MotorWeb). */}
        {/* Pasa a los componentes de cliente el idioma y sus textos (src/i18n/request.ts). */}
        <NextIntlClientProvider>
          <IdiomaFormato />
          {ES_WEB ? <MotorWeb>{interfaz(children, donde)}</MotorWeb> : interfaz(children, donde)}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

/** «Windows», «Linux», «Mac» o «En vivo» junto al nombre; en la web, nada. */
async function etiquetaDonde(): Promise<string | null> {
  const donde = dondeCorre();
  return donde ? nombreDondeCorre(donde, (await getTranslations())("ajustes.layout.enVivo")) : null;
}

function interfaz(children: React.ReactNode, donde: string | null) {
  return (
    <>
      <Barra donde={donde} />
      <CabeceraGlobal />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[140rem] px-4 py-3 outline-none sm:px-6 md:py-6 2xl:px-10">
        <PestanasSeccion />
        {children}
      </main>
      <AvisoVersion />
      <TrabajosFlotantes />
      <BarraMusica />
      <AvisarAfuera />
      <ChatAsistente />
      <DialogoOpinion />
      <FranjaLoPediste />
    </>
  );
}
