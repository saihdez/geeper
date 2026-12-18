/**
 * El núcleo del puente de OAuth vive en api/_lib/puente-servidor.ts: la función de Vercel (api/oauth.ts) lo
 * importa desde ahí, dentro del paquete ESM de api/ (api/package.json). Geeper lo usa por esta ruta.
 */
export * from "../../../api/_lib/puente-servidor";
