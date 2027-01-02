# Islote

Una isla en el borde de arriba de la pantalla: Geepy (habla con Geeper), la música, el volumen, cómo van tus trabajos de Geeper, tu calendario, los
avisos de tus apps, un temporizador, una bandeja de archivos, lo último que copiaste, el brillo, la batería y una mascota. El mismo programa para Windows, Linux y Mac. Todo queda en la PC.

## Usarla

- **Acerca el puntero** al borde de arriba, en el centro, y quédate un instante: se abre. Al salir, se cierra.
- **Haz clic** para que se quede mientras la usas; `Esc` o un clic afuera la cierran. La chincheta la deja fija.
- **Arrastra archivos** hacia arriba para dejarlos un rato. Los originales no se mueven.
- Cerrada mide lo mismo en los tres sistemas: 179 × 32 puntos, la muesca de una MacBook Air. En una Mac con cámara en la pantalla mide justo lo que esa muesca, sin asomarse; sólo crece hacia abajo cuando tiene algo que mostrar.
- En reposo es una línea fina. Con un juego o un video a pantalla completa se esconde (en Linux necesita `xprop`).
- Si pasa algo (termina un video, cambia la canción, se acaba el tiempo) se asoma cinco segundos.

- **Atajos**, desde cualquier programa: `Ctrl+Alt+Espacio` abre y cierra, `V` lo copiado, `F` enfoque, `G` Geeper, `H` hablar con Geepy (Enter y habla), `P` modo privado
  (en Mac, `⌃⌥`). Si otra app ya usa uno, se le suma Mayús. Se ven y se apagan en Ajustes.
- **Audífonos, teclados y controles Bluetooth:** en Equipo, con su batería. Avisa al conectarse y cuando queda el 20, 10 y 5 %.
- Abrir Islote otra vez muestra la isla que ya está. `--cerrar` la cierra. Geeper usa eso: «Islote» en su panel y en Configuración.
- **Calendario:** copia el enlace privado iCal de tu calendario (en Google, «Dirección secreta en formato iCal»; en Outlook, publica
  el calendario y copia el enlace ICS) y toca «Pegar el enlace». Avisa diez minutos antes y al empezar, con botón para entrar.
- **Mascota:** Ajustes → Mascota. Vive en la isla cuando no pasa nada, cruza de paseo de vez en cuando y se duerme si no estás.

## Qué guarda

Sólo los ajustes (`ajustes.json`) y, si algo falla, `fallos.txt`: en `%APPDATA%\Islote`, `~/.config/Islote` o
`~/Library/Application Support/Islote`. Lo copiado vive en la memoria y se borra al cerrar; lo que un gestor de contraseñas
marca como privado no se toma. Los avisos de otras apps tampoco se escriben en el disco. El enlace del calendario es privado y queda en
`ajustes.json`. Las portadas de la música se piden al servicio que las publica (Linux y Mac).

## Diferencias entre sistemas

| | Windows | Linux | Mac |
|---|---|---|---|
| Música | cualquier app que Windows reconozca | cualquier app con MPRIS | Spotify y Música (pide permiso) |
| Volumen | sí | PipeWire o PulseAudio | sí |
| Calendario | enlace iCal | enlace iCal | enlace iCal |
| Avisos de otras apps | sí, con tu permiso | sí | no: macOS no lo permite |
| Brillo | laptop y monitores que lo acepten | laptop; monitores con `ddcutil` | la pantalla de la Mac |
| Batería (en laptops) | sí | sí | sí |
| Batería de lo conectado por Bluetooth | la que Windows muestra | BlueZ | sí, con cada audífono y el estuche |
| Atajos | sí | X11; en Wayland, crea uno en tu escritorio que abra Islote | sí |
| Mascota | sí | sí; sólo se duerme en GNOME | sí |
| Esconderse a pantalla completa | sí | con `xprop` | lo resuelve el sistema |
| Probado en una máquina real | sí | en pantalla virtual X11 | en la Mac de GitHub: se abre y se cierra |

Geeper la trae en su instalador (`scripts/escritorio/empaquetar.ts`) y, al encenderla, la pone en `%LOCALAPPDATA%\Islote\Islote.exe`,
`~/.local/share/Islote/Islote` o `~/Applications/Islote.app`.

## Desarrollo

.NET 10, Avalonia 12 e Ical.Net.

```bash
dotnet run --project tests/Islote.Pruebas                         # pruebas
ISLOTE_CAPTURAS=/tmp/capturas dotnet run --project tests/Islote.Pruebas   # y una imagen de cada estado
ISLOTE_DATOS=/tmp/islote dotnet run --project src/Islote -f net10.0       # abrirla sin tocar los ajustes reales
./empaquetar.sh                                                   # dist/ para los tres sistemas
```

- `src/Islote/Nucleo/`: qué se muestra y cuándo. No conoce la pantalla ni el sistema.
- `src/Islote/Plataforma/`: lo que cada sistema hace a su manera (`Sistema` es el contrato).
- `src/Islote/Vistas/`: la ventana y lo que se ve.
- Geeper se lee por `GET /api/trabajos/activos`. `Geeper.QueTermino` repite las reglas de `src/lib/avisar-afuera.ts`: si cambian
  allá, cambiarlas aquí.

La idea, los tamaños y las reglas de movimiento vienen de Veylit (MIT): ver `AVISOS.md`.
