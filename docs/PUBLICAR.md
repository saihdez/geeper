# Geeper — publicar en redes (cuentas conectadas, VPN y selector de cuenta)

<!-- borrador: 2026-11-18 · M5 propuesto -->

## 1. Qué se agrega

Hasta M4, Geeper entrega un MP4 aprobado por el QC y ahí termina. Con M5 lo **sube a la red y a la
cuenta que la persona elija**:

1. **Cuentas conectadas.** La persona crea sus cuentas a mano, en el navegador, como siempre. Después
   las **conecta** a Geeper con el inicio de sesión oficial de cada red (OAuth). Se pueden conectar
   varias cuentas por red.
2. **Salida por VPN.** Todo el tráfico de Geeper hacia las redes sale por un túnel WireGuard. El
   corte lo hace el propio WireGuard («Block untunneled traffic»): si el VPN se cae, no sale nada
   por la IP de la casa. Geeper vigila la salida y no encola llamadas mientras el VPN esté caído.
3. **Selector de cuenta al publicar.** En la página del proyecto, un panel «Publicar» lista las cuentas
   conectadas que admiten ese formato. La persona marca una o varias, ajusta título, descripción y
   privacidad, y aprieta Publicar. Cada cuenta se vuelve un trabajo de la cola.

**Fuera de alcance:** crear cuentas automáticamente, darle a cada cuenta su propia IP o su propia
huella de navegador, y cualquier automatización del sitio web de una red (sin API oficial). Las
cuentas las crea y las maneja una persona, y Geeper sólo usa las APIs oficiales.

## 2. Principios (los mismos de `PRODUCTO.md`, aplicados aquí)

- **La persona aprueba, la máquina publica.** Nada se sube sin un clic en «Publicar». La privacidad
  por defecto es **privado** (o borrador en TikTok) hasta que la persona elija otra cosa.
- **Sólo se publica un render aprobado** (`Render.estado = "aprobado"`, QC sin errores).
- **Reanudable.** La subida es por partes y guarda la URL de la sesión de subida en el payload. Si
  Windows se reinicia, el trabajo retoma desde el último fragmento confirmado y no vuelve a subir el
  video entero ni lo publica dos veces.
- **US$0 al mes.** YouTube, TikTok e Instagram/Facebook tienen APIs gratuitas. X queda fuera porque
  su API para publicar es de pago.
- **Los secretos nunca entran al repo ni a la base sin cifrar** (§6).

## 3. Redes y lo que pide cada una

| Red | API | Permiso (scope) | Varias cuentas | Límite principal | Trámite |
|---|---|---|---|---|---|
| YouTube | Data API v3, `videos.insert` (subida reanudable) | `youtube.upload` y `youtube.readonly` | Un login de Google puede tener varios **canales** (cuentas de marca). Se elige el canal en la pantalla de Google y cada canal es una `Cuenta` | Cuota diaria del proyecto de Google Cloud: alcanza para pocas subidas al día. Revisar el costo vigente de `videos.insert` en la consola | Sin auditoría de la API, los videos quedan **privados**. Si la app de OAuth está en modo *Testing*, el refresh token vence a los **7 días**: hay que pasarla a *Producción* (sin verificar, hasta 100 usuarios, con pantalla de aviso) |
| TikTok | Content Posting API, con Login Kit para **escritorio** (redirect a `localhost`, PKCE obligatorio) | `video.upload` (borrador) y `video.publish` (publicación directa) | Una cuenta por login. Para agregar otra hay que cerrar la sesión de TikTok en el navegador o usar una ventana privada | Límite de publicaciones por día y por cuenta | Sin auditoría, la publicación directa sólo admite `SELF_ONLY` (privado). Mientras tanto se usa el modo **borrador**: el video llega a la bandeja de la app y se publica desde el teléfono |
| Instagram | Instagram API con **login de Instagram**, Reels por subida reanudable (`upload_type=resumable`) | `instagram_business_basic` e `instagram_business_content_publish` | Cada cuenta **profesional** (Business o Creator) se conecta por separado. No hace falta una página de Facebook | 50 publicaciones cada 24 h por cuenta según la referencia de la API (la guía dice 100). Se usa lo que devuelva `content_publishing_limit` | Revisión de la app por Meta para el acceso avanzado. Mientras no esté aprobada, sólo funciona con las cuentas agregadas como probadoras de la app |
| Facebook (páginas) | Graph API con **login de Facebook**, Reels o videos de página | `pages_show_list` y `pages_manage_posts` | Un login trae todas las páginas que administra la persona y cada página es una `Cuenta` | — | La misma revisión de Meta |

Instagram y Facebook son **dos redes separadas** en Geeper, cada una con su propio flujo de OAuth y su
propio callback: el login de Instagram no trae páginas de Facebook y el de Facebook sólo trae las
cuentas de Instagram vinculadas a una página.

**Hay que verificar los números contra la documentación vigente al implementar.** Las cuotas y los
nombres de scope de estas APIs cambian seguido. El `doctor` muestra lo que reporte cada API (§10).

