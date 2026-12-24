/*
 * Service worker de Geeper en la web (docs/WEB.md). scripts/web/armar.ts rellena las constantes de arriba.
 *
 * - Guarda toda la interfaz al instalarse: después de abrir la web una vez, carga sin internet.
 * - Las páginas con una parte variable (/proyectos/<id>/) se exportaron una sola vez con «_»: se sirve esa.
 * - Lo que va a /api/… y /craft/… se lo pasa al motor de la PC por su puerta (127.0.0.1:3301) con la clave
 *   de emparejamiento. Nada de eso se guarda en la caché: tus proyectos no quedan en el navegador.
 * - Una versión nueva se instala en segundo plano y espera a que la persona toque «Actualizar».
 */
const BASE = "__BASE__";
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;
const DINAMICAS = __DINAMICAS__;
const CACHE = `geeper-web-${VERSION}`;
const AJUSTES = "geeper-ajustes";
const PUERTA = "http://127.0.0.1:3301";

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE);
      // De a poco: cientos de archivos en un solo addAll fallan enteros si uno se corta.
      for (let i = 0; i < ARCHIVOS.length; i += 40) await c.addAll(ARCHIVOS.slice(i, i + 40).map((a) => BASE + a));
      // La primera vez no hay nada que reemplazar: se activa ya. Después, espera a «Actualizar».
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("geeper-web-") && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  const m = e.data || {};
  if (m.tipo === "saltar") self.skipWaiting();
  if (m.tipo === "clave") e.waitUntil(guardarClave(m.clave));
  if (m.tipo === "olvidar") e.waitUntil(caches.delete(AJUSTES));
});

async function guardarClave(clave) {
  if (typeof clave !== "string" || !/^[A-Za-z0-9_-]{20,200}$/.test(clave)) return;
  const c = await caches.open(AJUSTES);
  await c.put("/clave", new Response(clave));
}

async function leerClave() {
  const r = await (await caches.open(AJUSTES)).match("/clave");
  return r ? r.text() : null;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  // El puente de OAuth (api/oauth.ts) vive en Vercel, no en el motor: la red vuelve ahí al conectar una cuenta.
  if (p.startsWith("/api/oauth/") || p.startsWith(BASE + "/api/oauth/")) return;
  for (const pre of ["/api/", "/craft/"]) {
    if (p.startsWith(pre)) return e.respondWith(alMotor(e.request, p + url.search));
    if (p.startsWith(BASE + pre)) return e.respondWith(alMotor(e.request, p.slice(BASE.length) + url.search));
  }
  if ((p === BASE || p.startsWith(BASE + "/")) && e.request.method === "GET") e.respondWith(estatico(e.request, p));
});

/** «/geeper/proyectos/abc/x.txt» → «/geeper/proyectos/_/x.txt» (la parte variable, por el marcador). */
function conMarcador(p) {
  const resto = p.slice(BASE.length);
  for (const pre of DINAMICAS) {
    if (!resto.startsWith(pre)) continue;
    const partes = resto.slice(pre.length).split("/");
    if (!partes[0] || partes[0] === "_") return null;
    partes[0] = "_";
    return BASE + pre + partes.join("/");
  }
  return null;
}

async function estatico(req, p) {
  const c = await caches.open(CACHE);
  const candidatos = [p, p.endsWith("/") ? p + "index.html" : null];
  const m = conMarcador(p);
  if (m) candidatos.push(m, m.endsWith("/") ? m + "index.html" : null);
  for (const k of candidatos) {
    if (!k) continue;
    const r = await c.match(k);
    if (r) return r;
  }
  // Una página que no existe: la de «no existe» de Geeper, sin ir a la red (404.html la mandaría de vuelta
  // aquí con «?ir=» y daría vueltas).
  if (req.mode === "navigate") return (await c.match(BASE + "/404/index.html")) || json(404, "No existe");
  try {
    return await fetch(req);
  } catch {
    return Response.error();
  }
}

function json(status, error) {
  return new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

async function alMotor(req, ruta) {
  const clave = await leerClave();
  if (!clave) return json(401, "Falta conectar Geeper en la web con tu PC.");
  const cabeceras = new Headers(req.headers);
  cabeceras.set("authorization", `Bearer ${clave}`);
  const conCuerpo = !["GET", "HEAD"].includes(req.method);
  try {
    return await fetch(PUERTA + ruta, {
      method: req.method,
      headers: cabeceras,
      // Un Blob, no un stream: Chrome sólo manda cuerpos en streaming por HTTP/2, y la puerta es HTTP/1.1.
      body: conCuerpo ? await req.blob() : undefined,
      mode: "cors",
      credentials: "omit",
      redirect: req.mode === "navigate" ? "manual" : "follow",
      signal: req.signal,
      targetAddressSpace: "loopback",
    });
  } catch {
    return json(503, "No encuentro Geeper en tu PC. Ábrelo y vuelve a intentarlo.");
  }
}
