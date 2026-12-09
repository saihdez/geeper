# Integraciones: Geeper y otros sistemas

Geeper corre en una PC (o como app de escritorio) y no se le puede llamar desde afuera. Por eso
siempre es Geeper quien llama: cuenta en qué está trabajando (§1) y pide el contenido real de lo que
promociona (§2). Las dos conexiones usan la misma firma, `console-sig-v1`, y la misma configuración.
§3 explica cómo Geeper evita inventar y §4 cómo conectar un sistema nuevo.

Código: `src/lib/consola-dimerso/` (`firma.ts`, `campanas.ts` y `contenido.ts` son copias verificadas
del contrato de la consola Dimerso; `enviar.ts` y `contenido-cliente.ts` son los clientes). Detalles de
las campañas en `docs/ANUNCIOS.md` §11.

## 1. Contar en qué está trabajando Geeper (campaigns/v1)

Cualquier sistema puede recibir el resumen de campañas de Geeper: sólo tiene que implementar una ruta
y verificar la firma. Hoy lo recibe la consola Dimerso.

### El pedido

`PUT {GEEPER_CONSOLA_URL}/api/campaigns/v1/snapshot` con `content-type: application/json`. El cuerpo es
el resumen completo (`resumenCampanas` en `campanas.ts`) y reemplaza al anterior: no hay altas ni bajas
sueltas.

```json
{
  "version": 1,
  "origen": "geeper",
  "generado": "2026-12-08T15:00:00.000Z",
  "campanas": [{ "id": "cm1", "nombre": "Cobros con QR", "estado": "activa", "producto": "farol", "...": "..." }],
  "publicaciones": [{ "id": "pb1", "titulo": "Cobra en 3 segundos", "red": "tiktok", "...": "..." }]
}
```

Sólo viajan nombres, conteos y resultados (estado, etapa, revisión, prueba A/B, gasto, calendario de
publicaciones con sus estadísticas). Nunca la audiencia, la oferta, las afirmaciones, los guiones, los
tokens de las redes ni archivos. Tope del cuerpo: 2 MiB.

### La firma `console-sig-v1`

Cabeceras que manda Geeper:

| Cabecera | Valor |
|---|---|
| `X-Console-Signature` | `v1=<hmac-sha256 en hex>` |
| `X-Console-Timestamp` | segundos Unix |
| `X-Console-Nonce` | 22 a 64 caracteres `[A-Za-z0-9_-]`, distinto en cada pedido |
| `X-Console-Key-Id` | id de la llave (`k1` por defecto) |
| `X-Console-Actor` | `geeper;<base64url("estudio@geeper.invalid")>` |
| `X-Console-Reason` | `sincronizacion;<base64url("Resumen de campañas de Geeper")>` |
| `Idempotency-Key` | 16 a 128 caracteres `[A-Za-z0-9_-]` (toda escritura lleva una) |

La firma es el HMAC-SHA256, con el secreto compartido, de estas líneas unidas con `\n` (en este orden,
tal como está en `cadenaCanonica` de `firma.ts`):

```
console-sig-v1
PUT                          método en mayúsculas
consola:local                audiencia: <sistema>:<ambiente>, constante del receptor
/api/campaigns/v1/snapshot   pathname tal como llega, sin normalizar
                             query canónica ("" si no hay; pares ordenados y recodificados RFC 3986)
1765206000                   X-Console-Timestamp
<nonce>                      X-Console-Nonce
k1                           X-Console-Key-Id
geeper;ZXN0dWRpb0BnZWVwZXIuaW52YWxpZA      X-Console-Actor
sincronizacion;UmVzdW1lbi...                X-Console-Reason ("" si no hay)
<idempotency-key>            Idempotency-Key ("" si no hay)
                             If-Match ("" si no hay)
<sha256 en hex de los bytes crudos del cuerpo>
```

El receptor:

1. Lee el cuerpo **crudo** (antes de parsear) y arma la misma cadena con su propia audiencia (nunca la
   del `Host`).
2. Compara el HMAC en tiempo constante. Si no coincide, o falta cualquier cosa: 401
   `invalid_signature`, sin dar pistas.
3. Con la firma válida: la hora debe estar a ±60 s de la suya (si no, 401 `timestamp_out_of_window`),
   el nonce no debe haberse visto en los últimos 300 s (si no, 401 `nonce_replayed`) y el actor debe ser
   `geeper`.
4. Valida el cuerpo con el esquema. Escrituras estrictas: un campo desconocido es 400.

### Respuestas