## 4. Flujo de la persona

**Conectar una cuenta:**
1. Crea la cuenta a mano en el navegador (con el VPN encendido, si quiere salir por el mismo país).
2. En Geeper, página **Cuentas** → «Conectar YouTube» (o la red que sea).
3. Se abre la pantalla oficial de la red. Elige la cuenta o el canal y acepta los permisos.
4. Vuelve a Geeper. La cuenta aparece con su foto, su @, la red y la fecha en que vence el permiso.
   Se le puede poner un **alias** («GTA VI Shorts», «Farol»).
5. Para agregar otra cuenta de la misma red, repite el proceso. Geeper siempre pide
   `prompt=select_account` (o el equivalente de cada red) para que no reuse la sesión anterior sin
   preguntar.

**Publicar:**
1. Proyecto → render aprobado → panel **Publicar**.
2. Ve sólo las cuentas compatibles con el formato del render: 9:16 → Shorts, TikTok, Reels de
   Instagram y Reels de página de Facebook; 16:9 → YouTube; 1:1 → YouTube e Instagram. (Los videos
   16:9 de página de Facebook quedan para después: la API de Reels sólo admite vertical.)
3. Marca las cuentas. Por cada una ajusta el título (precargado con el nombre del proyecto), la
   descripción y los hashtags (precargados desde la plantilla), y la privacidad. Debajo, cada cuenta muestra «✓ Título y descripción listos» o lo que la red
   recortaría o ignoraría (aviso) y lo que rechazaría (error: no deja publicar), con un botón para
   arreglarlo cuando Geeper puede (`src/servicios/redes/revision-texto.ts`). También avisa si el título ya
   se usó en esa cuenta, en cualquier proyecto. «Sugerir título, descripción y hashtags» los escribe
   con el modelo local de MPT a partir de lo que dice el video (`src/servicios/texto-publicacion.ts`: largo según
   la duración, sin hashtags de relleno, con el crédito del creador si es un clip); reemplaza lo escrito
   y la persona lo revisa antes de publicar. Usa la GPU un momento: si está ocupada, lo dice.
4. Elige **¿Cuándo sale?**: «Ahora», «A buena hora» (Geeper propone la hora de cada cuenta) o «Yo elijo» (§16).
5. Aprieta «Publicar» o «Programar». Se encola un trabajo `publicar.subir` por cuenta.
6. En **Trabajos** se ve el progreso de la subida. Al terminar, el proyecto muestra el enlace al
   video en cada red.

**Si un permiso vence o se revoca:** la cuenta queda en estado `reconectar`, el trabajo falla con ese
mensaje y el panel ofrece «Reconectar», que repite el flujo de conexión sobre la misma `Cuenta`.

## 5. Modelo de datos (Prisma)

```prisma
/// Una cuenta o un canal conectado por OAuth. Los tokens se guardan cifrados (§6).
model Cuenta {
  id            String        @id @default(cuid())
  /// youtube | tiktok | instagram | facebook
  red           String
  /// id de la cuenta en la red (channelId, open_id, ig user id, page id)
  externoId     String
  usuario       String        // @handle o nombre del canal
  alias         String?       // nombre interno: «GTA VI Shorts»
  avatarUrl     String?
  /// conectada | reconectar | desconectada
  estado        String        @default("conectada")
  scopes        String        // separados por espacio, como los devuelve la red
  accesoCifrado String?       // access token o token de página, AES-256-GCM (null al desconectar)
  refrescoCifrado String?     // refresh token
  expira        DateTime?
  error         String?       // último motivo de «reconectar», sin tokens
  /// Plantilla de Geeper que se sugiere publicar aquí (opcional).
  plantilla     String?
  creado        DateTime      @default(now())
  actualizado   DateTime      @updatedAt
  publicaciones Publicacion[]

  @@unique([red, externoId])
}

// Cambios a modelos existentes (M5.0):
// Render  suma  hash      String?   // sha256 del MP4, se calcula al aprobar
// Trabajo suma  noAntesDe DateTime? // reclamar() no lo toma antes de esta hora (esperas por VPN o cuota)

/// Un render subido (o por subir) a una cuenta.
model Publicacion {
  id          String    @id @default(cuid())
  proyectoId  String
  renderId    String
  cuentaId    String
  /// pendiente | subiendo | procesando | publicada | borrador | fallida | cancelada
  estado      String    @default("pendiente")
  titulo      String
  descripcion String
  /// publico | no_listado | privado | borrador
  privacidad  String    @default("privado")
  programada  DateTime?
  idExterno   String?   // videoId, publish_id, media id
  urlExterna  String?
  error       String?
  trabajoId   String?
  creado      DateTime  @default(now())
  actualizado DateTime  @updatedAt
  cuenta      Cuenta    @relation(fields: [cuentaId], references: [id])
  proyecto    Proyecto  @relation(fields: [proyectoId], references: [id], onDelete: Cascade)

  /// Evita subir el mismo render dos veces a la misma cuenta por un doble clic.
  @@unique([renderId, cuentaId])
}
```

