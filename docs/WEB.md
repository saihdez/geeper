# Geeper en la web

La interfaz de Geeper publicada en Vercel (`https://geeper.vercel.app/`), el mismo equipo de Vercel que Farol. Todo el trabajo
pesado lo hace el **motor**, que es el Geeper instalado en tu PC: tarjeta de video, modelos, Blender y tus
archivos. Nada de eso sale de la PC.

```
Web (Vercel, estática)                         Tu PC
┌──────────────────────────────┐  /api, /craft  ┌────────────────────┐    ┌──────────────────────────┐
│ La interfaz + service worker │ ─────────────► │ Puerta 127.0.0.1:  │ ─► │ Motor (servidor + worker)│
│ (sin internet tras la 1.ª    │  clave Bearer  │ 3301, sólo la web  │    │ 127.0.0.1:3300           │
│  vez; se instala como app)   │ ◄───────────── │ con su clave       │ ◄─ │                          │
└──────────────────────────────┘                └────────────────────┘    └──────────────────────────┘
```

## Usarla

1. Abre Geeper en tu PC (la app de escritorio o `pnpm run dev:up`).
2. Entra a la web y toca **Conectar con tu PC**. Se abre una página del motor, Sistema → Geeper en la web;
   toca **Conectar y volver a la web**. Esto se hace una sola vez.
3. Chrome y Edge preguntan si la página puede hablar con los dispositivos de tu red. Acepta.

Para desconectar, entra a Sistema → Geeper en la web → *Desconectar la web*. Volver a conectar crea una
clave nueva, y la anterior deja de valer.

## Sin internet

- **La web:** después de abrirla una vez, el service worker tiene toda la interfaz guardada (unos 6 MB)
  y carga sin conexión. El motor está en tu PC, así que sigue respondiendo.
- **El Geeper instalado:** siempre funciona sin conexión.
- **Lo que sí necesita internet:** publicar en redes, bajar modelos o herramientas, buscar actualizaciones
  y la IA en la nube que se haya configurado.
- **Versiones nuevas de la web:** se bajan en segundo plano y aparece «Hay una versión nueva de Geeper →
  Actualizar». Nunca cambia sola a mitad de un trabajo.

## Cómo está hecho

| Pieza | Dónde |
|---|---|
| Build de la web: `next build` con `output: "export"`, en la raíz del dominio, sólo los `.tsx` (sin API ni proxy) | `next.config.ts` (GEEPER_WEB=1), `pnpm web:armar` → `.next-web/` |
| Páginas con parte variable: se exportan con `_`, y el valor real se lee de la dirección | `src/lib/web.ts`, `src/components/pagina-web.tsx` |
| Navegaciones (descargas, iframes, enlaces sin `<Link>`) con prefijo | `ruta()`; para OAuth y emparejar, `enPc()` |
| Service worker: caché completa, página del marcador, `/api` y `/craft` al motor | `web/sw.js`, armado por `scripts/web/armar.ts` y `scripts/web/piezas.ts` |
| La web espera al motor (emparejar, permiso de red local, motor apagado) | `src/components/motor-web.tsx` |
| Puerta del motor | `src/lib/puerta-web.ts`, `scripts/puerta-web.ts`; la lanzan `dev:up` y la app de escritorio |
| Emparejar y desconectar (sólo desde la PC) | `/sistema/web`, `/api/web` |
| Puente de OAuth: conectar redes con las apps de Dimerso (`/api/oauth/*` → función de Vercel; el service worker no lo toca) | `api/oauth.ts`, `api/_lib/puente-servidor.ts` (ESM: `api/package.json` y imports con `.js`), rewrites en `vercel.json`; ver `PUBLICAR.md` §7b |
| Publicar | Vercel (proyecto `geeper`, `vercel.json`): arma y publica cada push a `main`; las demás ramas no |
| Instalador | La pantalla de inicio pone primero «Descargar e instalar Geeper», con el botón del sistema de la persona (Windows o Mac, `sistemaDelNavegador`) y el otro como enlace; también sale si la web no encuentra la PC. `INSTALADOR_WINDOWS` e `INSTALADOR_MAC` en `src/lib/web.ts` apuntan a copias con nombre fijo que sube cada build de integración a la release `integracion` |

## Seguridad

- **La puerta, aparte del proxy:** está separada del motor, y el proxy (`src/proxy.ts`) sigue rechazando
  todo pedido de otro sitio. La puerta exige tres cosas a la vez: un Host local, el Origin exacto de la
  web (`GEEPER_WEB_ORIGEN`) y la clave. Del motor sólo deja pasar `/api` y `/craft`, nunca `/api/web`, y
  rechaza las rutas con `..`, barras dobles o separadores codificados.
- **La clave:** se crea en la PC, viaja a la web en el fragmento (`#vincular=`, que el navegador no manda a
  ningún servidor) y el motor guarda sólo su SHA-256 (`<datos>/web-clave.json`, permisos 600).
- **`/abrir?ruta=`:** sólo redirige a una dirección del mismo motor. Así emparejar y conectar redes (OAuth,
  que tiene registrada la dirección local) pasan en el motor, igual que antes.
- **El navegador no guarda tus datos:** el service worker no guarda nada de `/api`.

## Límites

- **Navegador:** sólo Chrome y Edge de escritorio (Local Network Access). Safari bloquea que una página
  `https` hable con `127.0.0.1`.
- **Subidas:** el service worker lee el archivo antes de mandarlo (Chrome sólo manda cuerpos en streaming
  por HTTP/2). Un video de varios GB puede tardar en empezar a subir.
- **La primera vez hace falta internet** para cargar la web. Después, no.
- **Otro dominio o ruta:** `GEEPER_WEB_BASE` al armar, y `GEEPER_WEB_ORIGEN` y `GEEPER_WEB_URL` en el
  motor.

## Probarla en local, sin tocar los datos reales

```bash
pnpm web:armar
export GEEPER_DATA=/tmp/geeper-prueba GEEPER_DB=/tmp/geeper-prueba/geeper.db
pnpm exec next dev --port 3310 &
GEEPER_MOTOR_URL=http://127.0.0.1:3310 GEEPER_WEB_ORIGEN=http://localhost:3320 pnpm tsx scripts/puerta-web.ts &
# Servir .next-web en http://localhost:3320/ (con 404.html para lo que no exista) y abrirla en Chrome.
```
- **Mismo origen y mismo sitio:** la web vive sola en `geeper.vercel.app` (`vercel.app` es un sufijo
  público, así que tampoco comparte «sitio» con `*.dimerso.com`). No la muevas bajo `dimerso.com` ni
  publiques otras páginas en ese proyecto: podrían leer la clave o mandar pedidos a las otras apps.