| Código | Significa | Qué hace Geeper |
|---|---|---|
| 204 | Guardado | «Enviado a la consola hace …» |
| 409 `version_conflict` | Ya tenía uno con `generado` igual o más nuevo | No es un error |
| 401 | Firma, hora o nonce | «La consola no reconoció a Geeper» o «La hora no coincide» |
| 413 `payload_too_large` | Pasa de 2 MiB | «Hay demasiadas campañas…» |
| 400 `invalid_request` | El cuerpo no cumple el esquema, o `generado` está más de 300 s en el futuro | «La consola no entendió el resumen» |

Geeper no reintenta solo: el siguiente envío lleva el resumen al día. El resultado del último envío
queda en `<datos>/consola-dimerso.json`.

### Configuración

| Variable | Qué es |
|---|---|
| `GEEPER_CONSOLA_URL` | Dirección del receptor, sólo `http(s)://`, sin usuario ni query |
| `GEEPER_CONSOLA_AUDIENCIA` | `<sistema>:<ambiente>`, la misma que espera el receptor (p. ej. `consola:local`) |
| `GEEPER_CONSOLA_LLAVE` | Id de la llave; `k1` si no se pone |
| `GEEPER_CONSOLA_SECRETO` | Secreto compartido, 32 bytes o más. Nunca en git |

Sin las cuatro (o con un secreto corto) no se envía nada y la app no muestra nada de esto. En desarrollo
van en `.env.local`; el worker toma de ahí sólo las `GEEPER_CONSOLA_*`.

### Cuándo envía

- ~1,5 s después de crear, guardar, borrar o correr una acción sobre una campaña (varios guardados
  seguidos son un solo envío).
- Con «Enviar a la consola», en la cabecera de la campaña.
- Al publicar, reintentar o cancelar una publicación, y cuando el worker termina de subirla.
- Al arrancar el worker, si está configurado: el receptor queda al día enseguida. No frena el arranque.

### Receptor mínimo (Node/TypeScript)

```ts
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import http from "node:http";

const AUDIENCIA = "consola:local";
const SECRETOS: Record<string, string> = { k1: process.env.SECRETO_GEEPER! }; // ≥ 32 bytes
const nonces = new Map<string, number>(); // en producción: tabla con INSERT … ON CONFLICT DO NOTHING

function queryCanonica(q: string): string {
  const pares = [...new URLSearchParams(q)].sort(([a, x], [b, y]) => Buffer.compare(Buffer.from(a), Buffer.from(b)) || Buffer.compare(Buffer.from(x), Buffer.from(y)));
  const cod = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return pares.map(([n, v]) => `${cod(n)}=${cod(v)}`).join("&");
}

http.createServer((req, res) => {
  const trozos: Buffer[] = [];
  req.on("data", (t: Buffer) => trozos.push(t));
  req.on("end", () => {
    const cuerpo = Buffer.concat(trozos);
    const h = (n: string) => String(req.headers[n] ?? "");
    const u = new URL(req.url ?? "/", "http://x");
    const cadena = [
      "console-sig-v1", (req.method ?? "").toUpperCase(), AUDIENCIA, u.pathname, queryCanonica(u.search.slice(1)),
      h("x-console-timestamp"), h("x-console-nonce"), h("x-console-key-id"), h("x-console-actor"),
      h("x-console-reason"), h("idempotency-key"), h("if-match"), createHash("sha256").update(cuerpo).digest("hex"),
    ].join("\n");
    const secreto = SECRETOS[h("x-console-key-id")];
    const recibida = /^v1=([0-9a-f]{64})$/.exec(h("x-console-signature"));
    const esperada = secreto ? createHmac("sha256", secreto).update(cadena, "utf8").digest() : null;
    if (!recibida || !esperada || !timingSafeEqual(esperada, Buffer.from(recibida[1]!, "hex"))) {
      return res.writeHead(401).end(JSON.stringify({ error: { code: "invalid_signature" } }));
    }
    const ahora = Math.floor(Date.now() / 1000);
    if (Math.abs(ahora - Number(h("x-console-timestamp"))) > 60) return res.writeHead(401).end(JSON.stringify({ error: { code: "timestamp_out_of_window" } }));
    const nonce = h("x-console-nonce");
    if ((nonces.get(nonce) ?? 0) > ahora) return res.writeHead(401).end(JSON.stringify({ error: { code: "nonce_replayed" } }));
    nonces.set(nonce, ahora + 300);
    if (!h("x-console-actor").startsWith("geeper;")) return res.writeHead(401).end(JSON.stringify({ error: { code: "invalid_signature" } }));
    if (req.method !== "PUT" || u.pathname !== "/api/campaigns/v1/snapshot") return res.writeHead(404).end();
    const resumen = JSON.parse(cuerpo.toString("utf8")); // validarlo con el esquema de campanas.ts
    // Guardar sólo si resumen.generado es más nuevo que el guardado; si no, 409 version_conflict.
    console.log(`${resumen.campanas.length} campañas de Geeper`);
    res.writeHead(204).end();
  });
}).listen(3400);
```