`Proyecto` suma `publicaciones Publicacion[]`. Si se quiere volver a subir el mismo render a la misma
cuenta, la persona tiene que borrar o marcar `cancelada` la publicación anterior. Es intencional.

## 6. Secretos y tokens

- **Credenciales de cada app de OAuth**: por defecto, las apps son las de Dimerso y sus secretos viven
  sólo en Vercel, en el puente (§7b); la PC no los tiene. Quien quiera su propia app la carga en
  `~/.config/geeper/redes.json` (fuera del repo, permisos `600`, `src/servicios/redes/config.ts`), y esa manda.
  `doctor` dice con cuál se conecta cada red, sin mostrar nada secreto.
- **Clave de cifrado de tokens**: está en `~/.config/geeper/clave` (32 bytes aleatorios, se crea en el
  primer `pnpm run setup`; ojo: `pnpm setup` a secas corre el comando propio de pnpm, no el script). Los tokens se cifran con AES-256-GCM y un nonce por campo. Sin la clave, la
  base no sirve para tomar las cuentas.
- **El estado de OAuth** (`state` y el `code_verifier` de PKCE) se guarda en una cookie firmada y
  `httpOnly` que dura 10 minutos, y se valida al volver.
- **Ningún token sale por la API de Geeper ni aparece en los logs.** Se agrega en M5.0 (hoy no existe)
  un filtro (`src/servicios/redes/secretos.ts`) por el que pasan el log de cada trabajo, los errores que se
  guardan en la base y los mensajes de la API, y que tapa `access_token`,
  `refresh_token`, `code`, `Authorization` y las URLs de sesión de subida.
- **Desconectar** revoca el token en la red (cuando la red ofrece ese endpoint), borra los tokens
  cifrados y deja la `Cuenta` en `desconectada` para no perder el historial de publicaciones.

## 7. Redirect URIs y dominio

| Red | Redirect | Nota |
|---|---|---|
| Google | `http://localhost:3300/api/cuentas/callback/youtube` | Google acepta `localhost` en clientes de tipo web |
| TikTok | `http://localhost:3300/api/cuentas/callback/tiktok` | Login Kit para escritorio: sólo `localhost` o `127.0.0.1`, con puerto, sin parámetros en la URI y con PKCE |
| Instagram | `http://localhost:3300/api/cuentas/callback/instagram` en modo desarrollo | Para la revisión de Meta puede pedir HTTPS (verificar al iniciarla) |
| Facebook | `http://localhost:3300/api/cuentas/callback/facebook` en modo desarrollo | Ídem |

Estos redirects son los de una **app propia**. Con las apps de Dimerso, el redirect es el del puente (§7b).

### 7b. Puente de OAuth: conectar con un clic, sin apps propias (2026-12-16)

Para que la persona sólo pulse «Conectar» y entre con el login oficial de cada red, sin registrar apps
de desarrollador, Geeper usa las apps de Dimerso a través de un puente sin estado en geeper.vercel.app
(`api/oauth.ts` → `api/_lib/puente-servidor.ts`, ESM por `api/package.json`; lado de la PC en `src/servicios/redes/puente.ts`).

1. `conectar/<red>` crea una `llave` aleatoria (queda en la cookie firmada) y manda a la red con el
   redirect `https://geeper.vercel.app/api/oauth/vuelta/<red>` y un `state` con el puerto de la PC y
   `sha256(llave)`.
2. `vuelta/<red>` sella el `code` en un sobre cifrado (AES-256-GCM, 10 min, atado a ese `sha256(llave)`)
   y rebota **sólo** a `http://127.0.0.1|localhost:<puerto>/api/cuentas/callback/<red>`. El code no
   viaja a la vista.
3. La PC manda a `canje/<red>` el sobre y la llave; el puente comprueba la llave, canjea con el secreto
   y devuelve la respuesta de la red tal cual. Un sobre robado no sirve sin la llave de esa PC.
4. Refrescar (YouTube, TikTok) y revocar (TikTok) también pasan por el puente; Meta da tokens largos
   que se renuevan solos.

El puente no guarda ni registra nada. Que una cuenta se conectó por el puente se anota dentro del
refresh token cifrado (prefijo `geeper-puente:`), sin cambiar la base. La PC baja la lista de apps
(`GET /api/oauth/apps`, sólo los id públicos) cada 10 min. `GEEPER_PUENTE=0` lo apaga;
`GEEPER_PUENTE_URL` apunta a otro puente (sólo https o localhost). TikTok va como app **web** de Login
Kit (sin el PKCE de escritorio): lo protegen el secreto y la llave.

**Variables en el proyecto `geeper` de Vercel** (el dueño; nunca en git): `PUENTE_SECRETO` (≥ 32
caracteres aleatorios), `PUENTE_URL=https://geeper.vercel.app` y `GEEPER_<RED>_ID` /
`GEEPER_<RED>_SECRETO` para `YOUTUBE`, `TIKTOK`, `INSTAGRAM` y `FACEBOOK`. Una red sin sus dos
variables queda sin puente. Los redirects que se registran en cada consola están en `TRAMITES.md` §0b.

