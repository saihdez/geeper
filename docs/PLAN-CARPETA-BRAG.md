# Encargo: «Nuevo video → Desde una carpeta», con `brag`

Pedido del dueño (2026-12-10): en «Nuevo video», elegir una carpeta de esta PC (un proyecto como Farol, o
una carpeta con fotos y videos), pedir con palabras el video y que lo haga la herramienta `brag`.

## Antes de empezar

- **Permisos.** Una sesión anterior intentó armarlo en modo automático y la comprobación de permisos bloqueó
  el paso que añadía la pantalla y conectaba el trabajo (no indicó la razón; la suposición es que Geeper
  abriría Claude Code sin preguntar y con permiso para ejecutar programas). Explícale al dueño ese riesgo y
  espera su «sí» antes de escribir la parte que abre Claude Code. Si algo se bloquea, no lo esquives con otra
  herramienta: avisa y para.
- **Geeper en vivo** (`docs/EN-VIVO.md`): trabaja en la carpeta principal, en
  `integracion/sesiones-2026-11-19`. Commitea sólo tus archivos. Sin push, sin empaquetar ni instalar.
- Otras sesiones pueden estar editando el mismo repo. Lee `CLAUDE.md` del proyecto.
- US$0: nada de claves de API; sólo la suscripción de Claude que el dueño ya tiene iniciada.

## Qué ve la persona

1. En «Nuevo video», una opción más junto a «Desde un tema» y «Desde mi página»: **«Desde una carpeta»**.
2. Un navegador de carpetas (subir, entrar, «Usar esta carpeta») y un campo para pegar una ruta, también de
   Windows (`C:\…` → `/mnt/c/…`).
3. «¿Qué video quieres?» (texto libre, opcional), forma (vertical, horizontal, cuadrado) y duración.
4. Aviso antes de crear: gasta del límite de su suscripción, una copia de la carpeta se envía a Anthropic, no
   elegir carpetas con datos de clientes, tarda de 10 a 20 minutos.
5. Debajo, sus videos: avance, error en palabras simples, reproductor, descargar y el texto para publicar.

Textos con tuteo, sin términos técnicos (regla del proyecto).

## Piezas

| Pieza | Dónde mirar |
|---|---|
| Las opciones de «Nuevo video» | `src/components/nuevo.tsx` (`MODOS`) |
| Listar y validar carpetas | nuevo, en `src/lib/`, con `GET /api/carpetas` |
| Pedir el video y ver los últimos | nuevo `GET`/`POST /api/brag` |
| Trabajo en segundo plano | `src/lib/cola.ts` (`TIPOS`, `MOTORES`), `worker/ejecutores.ts`; fila propia para no frenar lo demás |
| Saber si hay sesión de Claude | `haySuscripcionClaude()` en `src/servicios/claude-texto.ts` |
| Abrir Claude Code y leer su avance | `scripts/shady/servidor.ts`; `leerEventoClaude`, `PERMITIDO_CLAUDE` y `PROHIBIDO_CLAUDE` en `src/servicios/shady/texto.ts` |
| Servir el video | `CARPETAS_MEDIOS` en `src/lib/archivos-servibles.ts` |
| La skill | `brag:brag-slim` (complemento `brag` ya instalado para el usuario) |

## Seguridad (obligatorio)

- **Trabajar sobre una copia** dentro de los datos de Geeper; la carpeta original no se escribe. La copia
  excluye `node_modules` y salidas de armado, carpetas y archivos ocultos, `.env*`, claves y certificados,
  bases de datos, volcados, hojas de cálculo, `supabase/` y enlaces simbólicos. Pon tope de tamaño y de
  cantidad. Borra la copia al terminar.
- **Carpetas elegibles:** sólo bajo la carpeta personal y los discos de Windows; sin rutas ocultas, sin los
  datos de Geeper, sin la carpeta personal completa ni la raíz de un disco. Comparar la ruta real.
- **Puerta de la web:** hoy `src/lib/puerta-web.ts` deja pasar todo `/api/`. Las rutas nuevas deben
  rechazarse ahí: sólo se usan desde la PC.