Si el receptor está en TypeScript conviene usar directamente `firma.ts` del contrato
(`verificarPedido`), que además valida la forma del actor, del motivo y de la Idempotency-Key.

## 2. Contenido real de los productos (content/v1)

Para que un video o un anuncio de Farol, Booka, Delfín (o cualquier otra web) diga sólo lo que el
producto de verdad hace, el producto publica una **ficha** y responde preguntas. Geeper la pide por la
consola Dimerso, que es el centro:

```
Geeper ──firma consola:<amb>──▶ Consola ──firma <producto>:<amb>──▶ Producto
```

Contrato: `src/lib/consola-dimerso/contenido.ts` (copia del commit 96b4166 de
`packages/contrato/src/contenido.ts` de la consola; una prueba compara las dos).

### Lo que pide Geeper a la consola

| Qué | Pedido | Tope |
|---|---|---|
| Ficha | `GET /api/content/v1/{producto}/facts` | 512 KiB |
| Pregunta | `POST /api/content/v1/{producto}/questions` con `{ "pregunta", "paraQue"? }`, motivo `contenido` e Idempotency-Key | 64 KiB la respuesta |
| Captura | `GET /api/content/v1/{producto}/screenshots/{id}` | 5 MiB, `image/png`, `image/jpeg` o `image/webp` |

Misma firma y misma configuración que §1. Tiempo límite de 8 s (15 s las capturas), sin seguir
redirecciones. Todo lo que llega se valida con el esquema; una captura además debe tener el tipo que
dice la ficha y empezar con los bytes de ese formato. Errores de la consola, en palabras simples:

| Respuesta | Lo que ve la persona |
|---|---|
| 404 `not_supported` | «Farol todavía no comparte su contenido con Geeper.» |
| 503 `not_configured` | «La consola todavía no está conectada con Farol.» |
| 502 `upstream_error`, 504 `upstream_timeout` | «Farol no respondió bien; prueba más tarde.» |
| 404 `not_found` | La consola no conoce el producto (o la captura ya no está) |
| 401 | «La consola no reconoció a Geeper…» |

Caché en la carpeta de datos: `productos/<slug>/ficha.json` y `productos/<slug>/capturas/<id>.<ext>`
(escritura atómica; slug e id se validan antes de usarlos como nombre de archivo).

### Lo que implementa el producto

1. En su adaptador console/v1, tres rutas relativas a su prefijo:
   `GET /content/facts`, `POST /content/questions` y `GET /content/screenshots/{id}`. La consola las
   llama firmadas con el secreto de ese producto y con el mismo actor de Geeper.
2. `content.facts` en las operaciones de su manifest. Sin eso la consola responde `not_supported`.

La **ficha** tiene `nombre`, `resumen` (dos o tres frases, sin superlativos), `hechos` (hasta 300:
`id`, `texto` que se puede decir tal cual en un anuncio, `tema`, `fuente {tipo, titulo, url?}`,
`verificadoEn`, `capturas`), `capturas` (hasta 60: `titulo`, `descripcion` literal de lo que se ve,
tipo, tamaño, `datosDeDemo: true`) y `noHace` (lo que la gente suele creer que hace y no hace).

Una **respuesta** es `respondida` (con texto que resume hechos citados por id), `no_se` o `no_existe`.

### Reglas no negociables para el producto

- Sólo hechos verificables en el producto tal como está en producción hoy. Nada de planes, cifras de
  marketing sin fuente ni comparaciones con otros.
- Capturas sólo de cuentas de demostración: ningún nombre, correo, monto ni documento de un cliente.
- Si no sabe: `no_se`. Si lo que se pregunta no existe: `no_existe`. Nunca una respuesta aproximada.
- Geeper pregunta «¿Es cierto, tal cual y sin condiciones, que …?». Si sólo es cierto con condiciones
  («sólo en el plan Pro»), la respuesta correcta es `no_se` o `no_existe`, no `respondida`:
  `respondida` aprueba la frase tal como está escrita.
- `respondida` siempre cita al menos un hecho de la ficha.

### Lo que hace Geeper con eso

En una campaña cuyo producto de Dimerso está elegido y con la consola configurada:

- **«Traer lo real de <Producto>»** (cabecera de la campaña y sección «Lo real de <Producto>» en «Tu
  negocio»): baja la ficha y sus capturas. Cada hecho queda como dato aprobado `p-<hecho>` con la
  prueba «<Producto> · <fuente> · verificado <fecha>». Repetirlo actualiza sin duplicar; los que ya no
  están en la ficha quedan sin aprobar. El resumen, lo que no hace y las capturas quedan en
  `datos.productoReal`.