Las páginas de privacidad, términos y borrar datos que piden las tres consolas se publican en el mismo
dominio (`/privacidad`, `/terminos`, `/borrar-datos`, copiadas de `sitio/` al armar la web). Para dar de
alta las apps: `bash scripts/redes/preparar-apps-dimerso.sh` (TRAMITES.md §0b). Cuando TikTok apruebe la
auditoría de Content Posting, `GEEPER_TIKTOK_DIRECTA=1` en Vercel hace que todas las PCs pidan publicar en
público sin tocar nada en ellas.

**Meta: inicio de sesión unificado.** Desde fines de 2026 las apps nuevas de Meta ya no tienen «Instagram API with
Instagram Login»: sólo el inicio de sesión con Facebook para empresas con una **configuración** (`config_id`). Con
`GEEPER_META_CONFIG` en Vercel (el «Identificador de configuración», token de usuario, activos Páginas y Cuentas de
Instagram), el puente pide Facebook con `config_id` en vez de `scope` y, si no hay `GEEPER_INSTAGRAM_ID`, Instagram
entra con la app de Facebook por esa misma pantalla: la cuenta de Instagram tiene que estar unida a una página, se
guarda con el token de esa página (no vence) y todo va por graph.facebook.com. Una app propia con Instagram Login
(«Apps de las redes») sigue igual que antes.

**Cualquier cuenta.** Hasta que cada red aprueba la app, sólo entran las cuentas de prueba (Google: «Test users»;
TikTok: «Target users» del Sandbox; Meta: Roles de la app) y Cuentas lo avisa. Al aprobarse una, se suma a
`GEEPER_REDES_APROBADAS` en Vercel (`youtube,tiktok,instagram,facebook`), se vuelve a desplegar y el aviso se quita.

### 7c. Cuentas por negocio

Cada perfil («Mis perfiles») tiene sus cuentas: en **Cuentas** se elige el negocio arriba, se ven sólo las
suyas y lo que se conecte queda en él (`?negocio=` viaja en la cookie de OAuth y el callback lo suma a
`<datos>/marketing/<negocio>.json`). Cada tarjeta dice de qué negocio es y se puede cambiar. Al publicar,
salen primero las cuentas del negocio del video (el de su campaña o el activo) y las de otros negocios
quedan plegadas aparte. Varias cuentas de una misma red: Google deja elegir el canal; Instagram vuelve a
pedir el inicio de sesión; Facebook deja elegir varias páginas; TikTok entra con la sesión abierta del
navegador (`disable_auto_auth=1` muestra siempre el permiso, pero para otra cuenta hay que cerrar sesión).

## 8. VPN integrado

### Cómo funciona

- **WireGuard en Windows** con el cliente oficial y un único túnel (`geeper.conf`), de cualquier
  proveedor que entregue configuraciones WireGuard o de un VPS propio. Como WSL sale a internet por
  Windows, Geeper, el worker y el navegador quedan todos detrás del mismo túnel. Así, crear cuentas a
  mano y publicar salen por la misma IP.
- **Una IP fija y un mismo país.** Se elige un servidor fijo y no se rota. Si las redes ven logins y
  subidas desde IPs que cambian a cada rato, piden verificaciones extra y aumentan las suspensiones.
- **Geeper no levanta el túnel; lo vigila.** Levantar WireGuard requiere permisos de administrador en
  Windows y no corresponde al worker.
- **El corte real es de WireGuard.** El túnel lleva `AllowedIPs = 0.0.0.0/0, ::/0` y la casilla «Block
  untunneled traffic (kill-switch)» marcada. Si el túnel cae a mitad de una subida, la conexión se corta
  en vez de seguir por la IP de la casa. Un chequeo desde la app no alcanza: la IP puede cambiar entre
  el chequeo y la llamada.

### Lo que Geeper agrega

1. **Ajuste `red.vpn`** en la barra de VPN de la página Cuentas: `apagado` | `requerido`, más el país
   o la IP esperada (se guardan en `Sistema`: `red.vpn`, `red.ipEsperada`, `red.paisEsperado`).
2. **Chequeo de salida** (`src/servicios/redes/salida.ts`): consulta la IP pública y el país, guarda el
   resultado en `Sistema` (clave `red.salida`) por **60 s** y lo muestra en la barra de Cuentas como «VPN:
   activo · AR · 203.0.113.7» o «VPN: caído». Si el servicio de IP no responde, el resultado es «sin
   dato», no «caído», y se prueba un segundo servicio antes de frenar nada.
3. **Espera por VPN.** Con `red.vpn = requerido`, el ejecutor de `publicar.subir` revisa la salida al
   empezar y antes de cada etapa (no antes de cada fragmento). Si no es la esperada, el trabajo **no
   falla: vuelve a `pendiente`** con la etapa «Esperando VPN» y `noAntesDe = ahora + 60 s`, sin gastar
   intentos (§9). El botón «Conectar cuenta» se deshabilita con el mismo motivo.
