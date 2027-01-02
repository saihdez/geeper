import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Idiomas de la interfaz (docs/PLAN-INGLES.md).
const conIdiomas = createNextIntlPlugin("./src/i18n/request.ts");

const config: NextConfig = {
  // Geeper corre sólo en esta PC; los módulos nativos se cargan en el servidor.
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
  devIndicators: false,
  // Raíz fija: sin esto Turbopack vigila ~/dev/dimerso/products y cualquier cambio en Farol u otro
  // producto hermano lo hace recompilar y recargar la página en bucle.
  turbopack: { root: path.resolve(__dirname) },
  // En vivo, reutilizar una compilación vieja al reiniciar puede dejar al navegador y al
  // servidor con versiones HMR distintas. Conserva la caché en memoria durante la sesión.
  experimental: { turbopackFileSystemCacheForDev: false },
  agentRules: false,
  // App de escritorio (scripts/escritorio/empaquetar.ts): servidor autocontenido para que lo arranque Electron.
  // Carpeta propia para no pisar el .next del servidor que esté corriendo.
  // Sin caché de páginas en disco: iría dentro de la carpeta instalada, con rutas de más de 260
  // caracteres que el desinstalador de Windows no puede borrar (escritorio/recursos-build/installer.nsh).
  ...(process.env.GEEPER_STANDALONE === "1"
    ? { output: "standalone" as const, distDir: ".next-escritorio", experimental: { isrFlushToDisk: false } }
    : {}),
  // Geeper en la web (docs/WEB.md): sólo la interfaz, como sitio estático para Vercel (geeper.vercel.app). Sin las rutas de
  // la API ni el proxy (son .ts; aquí sólo cuentan los .tsx): esos los atiende el motor de la PC.
  ...(process.env.GEEPER_WEB === "1"
    ? {
        output: "export" as const,
        distDir: ".next-web",
        basePath: process.env.GEEPER_WEB_BASE ?? "",
        trailingSlash: true,
        pageExtensions: ["tsx"],
        images: { unoptimized: true },
        env: { NEXT_PUBLIC_GEEPER_WEB: "1", NEXT_PUBLIC_GEEPER_WEB_BASE: process.env.GEEPER_WEB_BASE ?? "" },
      }
    : {}),
};

export default conIdiomas(config);