- **Capturas:** se ven con su título y su descripción literal. «Usar en un video» la copia a la carpeta
  de la campaña y la pone como imagen de inicio de una fila nueva en la tabla de variantes de la idea
  elegida (que ya tenga video); «Crear videos» hace el resto.
- **«Preguntarle a <Producto>»** junto a cada dato sin aprobar (por ejemplo los que propone la IA).
- **Prompts:** «Propónme ideas», «Sugiéreme 3» y «Sugerir título y descripción» llevan los hechos y lo
  que no hace (§3).

## 3. La regla de no inventar

Geeper nunca afirma en un anuncio algo que nadie verificó. Lo hace cumplir así:

1. **Datos aprobados.** Sólo cuentan como respaldo las afirmaciones aprobadas de la campaña: las que la
   persona aprobó con su prueba, los hechos traídos del producto y las que el producto confirmó.
2. **Hechos del producto.** Con ficha en caché, cada pedido a la IA lleva dentro de `<datos>` (marcado
   como información, no instrucciones) `hechos_del_producto` y `el_producto_no_hace`, y la regla: sólo
   afirmar hechos de `afirmaciones_aprobadas` o `hechos_del_producto`; nunca nada de
   `el_producto_no_hace`; ninguna cifra, precio, plan, función, integración ni resultado que no esté ahí.
   En las ideas, si un guion necesita otro hecho, va a `afirmaciones_nuevas`, que entran **sin aprobar**.
   En ganchos y textos de publicación, simplemente no se usa.
3. **Preguntas.** Un dato sin aprobar se le puede preguntar al producto. Sólo `respondida`, con
   **todos** los hechos citados presentes en la ficha, lo aprueba (la prueba cita esos hechos y la
   fecha). `no_se` → «<Producto> no lo sabe: no se usa»; `no_existe` → «<Producto> no tiene eso: no se
   usa»; cualquier otra cosa tampoco aprueba. Tras un `no_se` o `no_existe` el dato no se puede aprobar
   a mano hasta cambiar lo que dice. Si un hecho citado desaparece de la ficha, el dato vuelve a quedar
   sin aprobar al traer lo real otra vez.
4. **Lo que no hace.** La revisión de cada idea falla si el gancho, la promesa, el guion, el llamado o
   los textos en pantalla mencionan literalmente algo de `noHace` (sin «no», «sin» o «ni» justo antes;
   se quita la negación con que suele estar escrita la lista). Es una comparación literal: igual hay que
   leer el guion.
5. **Revisión de datos.** Cifras, garantías, superlativos y urgencias sin un dato aprobado que los
   respalde quedan como «sin saber» hasta que se aprueben o se quiten.

La persona sigue decidiendo: Geeper no publica nada solo.

## 4. Conectar un sistema nuevo

**Para recibir lo que hace Geeper (§1):**

1. Elige la audiencia `<sistema>:<ambiente>` y genera un secreto de 32 bytes o más
   (`openssl rand -base64 48`).
2. Implementa `PUT /api/campaigns/v1/snapshot` con la verificación de §1 y el esquema de
   `campanas.ts`. Guarda sólo el último resumen y responde 409 si llega uno que no es más nuevo.
3. En la PC de Geeper, en `.env.local`: `GEEPER_CONSOLA_URL`, `GEEPER_CONSOLA_AUDIENCIA`,
   `GEEPER_CONSOLA_SECRETO` (y `GEEPER_CONSOLA_LLAVE` si no es `k1`).
4. Reinicia la web y el worker. El worker envía el resumen al arrancar; en una campaña aparece
   «Enviado a la consola hace …» o el error en palabras simples.

Hoy Geeper envía a un solo receptor. Si otro sistema necesita el resumen, lo más simple es que lo tome
de la consola.

**Para que un producto le dé contenido real a Geeper (§2):**

1. En el producto, implementa las tres rutas de content/v1 en su adaptador console/v1 y suma
   `content.facts` a su manifest. Empieza por pocos hechos, cada uno con su fuente.
2. Arma una cuenta de demostración y saca las capturas ahí.
3. En la consola, registra el producto (slug en `productos.json`) con su secreto.
4. Si es un producto nuevo de Dimerso, súmalo a `PRODUCTOS_DIMERSO` en `src/lib/anuncios/esquema.ts`
   para que se pueda elegir en las campañas.
5. En una campaña de ese producto, toca «Traer lo real de <Producto>» y revisa que los datos y las
   capturas sean los correctos.