4. **Sin proxy.** Geeper no maneja proxies: todo sale por el túnel del sistema. Un proxy por app
   obligaría a que todas las llamadas usen el mismo agente HTTP (las librerías de Google no lo harían)
   y duplicaría lo que ya hace WireGuard.
5. **`doctor`** reporta el estado del VPN y la IP de salida.

## 9. Cola y ejecutor

Se agrega un motor `red` en `src/lib/cola.ts`, sin GPU, así no compite con el render:

```ts
"publicar.subir": { motor: "red", usaGpu: false, nombre: "Publicar en red" },
```

`MOTORES` suma `"red"` y `worker/ejecutores.ts` suma el ejecutor. Pasos del trabajo, cada uno
idempotente:

| Etapa | Qué hace | Lo que guarda en el payload |
|---|---|---|
| Verificar | Render aprobado, archivo con `Render.hash` esperado, cuenta `conectada`, VPN ok | — |
| Token | Refresca el access token si vence en menos de 5 min | (el token nuevo se guarda cifrado en `Cuenta`) |
| Iniciar subida | Abre la sesión reanudable en la red | `sesionSubida` (URL o `publish_id`), `bytesConfirmados: 0` |
| Subir | Envía fragmentos de 8 MB y actualiza `progreso`. Al reanudar, pregunta a la red cuántos bytes tiene y sigue desde ahí | `bytesConfirmados`, `tamFragmento` |
| Procesar | Consulta el estado del procesamiento hasta que la red lo da por listo (TikTok, Instagram) | `idExterno` |
| Publicar | Instagram: `media_publish` del contenedor. YouTube: ya queda publicado al terminar la subida. TikTok: borrador o publicación directa según la auditoría | `urlExterna` |

Detalles por red:
- **YouTube:** los fragmentos tienen que ser múltiplos de 256 KiB (8 MiB lo es). Para reanudar se manda
  un `PUT` vacío con `Content-Range: bytes */<total>`: devuelve `308` con los bytes recibidos, o `200/201`
  con el video si la subida ya había terminado.
- **TikTok:** `FILE_UPLOAD` fija `chunk_size` y `total_chunk_count` al iniciar (fragmentos de 5 a 64 MB,
  el último hasta 128 MB, enviados en orden), así que el tamaño de fragmento se guarda en el payload y no
  cambia al reanudar. La documentación no describe cómo reanudar; el estado del post informa
  `uploaded_bytes`. **Verificar en M5.2** si se puede seguir desde ahí. Si no se puede, reanudar = iniciar
  una sesión nueva, lo que es seguro porque la sesión anterior nunca llegó a publicarse.
- **Instagram:** el id del contenedor se guarda en el payload **apenas se crea**. Antes de `media_publish`
  se consulta el `status_code` del contenedor: si ya es `PUBLISHED`, se busca el media publicado y se
  cierra sin volver a publicar. Así un corte entre `media_publish` y el guardado no duplica el Reel.
| Cerrar | `Publicacion.estado` = `publicada` o `borrador` | — |

Reglas:
- Si el payload ya tiene `idExterno`, **nunca** se vuelve a iniciar una subida (evita duplicados tras
  un reinicio).
- Un 401 refresca el token una vez. Si falla de nuevo, la cuenta pasa a `reconectar`.
- Los 429 y la cuota agotada dejan el trabajo `pendiente` con `noAntesDe` en la hora de reinicio de la
  cuota, sin gastar intentos.

**Cambios a la cola (M5.0).** Hoy `reclamar()` toma cualquier trabajo `pendiente` del motor y suma
`intentos` en cada reclamo, y `encolar()` fija `maxIntentos: 1`. Para que las esperas funcionen:
- `reclamar()` sólo toma trabajos con `noAntesDe` nulo o ya pasado.
- Una función `esperar(id, hasta, etapa)` devuelve el trabajo a `pendiente`, fija `noAntesDe` y **resta**
  el intento que sumó el reclamo, en la misma actualización. Los ejecutores existentes no cambian.
- El resto de los errores de la red se guardan tal cual en `Publicacion.error`, sin tokens.

### Adaptadores

