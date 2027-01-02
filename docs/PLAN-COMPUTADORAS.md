# Plan: varias computadoras, un solo Geeper

Meta: tres PC de escritorio y la Mac se reparten el trabajo solas. La persona sigue usando Geeper en la que quiera y
sus videos salen antes. Costo: US$0 al mes.

## Cómo funciona

1. En cada PC se instala Geeper y se toca «Conectar esta computadora» (Sistema → Computadoras). Geeper instala Tailscale,
   abre la página para entrar y, con la misma cuenta, las PC se unen solas.
2. El worker mira su fila. Si un trabajo que se puede repartir tendría que esperar, pregunta a las demás cómo están.
3. Lo manda a la PC libre más fuerte que tenga la misma versión, con una copia de los archivos que necesita.
4. La otra lo hace aparte, avisa cómo va y devuelve el resultado. Aquí se comprueba, se guarda y se borra allá.

El trabajo sigue siendo una fila de la base de la PC que lo pidió: se ve, se cancela y se relanza desde ahí.

## Dónde está cada parte

| Parte | Archivo |
|---|---|
| Lo que se dicen, la firma y a quién conviene mandar | `src/lib/pcs.ts` |
| Tailscale (también lo usa «Teléfono») | `src/lib/tailscale.ts` |
| Encontrarse, unirse, estado | `src/servicios/pcs/` |
| El botón: instalar, entrar y conectar | `src/servicios/pcs/conectar.ts` |
| Unirse solas con la misma cuenta | `worker/pcs-juntar.ts` |
| La puerta por donde entran las demás | `worker/pcs-puerta.ts` |
| Hacer un trabajo ajeno, aislado | `worker/pcs-taller.ts` |
| Mandar uno propio y traer el resultado | `worker/pcs-reparto.ts` |
| Pantalla | `src/components/computadoras.tsx` |

Para sumar un tipo de trabajo: su entrada en `REPARTIBLES`, cómo se arma el pedido y cómo se guarda lo que vuelve.

## Qué pasa cuando algo falla

| Qué pasó | Qué hace Geeper |
|---|---|
| La otra no llegó a empezar, o dio error | Vuelve a la fila y se hace aquí. Esa PC descansa 10 minutos |
| La otra se apagó a mitad | Queda «interrumpido»: lo relanza la persona |
| Se cancela aquí | Se corta también allá |
| La PC que lo pidió se apaga | La que ayuda lo corta a los 3 minutos |

## Fases

**1. Bases (hecha).** Un botón que instala y conecta, unión sola con la misma cuenta, puerta firmada, pantalla y el primer trabajo: el paso final del video
(`render.entregar`, con su revisión de calidad).

**2. Probar con las PC reales.** Antes de sumar más: unir la Mac con una Windows, mandar un video en cada sentido y
comparar el resultado. Medir también cuánto tarda en viajar.

**3. Más trabajos sin tarjeta.** Transcribir, voz y recortes. Falta que cada PC diga qué tiene instalado (`puede`).

**4. Trabajos de tarjeta.** Imágenes y video con IA (ComfyUI, Wan2GP). Cada PC dice qué modelos tiene y cuánta memoria
de video le queda. Nunca se baja un modelo en otra PC sin preguntar, y sigue habiendo un trabajo de tarjeta a la vez
en cada una. Aquí está la mayor ganancia: un lote de escenas se divide entre todas las tarjetas.

**5. Elegir por tiempos medidos.** Hoy la más fuerte se calcula por tarjeta y núcleos. Con la historia de cada PC se
puede estimar cuándo termina cada una, contando el viaje de los archivos, y mandar a la que acabe antes.

**6. Mantenerlas iguales.** Avisar cuándo una quedó en otra versión y actualizarla desde la pantalla.

## Por comprobar

- Las pruebas de la fase 1 usaron dos Geeper en la misma Mac, y Tailscale se probó publicando y entrando desde la misma
  Mac. Falta entre dos máquinas, y en Windows, WSL y Linux.
- El VPN de `docs/VPN.md` con «Block untunneled traffic» puede dejar sin conexión a Tailscale en esa PC.
- Dos sistemas distintos pueden dibujar un video con diferencias mínimas (letras, tarjeta). Hay que compararlos.