- **Claude Code:** la menor lista de permisos con la que `brag` funcione; sin conectores; nada de subir,
  borrar historia ni leer secretos; quitar `ANTHROPIC_API_KEY` del entorno; tope de tiempo; cancelar debe
  matar todo el proceso.
- **Límite conocido:** `brag` necesita ejecutar Node (y a veces Python), así que esos permisos no forman una
  caja aislada. Propón aislarlo (por ejemplo con `bwrap`) o dilo claramente al dueño.
- No reintentar solo un trabajo fallido (gasta suscripción).

## Cómo se comprueba

- `pnpm typecheck && pnpm lint && pnpm test`.
- Pruebas nuevas, sin llamar al Claude real (un programa de mentira): la copia deja fuera secretos, datos y
  enlaces; se rechazan carpetas no permitidas; la puerta de la web rechaza las rutas nuevas; la carpeta
  original queda intacta.
- Una prueba real con una carpeta pequeña de fotos, avisando antes al dueño porque gasta su límite. Sin GPU.
- Anotar la decisión en `docs/DECISIONES.md` con el siguiente número libre.

## Segunda parte: toda la plataforma integrada y que aprenda

Pedido del dueño (2026-12-10): que Geeper funcione como un todo, aprenda con el tiempo qué funciona y qué le
gusta al negocio y a sus clientes, y llegue cada vez a mejores resultados. Se hace **después** de la primera
parte y empieza con un plan que el dueño aprueba.

### Qué ya existe (revísalo antes de crear algo nuevo)

- `src/lib/estadisticas/aprendizaje.ts`: lleva los videos que mejor y peor funcionaron a las ideas de
  anuncios y a los ganchos. Sólo si hay producto y al menos 100 vistas.
- La foto semanal de cifras (DECISIONES §44), «Tu semana», «Tu negocio» y «Mis negocios».
- Los modelos y las tablas `Publicacion` y `Campana` de `prisma/schema.prisma`.

### Qué falta

1. **Un solo lugar de «lo que sabemos de este negocio»**, local y por negocio, que lean todas las funciones
   que proponen o escriben: tema, guion, ganchos, títulos, texto de publicación, anuncios, escenas, avatar,
   asistente y el video desde una carpeta.
2. **Qué se anota**, sin pedir trabajo extra:
   - lo que la persona elige, corrige o descarta (ideas, ganchos, estilo, voz, música, duración);
   - un «me gusta / no me gusta» con motivo opcional en cada resultado;
   - las cifras de lo publicado, por red;
   - lo que respondieron los clientes, sólo como cifras o como una nota que escriba el dueño.
3. **Que cada video recuerde de qué salió** (negocio, idea, gancho, formato, estilo, voz, modelo, duración),
   para poder comparar sus resultados.
4. **Usarlo en la siguiente propuesta**, diciendo en palabras simples en qué se basó, como la línea «Me basé
   en tus videos que mejor funcionaron».
5. **Medir si mejora:** comparar las propuestas que usaron lo aprendido con las que no. Con pocos datos, decir
   «todavía no sé» y no inventar conclusiones.
6. **Control de la persona:** ver lo aprendido, corregirlo, borrarlo y apagarlo.

### Límites

- «Aprender» es guardar señales y dárselas al modelo en cada pedido; no se entrena ningún modelo.
- Nada de datos personales de clientes: ni nombres, correos, teléfonos ni mensajes. No se envían correos ni
  se buscan clientes (DECISIONES §44).
- Los datos quedan en la PC. Si el modelo elegido es de internet, sólo viaja un resumen sin datos
  personales, y las tareas marcadas como privadas siguen en local.
- Lo de un negocio nunca se mezcla con lo de otro.
- US$0 y sin dependencias nuevas.

## Fuera de alcance por ahora

Convertir el resultado de `brag` en un proyecto editable de «Mis videos». La segunda parte lo va a necesitar
para anotar de qué salió y cómo le fue: decídelo al planearla.