```
src/servicios/redes/
  config.ts       credenciales de las apps (desde ~/.config/geeper/redes.json)
  cifrado.ts      AES-256-GCM de tokens
  salida.ts       chequeo de IP y VPN
  secretos.ts     filtro que tapa tokens en logs y errores
  oauth.ts        PKCE, state y canje de código (común)
  tipos.ts        interfaz Red
  youtube.ts
  tiktok.ts
  instagram.ts    login de Instagram, Reels
  facebook.ts     login de Facebook, páginas
  cuentas.ts      guardar, descifrar, refrescar y desconectar cuentas
  publicar.ts     ejecutor de publicar.subir (independiente de la red)
  http.ts         errores clasificados (auth | cuota | red) y lectura del archivo por tramos
src/app/api/cuentas/route.ts                      GET lista, sin tokens, con el estado del VPN
src/app/api/cuentas/conectar/[red]/route.ts       arma la URL de OAuth y redirige (?cuenta= para reconectar)
src/app/api/cuentas/callback/[red]/route.ts       canjea el código y crea o actualiza las Cuentas
src/app/api/cuentas/[id]/route.ts                 PATCH alias o plantilla, DELETE desconectar
src/app/api/red/route.ts                          GET mide la salida ahora, PATCH ajustes del VPN
src/app/api/proyectos/[id]/publicar/route.ts      POST { renderId, destinos: [{ cuentaId, titulo, ... }] }
src/app/api/publicaciones/[id]/route.ts           POST { accion: reintentar | cancelar }
src/app/cuentas/page.tsx
src/components/cuentas.tsx
src/components/panel-publicar.tsx
```

```ts
// src/servicios/redes/tipos.ts
export interface Red {
  id: "youtube" | "tiktok" | "instagram" | "facebook";
  formatos: Array<"shorts-9x16" | "youtube-16x9" | "cuadrado-1x1">;
  urlConexion(state: string, codeChallenge: string): string;
  canjear(code: string, codeVerifier: string): Promise<CuentaNueva[]>; // un login puede traer varias
  refrescar(cuenta: CuentaDescifrada): Promise<Tokens>;
  iniciarSubida(c: CuentaDescifrada, archivo: ArchivoVideo, meta: MetaPublicacion): Promise<Sesion>;
  subirFragmento(s: Sesion, desde: number, datos: Buffer): Promise<number>; // bytes confirmados
  consultar(s: Sesion): Promise<{ listo: boolean; idExterno?: string; url?: string; error?: string }>;
  publicar?(c: CuentaDescifrada, s: Sesion): Promise<{ idExterno: string; url: string }>;
  revocar?(c: CuentaDescifrada): Promise<void>;
}
```

`canjear` devuelve una lista porque un login de Facebook trae todas las páginas que administra la
persona, y uno de Google puede traer varios canales. Se elige en la pantalla oficial de cada red
(Facebook deja marcar las páginas; Google, el canal), y Geeper agrega todo lo que la red devuelve; lo
que sobre se desconecta en Cuentas. Instagram y TikTok devuelven siempre una sola cuenta.

## 10. Pantallas

- **Cuentas** (nueva, en el menú junto a Plantillas): tarjetas agrupadas por red con avatar, @, alias,
  estado, vencimiento y las últimas 3 publicaciones. Botones «Conectar», «Reconectar», «Renombrar» y
  «Desconectar». Arriba, la barra de VPN con la IP y el país de salida.
- **Panel Publicar** (en la página del proyecto, debajo del render aprobado): casillas con las cuentas
  compatibles, campos por cuenta, «Publicar en N cuentas» y la lista de publicaciones del proyecto con
  su estado y enlace.
- **Sistema** (`doctor`): credenciales presentes por red, permisos del `redes.json`, clave de cifrado,
  estado del VPN y cuentas por reconectar. Además, las credenciales
  presentes por red y la cuota usada hoy en YouTube.

## 11. Pruebas

- **Unitarias (vitest):** cifrado ida y vuelta y que falle con otra clave; PKCE y state, que rechace un
  state ajeno o vencido; filtro de secretos en logs; reanudación del ejecutor con un adaptador falso
  (corte a mitad de la subida → retoma desde `bytesConfirmados` y no duplica); corte por VPN (IP
  distinta → «Esperando VPN» sin gastar intentos); `reclamar()` no toma trabajos con `noAntesDe`
  futuro; Instagram con el contenedor ya `PUBLISHED` cierra sin volver a publicar; compatibilidad de
  formatos por red.
- **Manual por red:** conectar dos cuentas de la misma red; subir un render en **privado** a cada una;
  revocar el permiso desde la red y comprobar que la cuenta pasa a `reconectar`; reiniciar el worker a
  mitad de una subida.
- **Nunca se prueba contra cuentas reales en público.** Todas las pruebas son en privado o borrador.

## 12. Fases

| Fase | Contenido | Esfuerzo | Calendario |
|---|---|---|---|
| M5.0 | Esquema (`Cuenta`, `Publicacion`, `Render.hash`, `Trabajo.noAntesDe`), `reclamar()` con `noAntesDe` y `esperar()`, cifrado, filtro de secretos, chequeo de VPN, motor `red`, página Cuentas vacía | 3–4 días | — |
| M5.1 | YouTube de punta a punta (conexión, varios canales, subida reanudable, panel Publicar) | 3–4 días | Pasar la app de OAuth a Producción ya. Pedir la auditoría de la API para poder publicar en público (semanas) |
| M5.2 | TikTok en modo borrador (Login Kit para escritorio, redirect a `localhost`) | 3 días | Pedir la auditoría de Content Posting ya (semanas) |
| M5.3 | Instagram (Reels, login de Instagram) y páginas de Facebook (login de Facebook) | 4–5 días | Revisión de la app por Meta (semanas): pide política de privacidad, video del flujo y dominio |
| Después | Miniaturas personalizadas en YouTube, métricas | — | — |

Los trámites con Google, TikTok y Meta son lo que más tarda en calendario y no dependen del código.
Conviene iniciarlos en paralelo con M5.0.

## 13. Riesgos

| Riesgo | Mitigación |
|---|---|
| La auditoría tarda o la rechazan | Mientras tanto se publica en privado o borrador y se hace público a mano desde la app. El producto sigue siendo útil |
| Suspensión de cuentas por actividad inusual | IP fija (§8), volumen moderado, nada de automatizar fuera de la API oficial y contenido que cumple las normas de cada red |
| Música con licencia desconocida (DECISIONES §2) dispara Content ID o silenciamientos | El panel Publicar muestra el aviso de licencia del QC antes de publicar en público |
| Cuota de YouTube agotada | El trabajo espera al reinicio de la cuota (§9) y `doctor` muestra lo usado hoy |
| Instagram no acepta la subida reanudable con el login de Instagram (la guía la menciona sólo con el login de Facebook) | Es lo primero que se prueba en M5.3 con una cuenta de prueba. Si falla, se cambia Instagram al login de Facebook (cuenta de Instagram vinculada a una página), que sí la documenta |
| Robo de la base | Los tokens están cifrados con una clave que vive fuera de la base y del repo |

## 14. Cómo les fue: cifras de cada video publicado (2026-12-03)

Pedido del dueño: ver por red qué videos sirven más para hacer más de eso. Geeper lee las cifras solas
con las cuentas ya conectadas (US$0); donde la red no deja, la persona las anota a mano.

| Red | Qué da | Llamada | Permiso | Doc oficial |
|---|---|---|---|---|
| YouTube | vistas, me gusta, comentarios (compartidos: no existe en la Data API) | `GET /youtube/v3/videos?part=statistics&id=…`, hasta 50 ids, 1 unidad de cuota | `youtube.readonly` (ya se pedía) | [videos.list](https://developers.google.com/youtube/v3/docs/videos/list), [statistics](https://developers.google.com/youtube/v3/docs/videos#statistics) |
| TikTok | vistas, me gusta, comentarios, compartidos | `POST /v2/video/query/?fields=id,view_count,like_count,comment_count,share_count`, hasta 20 ids | `video.list` (**nuevo**) | [Query Videos](https://developers.tiktok.com/doc/tiktok-api-v2-video-query), [scopes](https://developers.tiktok.com/doc/tiktok-api-scopes) |
| Instagram | vistas, me gusta, comentarios, compartidos | `GET /{media}/insights?metric=views,likes,comments,shares` (uno por Reel) | `instagram_business_manage_insights` (**nuevo**) | [Media Insights](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights) |
| Instagram sin ese permiso | me gusta, comentarios | `GET /{media}?fields=like_count,comments_count` | `instagram_business_basic` | [IG Media](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media) |
| Facebook (Reels de página) | me gusta, comentarios; vistas con insights (compartidos: Facebook los junta con los comentarios en `post_video_social_actions`, así que van vacíos) | `GET /{video}?fields=likes.limit(0).summary(true),comments.limit(0).summary(true)` y `GET /{video}/video_insights?metric=blue_reels_play_count&period=lifetime` | `pages_read_engagement` + `read_insights` (**nuevo**) | [Video](https://developers.facebook.com/docs/graph-api/reference/video), [Video Insights](https://developers.facebook.com/docs/graph-api/reference/video/video_insights) |

- **Cuentas conectadas antes:** les falta el permiso nuevo (TikTok, Instagram, Facebook). Siguen
  publicando igual; esas cifras quedan vacías y «Cómo les fue» dice, en palabras simples, que hay que
  reconectar la cuenta. YouTube no necesita reconectar.
- **TikTok:** si al terminar el post no era público, Geeper guardó el `publish_id`; en cada lectura vuelve a
  mirar el estado y, si ya tiene `publicaly_available_post_id`, guarda ése como id del video. En sandbox o
  con la app sin auditar los posts quedan privados o en borrador: no hay cifras, se anotan a mano.
- **Cuándo:** el worker revisa cada 15 min y lee si pasaron 6 h desde la última vez (30 min si la anterior
  no salió por el VPN), sólo publicaciones `publicada` de los últimos 90 días. Va **por fuera de la cola y
  del candado de la tarjeta**: es sólo red. «Actualizar números» lee al momento (no más de una vez cada
  5 min). Con el VPN requerido y caído no sale nada.
- **Errores:** cada cuenta por separado; auth = refresca una vez y si sigue, la cuenta pasa a «reconectar»;
  cuota = se espera a la próxima vuelta. Nada de tokens en logs ni en lo guardado (`tapar`). La última
  lectura queda en `Sistema` (`estadisticas.ultima`).
- **A mano:** «Anotar números» en la lista de publicaciones del proyecto y en «Cómo les fue». Lo anotado
  queda con fuente `manual`; si después la red da una cifra, la de la red gana para ese campo (fuente
  `red`) y los que la red no da conservan lo anotado.
- **Base:** `Publicacion.vistas`, `meGusta`, `comentarios`, `compartidos` (Int?), `estadisticasFuente`,
  `estadisticasMedidas` y `publicadaEn` (la hora en que el worker la cerró; antes se usaba `actualizado`,
  que ahora cambia con cada lectura). Columnas opcionales: `db.ts` las agrega solas a una base vieja.
- **Cómo se ordena:** `rendimiento()` del contrato de la consola (vistas por día, interacción, «pocos
  datos» con menos de 100 vistas), la misma cuenta en Geeper y en la consola. DECISIONES §33.

## 15. Cómo publica cada cuenta (2026-12-22)

En **Cuentas**, al tocar una cuenta se elige su privacidad y lo que su red deja configurar; se guarda solo. En
«Publicar en redes», esos valores son el punto de partida y se pueden cambiar para un video.

| Red | Privacidad | Opciones |
|---|---|---|
| YouTube | privado, con enlace, público (sin la auditoría de Google, YouTube deja todo en privado) | contenido con IA, para niños, avisar a suscriptores, incrustar, estadísticas, Creative Commons, categoría, etiquetas |
| TikTok | borrador; con la app aprobada, privado o público | con publicación directa: comentarios, duetos, «Pegar», IA, negocio propio, colaboración pagada (no admite privado) |
| Instagram | borrador (guardado en Geeper), público | mostrar en el feed, hasta 3 colaboradores, segundo de la portada |
| Facebook | borrador, público | — |

Todas tienen un texto fijo que se suma al final de la descripción.

- Definición y valores de siempre: `src/servicios/redes/opciones.ts` (sirve en el navegador). Lo guardado: `opciones-cuenta.ts`,
  una fila de `Sistema` por cuenta (`cuenta.publicar.<id>`), sin cambio de esquema.
- Al encolar, las opciones quedan **congeladas en el trabajo**: un reintento publica igual aunque la cuenta cambie.
- Una privacidad guardada que la red no admite hoy no falla: se usa la primera admitida.
- El asistente y el piloto de Marketing usan la privacidad de la cuenta; si no se eligió, la primera
  de la red: privado o borrador. Nada sale público sin que la persona lo elija.
- Instagram no tiene borradores por API: `borradorEnGeeper` crea la `Publicacion` en «borrador» **sin trabajo**, con sus
  opciones en `Sistema` (`publicacion.opciones.<id>`). «Publicar» (`publicarBorrador`) la pasa a pública y recién ahí la encola.

## 16. Programar en las cuatro redes y elegir buena hora (2026-12-28)

- **YouTube** guarda la hora: el video se sube enseguida como privado y YouTube lo hace público solo, aunque la PC esté apagada.
- **TikTok, Instagram y Facebook:** Geeper espera. El trabajo queda `pendiente` con `noAntesDe` en esa hora y la etapa «Programado: …», y sube
  el video cuando llega. La PC y Geeper tienen que estar encendidos; el panel lo dice.
- **Si se pasó la hora** más de 6 h (PC apagada, VPN caído, cuota agotada), en cualquiera de las cuatro redes, no sale tarde por sorpresa: queda «fallida» con el motivo y «Volver a intentar» la publica al momento.
- **Dentro de esas 6 h** sale igual; en YouTube, directo como público (nunca queda escondido en privado).
- **Si se edita el video** después de programarlo, sale la versión que la persona confirmó. Para mandar la nueva, se cancela y se programa otra vez.
- **Cancelar** desde Trabajos o desde el video es lo mismo: la publicación queda cancelada.
- **Un borrador de Instagram** no tiene hora: espera a que la persona lo publique.
- Lo programado no cuenta como trabajo en curso (`/api/trabajos/activos`): no frena las actualizaciones ni llena el recuadro de tareas.
- **«A buena hora»** (`src/lib/mejor-hora.ts`, `/api/cuentas/horas`): parte de cuándo rinde más cada red en general y, con 8 videos medidos o más en
  esa cuenta, pesa también cómo le fue a cada hora. Reparte: evita el día en que la cuenta ya tiene algo. El plan del mes de cada negocio usa lo mismo si
  no se le fijó una hora.
- **Resultados → comparación** (`src/lib/estadisticas/referencia.ts`): con 3 videos medidos o más dice si la cuenta va por encima, como la mayoría o por debajo de lo
  normal en su red, y cuántos publica por semana.
- **Instagram, error 2207051:** a veces responde error después de haber publicado. Antes de darlo por fallido se mira el contenedor; si dice
  `PUBLISHED`, se cierra como publicado y no se sube dos veces.
- Los datos generales son de [The Zernio Social Report](https://zernio.com/social-report) (CC BY 4.0) y se citan donde se muestran.
