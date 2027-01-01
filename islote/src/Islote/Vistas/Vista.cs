using System.Globalization;
using Avalonia;
using Avalonia.Animation;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using Islote.Nucleo;
using Islote.Plataforma;
using static Islote.Vistas.Piezas;

namespace Islote.Vistas;

/// <summary>Lo que se ve dentro de la isla. Se rehace sólo si cambia lo que muestra; los números y barras se ponen al día en su lugar.</summary>
public sealed class Vista : Panel
{
    static readonly CultureInfo Es = CultureInfo.GetCultureInfo("es");
    static readonly (Pestana P, string Dibujo, string Nombre)[] Pestanas =
    [
        (Pestana.Geepy, Ondas, "Geepy"), (Pestana.Musica, Nota, "Música"), (Pestana.Geeper, Video, "Geeper"), (Pestana.Calendario, Dia, "Calendario"), (Pestana.Enfoque, Piezas.Reloj, "Enfoque"),
        (Pestana.Avisos, Campana, "Avisos"), (Pestana.Archivos, Carpeta, "Archivos"), (Pestana.Copiados, Hojas, "Copiados"), (Pestana.Equipo, Piezas.Equipo, "Equipo"), (Pestana.Ajustes, Ajuste, "Ajustes"),
    ];

    readonly Isla _isla;
    readonly Sistema _sistema;
    readonly List<Action> _vivos = [];
    string _parte = "", _detalle = "";
    (byte[] Bytes, Bitmap? Imagen)? _portada;

    public bool Quieta { get; set; }
    /// <summary>Verdadero mientras se arrastra un archivo hacia afuera.</summary>
    public bool Arrastrando { get; private set; }
    public Func<int> Pantallas { get; set; } = () => 1;
    public Action Salir { get; set; } = () => { };
    /// <summary>Vuelve a leer los calendarios.</summary>
    public Func<Task> LeerCalendarios { get; set; } = () => Task.CompletedTask;
    /// <summary>Pone o quita los atajos según los ajustes.</summary>
    public Action CambiarAtajos { get; set; } = () => { };
    public Func<Task> LeerAvisos { get; set; } = () => Task.CompletedTask;
    /// <summary>Segundos sin tocar la PC: pasado un rato, la mascota se duerme.</summary>
    public double SinUsar { get; set; }
    Mascota? _mascota;
    bool _brillosLeidos;

    public Vista(Isla isla, Sistema sistema) => (_isla, _sistema) = (isla, sistema);

    static DateTime Ahora => DateTime.UtcNow;
    static string Porciento(double n) => $"{Math.Round(n * 100)} %";

    public void Actualizar()
    {
        var (parte, detalle) = _isla.Modo switch
        {
            Modo.Compacta => ($"c{_isla.Que}{_isla.Ajustes.Mascota}", $"{_isla.Cruza}{Quieta}{_isla.Medida.Ancho}"),
            Modo.Asomo => ("asomo", _isla.Aviso!.ToString()),
            _ => ($"a{_isla.Pestana}", _isla.Pestana switch
            {
                Pestana.Musica => $"{_isla.Musica is null}{_isla.Volumen is null}",
                Pestana.Geepy => $"{_isla.GeeperAbierto}{_sistema.AtajosPuestos.Count}",
                Pestana.Geeper => _isla.GeeperAbierto + string.Join(',', _isla.Trabajos.Select(t => t.Id + t.Estado)),
                Pestana.Enfoque => $"{_isla.Reloj.Puesto}",
                Pestana.Archivos => string.Join('\n', _isla.Bandeja.Rutas),
                Pestana.Copiados => _isla.Ajustes.GuardarCopiados + string.Join('\n', _isla.Copiados.Lista.Select(c => $"{c.Cuando.Ticks}{c.Fijo}")),
                Pestana.Calendario => $"{_isla.Ajustes.Calendarios.Length}{_isla.FalloCalendario}{DateTime.Now.Date.Ticks}" + string.Join('\n', _isla.Eventos.Select(e => e.Clave)),
                Pestana.Avisos => _isla.Avisos is null ? "sin" : string.Join('\n', _isla.Avisos.Select(a => a.Id)),
                Pestana.Equipo => $"{_brillosLeidos}{_isla.Volumen is null}{_isla.Bateria is null}" + string.Join('\n', _isla.Brillos.Select(b => b.Id)) + string.Join('\n', _isla.Dispositivos.Select(d => $"{d.Id}{d.Nombre}{d.Nivel is null}")),
                Pestana.Atajos => $"{_isla.Ajustes.Atajos}{_sistema.AtajosPuestos.Count}",
                Pestana.Mascota => $"{_isla.Ajustes.Mascota}{Quieta}",
                _ => $"{Pantallas()}",
            }),
        };
        if (parte != _parte || detalle != _detalle)
        {
            // Quien va con el teclado no pierde su lugar al rehacerse la isla; con el ratón no hace falta el recuadro.
            var teclado = TopLevel.GetTopLevel(this)?.FocusManager?.GetFocusedElement() is Control { Classes: var c } && c.Contains(":focus-visible");
            _vivos.Clear();
            var nuevo = _isla.Modo switch { Modo.Compacta => Compacta(), Modo.Asomo => Asomo(), _ => Abierta() };
            (nuevo.Width, nuevo.Height) = (_isla.Medida.Ancho, _isla.Medida.Alto);
            (nuevo.HorizontalAlignment, nuevo.VerticalAlignment) = (HorizontalAlignment.Center, VerticalAlignment.Top);
            Children.Clear();
            Children.Add(nuevo);
            if (parte != _parte) Aparecer(nuevo);
            if (teclado && _isla.Abierta) Dispatcher.UIThread.Post(() => _elegida?.Focus(NavigationMethod.Tab));
            (_parte, _detalle) = (parte, detalle);
        }
        foreach (var v in _vivos) v();
    }

    void Aparecer(Control c)
    {
        c.Opacity = 0;
        c.Transitions = [new DoubleTransition { Property = OpacityProperty, Duration = TimeSpan.FromMilliseconds(Quieta ? 120 : 180) }];
        Dispatcher.UIThread.Post(() => c.Opacity = 1, DispatcherPriority.Render);
    }

    void Vivo(Action a) => _vivos.Add(a);

    // ── Cerrada ──────────────────────────────────────────────────────────────

    Control Compacta()
    {
        var arriba = LoQuePasa();
        if (!_isla.Cruza || _isla.Ajustes.Mascota is not { } especie) return arriba;
        var visita = new Mascota(especie) { Ancho = _isla.Medida.Ancho / 1.15 };
        visita.Visitar(_isla.Que == Que.Musica);
        arriba.Height = 30;
        return Columna(0, arriba, new VistaMascota(visita, 1.15, false) { Height = 28, AlIrse = () => _isla.Pasear(false) });
    }

    Mascota EnCasa(Especie especie)
    {
        if (_mascota?.Especie != especie)
        {
            _mascota = new(especie) { NadieEsta = () => SinUsar > 180 };
            _mascota.Saludar();
        }
        return _mascota;
    }

    Control LoQuePasa()
    {
        switch (_isla.Que)
        {
            case Que.Privado: return Ala(Icono(Candado, 13, Suave), Texto("Privado", 12, Suave), null);
            case Que.Volumen:
            {
                var nivel = Barra("Volumen");
                var numero = Numeros("", 12);
                var icono = Icono(Parlante, 14);
                Vivo(() =>
                {
                    if (_isla.Volumen is not { } v) return;
                    icono.Data = Geometry.Parse(v.Mudo ? Mudo : Parlante);
                    (nivel.Value, numero.Text) = (v.Mudo ? 0 : v.Nivel, v.Mudo ? "Mudo" : Porciento(v.Nivel));
                });
                return Ala(icono, nivel, numero);
            }
            case Que.Brillo:
            {
                var nivel = Barra("Brillo");
                var numero = Numeros("", 12);
                Vivo(() => { if (_isla.Brillos.FirstOrDefault(b => b.Propia) is { } b) (nivel.Value, numero.Text) = (b.Nivel, Porciento(b.Nivel)); });
                return Ala(Icono(Sol, 14), nivel, numero);
            }
            case Que.Reunion:
            {
                var titulo = Texto("", 12);
                var falta = Numeros("", 12, Azul, FontWeight.SemiBold);
                Vivo(() =>
                {
                    if (_isla.Proxima is not { } p) return;
                    var min = Math.Ceiling((p.Inicio - Ahora).TotalMinutes);
                    (titulo.Text, falta.Text) = (p.Titulo, min > 0 ? $"en {min} min" : "ahora");
                });
                return Ala(Icono(Dia, 14, Azul), titulo, falta);
            }
            case Que.Trabajo:
            {
                var nombre = Texto("", 12);
                var numero = Numeros("", 12, Azul, FontWeight.SemiBold);
                Vivo(() => { if (_isla.Corriendo is { } t) (nombre.Text, numero.Text) = (t.Proyecto ?? t.Nombre, t.Estado == "pendiente" ? "En fila" : Porciento(t.Progreso)); });
                return Ala(Icono(Video, 14, Azul), nombre, numero);
            }
            case Que.Reloj:
            {
                var falta = Numeros("", 12, peso: FontWeight.SemiBold);
                var que = Texto("", 12, Suave);
                Vivo(() => (falta.Text, que.Text) = (Temporizador.Reloj(_isla.Reloj.Falta(Ahora).TotalSeconds), _isla.Reloj.EnPausa ? "En pausa" : "Enfoque"));
                return Ala(Icono(Piezas.Reloj, 14), que, falta);
            }
            case Que.Musica:
            {
                var titulo = Texto("", 12);
                var cara = Portada(18, 5);
                Vivo(() => titulo.Text = _isla.Musica?.Titulo);
                return Ala(cara, titulo, Icono("M5 10v4M10 6v12M15 9v6M20 11v2", 14, Azul));
            }
            case Que.Archivos:
            {
                var n = Texto("", 12);
                Vivo(() => n.Text = _isla.Bandeja.Rutas.Count == 1 ? "1 archivo" : $"{_isla.Bandeja.Rutas.Count} archivos");
                return Ala(Icono(Carpeta, 14), n, null);
            }
            default: return _isla.Ajustes.Mascota is { } e ? new VistaMascota(EnCasa(e), 1.15, Quieta) { Height = 30 } : new Border();
        }
    }

    static Control Ala(Control izquierda, Control centro, Control? derecha)
    {
        var g = Rejilla("Auto,*,Auto", 9, derecha is null ? [izquierda, centro] : [izquierda, centro, derecha]);
        return new Border { Padding = new(11, 0), Child = g };
    }

    Control Asomo()
    {
        var a = _isla.Aviso!;
        var dibujo = a.Error ? Alerta : a.Abre switch { Pestana.Avisos => Campana, Pestana.Calendario => Dia, Pestana.Equipo => Carga, _ => Listo };
        return new Border { Padding = new(20, 0), Child = Rejilla("Auto,*", 14, Icono(dibujo, 20, a.Error ? Rojo : Azul),
            Columna(1, Texto(a.Titulo, 14, peso: FontWeight.SemiBold), Texto(a.Detalle, 12.5, Suave))) };
    }

    // ── Abierta ──────────────────────────────────────────────────────────────

    Button? _elegida, _primero;

    /// <summary>Quien llegó con el teclado sigue con el teclado: queda elegido lo más útil de la pestaña.</summary>
    public void Enfocar() => Dispatcher.UIThread.Post(() => (_primero ?? _elegida)?.Focus(NavigationMethod.Tab));

    Control Abierta()
    {
        _primero = null;
        var pestanas = Fila(2);
        foreach (var (p, dibujo, nombre) in Pestanas)
        {
            var esta = p == _isla.Pestana || p == Pestana.Ajustes && _isla.Pestana is Pestana.Mascota or Pestana.Atajos;
            var dentro = esta ? (Control)Fila(7, Icono(dibujo, 15), Texto(nombre, 13, peso: FontWeight.SemiBold)) : Icono(dibujo, 15, Suave);
            var b = Boton(dentro, nombre, () => _isla.Abrir(p));
            if (esta) { b.Background = Caja; b.Padding = new(11, 8); _elegida = b; AutomationProperties.SetItemStatus(b, "Elegida"); }
            pestanas.Children.Add(b);
        }
        var fijar = Boton(Icono(Chincheta, 15, Suave), "Dejar abierta", _isla.Fijar);
        Vivo(() => ((Avalonia.Controls.Shapes.Path)fijar.Content!).Stroke = _isla.Fijada ? Azul : Suave);
        var cuerpo = _isla.Pestana switch
        {
            Pestana.Geepy => VerGeepy(), Pestana.Musica => VerMusica(), Pestana.Geeper => VerGeeper(), Pestana.Enfoque => VerEnfoque(),
            Pestana.Calendario => VerCalendario(), Pestana.Avisos => VerAvisos(), Pestana.Equipo => VerEquipo(), Pestana.Mascota => VerMascotas(), Pestana.Atajos => VerAtajos(),
            Pestana.Archivos => VerArchivos(), Pestana.Copiados => VerCopiados(), _ => VerAjustes(),
        };
        var todo = new DockPanel();
        var cabeza = Rejilla("*,Auto", 8, pestanas, fijar);
        DockPanel.SetDock(cabeza, Dock.Top);
        cabeza.Margin = new(0, 0, 0, 10);
        todo.Children.Add(cabeza);
        todo.Children.Add(cuerpo);
        return new Border { Padding = new(16, 10, 16, 16), Child = todo };
    }

    Border Portada(double lado, double radio)
    {
        var imagen = new Image { Stretch = Stretch.UniformToFill };
        var nota = Icono(Nota, lado * 0.45, Suave);
        Vivo(() =>
        {
            var bytes = _isla.Musica?.Portada;
            if (bytes is not null && !ReferenceEquals(bytes, _portada?.Bytes))
            {
                // Una portada rota no es motivo para quedarse sin la canción.
                try { _portada = (bytes, Bitmap.DecodeToWidth(new MemoryStream(bytes), 256)); }
                catch (Exception e) when (e is ArgumentException or InvalidOperationException or IOException) { _portada = (bytes, null); }
            }
            imagen.Source = bytes is null ? null : _portada?.Imagen;
            nota.IsVisible = imagen.Source is null;
        });
        return new Border { Width = lado, Height = lado, CornerRadius = new(radio), ClipToBounds = true, Background = Caja, VerticalAlignment = VerticalAlignment.Center, Child = new Panel { Children = { nota, imagen } } };
    }

    /// <summary>Un deslizador que no pelea con quien lo mueve: mientras se usa, no se le pisa el valor.</summary>
    Slider Deslizador(string nombre, Func<double?> leer, Func<double, Task> poner)
    {
        var s = new Slider { Maximum = 1, SmallChange = 0.05, LargeChange = 0.1, VerticalAlignment = VerticalAlignment.Center };
        // Sin el aire de fábrica arriba y abajo, que lo corre del centro en una fila baja.
        s.Resources["SliderPreContentMargin"] = s.Resources["SliderPostContentMargin"] = new GridLength(5);
        AutomationProperties.SetName(s, nombre);
        var (leyendo, vuelta, tocado) = (false, 0, DateTime.MinValue);
        s.PropertyChanged += async (_, e) =>
        {
            if (e.Property != Slider.ValueProperty || leyendo) return;
            tocado = Ahora;
            var esta = ++vuelta;
            await Task.Delay(90);
            if (esta == vuelta) await poner(s.Value);
        };
        Vivo(() =>
        {
            if (Ahora - tocado < TimeSpan.FromSeconds(1.5) || leer() is not { } v) return;
            leyendo = true;
            s.Value = v;
            leyendo = false;
        });
        return s;
    }

    Control VerMusica()
    {
        var volumen = _isla.Volumen is null ? null : Rejilla("Auto,*", 8, Icono(Parlante, 15, Suave), Deslizador("Volumen", () => _isla.Volumen?.Nivel, _sistema.PonerVolumen));
        if (_isla.Musica is null)
        {
            var donde = OperatingSystem.IsMacOS() ? "Pon algo en Spotify o en Música y contrólalo desde aquí." : "Pon algo en Spotify, YouTube o tu reproductor y contrólalo desde aquí.";
            return Vacio(Nota, "No suena nada", donde, volumen is null ? null : new Border { Width = 260, Child = volumen });
        }
        var titulo = Texto("", 15, peso: FontWeight.SemiBold);
        var artista = Texto("", 12.5, Suave);
        var (va, dura) = (Numeros("", 11.5, Suave), Numeros("", 11.5, Suave));
        var avance = Deslizador("Posición de la canción", () => _isla.Musica is { Dura: > 0 } m ? m.PosicionEn(Ahora) / m.Dura : 0,
            v => _isla.Musica is { Dura: > 0 } m ? _sistema.Mandar(Orden.Ir, v * m.Dura) : Task.CompletedTask);
        var tiempo = Rejilla("Auto,*,Auto", 8, va, avance, dura);
        var tocar = Boton(Icono(Pausa, 18), "Pausar", () => _ = _sistema.Mandar(Orden.PausarOSeguir));
        Vivo(() =>
        {
            if (_isla.Musica is not { } m) return;
            (titulo.Text, artista.Text) = (m.Titulo == "" ? m.App : m.Titulo, m.Artista == "" ? m.App : m.Artista);
            (va.Text, dura.Text, tiempo.IsVisible) = (Temporizador.Reloj(Math.Floor(m.PosicionEn(Ahora))), Temporizador.Reloj(m.Dura), m.Dura > 0);
            var nombre = m.Sonando ? "Pausar" : "Seguir";
            if (AutomationProperties.GetName(tocar) == nombre && tocar.Tag is not null) return;
            tocar.Content = Icono(m.Sonando ? Pausa : Tocar, 18);
            tocar.Tag = nombre;
            AutomationProperties.SetName(tocar, nombre);
            ToolTip.SetTip(tocar, nombre);
        });
        var botones = Fila(4, Boton(Icono(Atras, 16), "Anterior", () => _ = _sistema.Mandar(Orden.Anterior)), tocar, Boton(Icono(Adelante, 16), "Siguiente", () => _ = _sistema.Mandar(Orden.Siguiente)));
        var abajo = volumen is null ? botones : (Control)Rejilla("Auto,*", 20, botones, volumen);
        return Rejilla("Auto,*", 18, Portada(116, 14), Columna(3, titulo, artista, tiempo, abajo));
    }

    Control VerGeepy()
    {
        if (!_isla.GeeperAbierto) return Vacio(Ondas, "Geepy está descansando", "Abre Geeper y desde aquí podrás hablarle.");
        var hablar = Boton(Fila(8, Icono(Ondas, 15, Azul), Texto("Hablar", 13, peso: FontWeight.SemiBold)), "Hablar con Geepy", HablarConGeepy, soloIcono: false);
        _primero = hablar;
        var atajo = _sistema.AtajosPuestos.TryGetValue(Atajo.Hablar, out var t) ? $" También con {t}." : "";
        return Vacio(Ondas, "Habla con Geepy", $"Se abre Geeper: pulsa Enter y habla.{atajo}", hablar);
    }

    /// <summary>Geeper abre con el botón de hablar ya elegido: el micrófono sólo se enciende cuando la persona pulsa Enter.</summary>
    public void HablarConGeepy() => IrAGeeper("/?geepy=1");

    Control VerGeeper()
    {
        var abrir = Boton(Texto("Abrir Geeper", 13), "Abrir Geeper", () => IrAGeeper("/"), soloIcono: false);
        if (!_isla.GeeperAbierto) return Vacio(Video, "Geeper no está abierto", "Cuando lo abras, aquí verás cómo van tus videos.");
        if (_isla.Trabajos.Count == 0) return Vacio(Video, "Nada en marcha", "Aquí verás el avance de lo que estés creando.", abrir);
        var lista = Columna(4);
        foreach (var id in _isla.Trabajos.Select(t => t.Id))
        {
            Trabajo? Este() => _isla.Trabajos.FirstOrDefault(t => t.Id == id);
            var t = Este()!;
            var estado = Numeros("", 12, t.Fallo ? Rojo : Suave);
            var barra = Barra($"Avance de {t.Nombre}", 3);
            Vivo(() =>
            {
                if (Este() is not { } x) return;
                estado.Text = x.Estado switch { "corriendo" => Porciento(x.Progreso), "pendiente" => "En fila", "pausado" => "En pausa", "hecho" => "Listo", "cancelado" => "Detenido", _ => "No se pudo" };
                (barra.Value, barra.IsVisible) = (x.Progreso, x.Estado == "corriendo");
            });
            var fila = Boton(Columna(5, Rejilla("*,Auto", 10, Texto(t.Proyecto is null ? t.Nombre : $"{t.Proyecto} · {t.Nombre}", 13), estado), barra), $"Abrir {t.Nombre} en Geeper", () => IrAGeeper(t.Ruta), soloIcono: false);
            (fila.HorizontalAlignment, fila.HorizontalContentAlignment) = (HorizontalAlignment.Stretch, HorizontalAlignment.Stretch);
            lista.Children.Add(fila);
        }
        lista.VerticalAlignment = VerticalAlignment.Top;
        return new ScrollViewer { Content = lista };
    }

    /// <summary>Una página de Geeper («/trabajos») o una dirección completa.</summary>
    public void Seguir(string enlace)
    {
        if (!enlace.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) { IrAGeeper(enlace); return; }
        Sistema.AbrirFuera(enlace);
        _isla.Cerrar();
    }

    void IrAGeeper(string ruta)
    {
        Sistema.AbrirFuera(_isla.Ajustes.Geeper.TrimEnd('/') + ruta);
        _isla.Cerrar();
    }

    // ── Calendario ───────────────────────────────────────────────────────────

    void Cambiar(Func<Ajustes, Ajustes> como)
    {
        var a = como(_isla.Ajustes);
        a.Guardar();
        _isla.PonerAjustes(a);
    }

    Control VerCalendario()
    {
        var pegar = Boton(Texto("Pegar el enlace", 12.5, peso: FontWeight.SemiBold), "Pegar el enlace que copiaste", () => { }, soloIcono: false);
        pegar.Click += async (_, _) =>
        {
            if (TopLevel.GetTopLevel(this)?.Clipboard is not { } p) return;
            var copiado = await p.TryGetTextAsync();
            if (Nucleo.Calendario.Enlace(copiado) is not { } enlace) { ((TextBlock)pegar.Content!).Text = "Eso no es un enlace de calendario"; return; }
            _isla.Copiados.Quitar(copiado!); // es privado: no se queda en la lista
            if (!_isla.Ajustes.Calendarios.Contains(enlace)) Cambiar(a => a with { Calendarios = [.. a.Calendarios, enlace] });
            await LeerCalendarios();
        };
        if (_isla.Ajustes.Calendarios.Length == 0)
            return Vacio(Dia, "Conecta tu calendario", "En los ajustes de tu calendario copia la «Dirección secreta en formato iCal» (Outlook: publicar, enlace ICS) y vuelve.",
                Fila(8, pegar, Boton(Texto("Abrir Google", 12.5), "Abrir los ajustes de Google Calendar", () => Sistema.AbrirFuera("https://calendar.google.com/calendar/r/settings"), soloIcono: false),
                    Boton(Texto("Abrir Outlook", 12.5), "Abrir los ajustes de Outlook", () => Sistema.AbrirFuera("https://outlook.live.com/calendar/0/options/calendar/SharedCalendars"), soloIcono: false)));
        var quitar = Boton(Texto("Desconectar", 12.5, Suave), "Desconectar el calendario", () => { Cambiar(a => a with { Calendarios = [] }); _isla.PonerEventos([], Ahora); }, soloIcono: false);
        var pie = _isla.FalloCalendario ? "No se pudo leer. Revisa la conexión o el enlace." : "Se pone al día cada diez minutos.";
        if (_isla.Eventos.Count == 0) return ConPie(Vacio(Dia, _isla.FalloCalendario ? "Sin datos por ahora" : "Nada en las próximas dos semanas", "Aquí verás lo que viene y te avisaré antes de cada reunión."), pie, Fila(6, pegar, quitar));
        var lista = Columna(4);
        lista.VerticalAlignment = VerticalAlignment.Top;
        foreach (var e in _isla.Eventos)
        {
            var hora = Numeros(e.TodoElDia ? "Todo el día" : e.Inicio.ToLocalTime().ToString("t", CultureInfo.CurrentCulture), 12.5, Suave);
            hora.Width = 84;
            var cuando = Texto(DiaDe(e.Inicio.ToLocalTime().Date), 12.5, Azul);
            cuando.Width = 74;
            var fila = Rejilla("Auto,Auto,*,Auto", 8, cuando, hora, Texto(e.Titulo, 13));
            if (e.Entrar is { } enlace)
            {
                var entrar = Boton(Fila(6, Icono(Camara, 13), Texto("Entrar", 12.5)), $"Entrar a {e.Titulo}", () => Seguir(enlace), soloIcono: false);
                (entrar.Background, entrar.Padding, entrar.MinHeight) = (Borde, new(10, 4), 26);
                Grid.SetColumn(entrar, 3);
                fila.Children.Add(entrar);
            }
            lista.Children.Add(new Border { Background = Caja, CornerRadius = new(10), Padding = new(12, 4, 5, 4), MinHeight = 34, Child = fila });
        }
        return ConPie(new ScrollViewer { Content = lista }, pie, quitar);
    }

    static string DiaDe(DateTime dia) => (dia - DateTime.Today).Days switch { <= 0 => "Hoy", 1 => "Mañana", _ => dia.ToString("ddd d MMM", Es).Replace(".", "") };

    // ── Avisos de otras apps ─────────────────────────────────────────────────

    Control VerAvisos()
    {
        if (!_sistema.VeAvisos) return Vacio(Campana, "Aquí no se pueden ver", OperatingSystem.IsMacOS() ? "macOS no deja que una app lea los avisos de las demás. Los de Geeper sí salen en la isla." : "Este escritorio no deja leer los avisos de otras apps.");
        if (_isla.Avisos is not { } avisos)
            return Vacio(Campana, "Falta tu permiso", "Para verlos aquí, deja que Islote lea las notificaciones. No se guardan ni salen de tu PC.",
                Boton(Texto("Dar permiso", 13), "Dar permiso", async () => { await _sistema.PedirPermisoDeAvisos(); await LeerAvisos(); }, soloIcono: false));
        var asomar = Opcion("Asomarlos al llegar", _isla.Ajustes.AsomarAvisos, v => Cambiar(a => a with { AsomarAvisos = v }));
        if (avisos.Count == 0) return ConPie(Vacio(Campana, "Estás al día", "Los avisos de tus otras apps aparecen aquí."), asomar, new Border());
        void Quitar(string id) { _sistema.QuitarAviso(id); _isla.PonerAvisos([.. (_isla.Avisos ?? []).Where(a => a.Id != id)], Ahora); }
        var lista = Columna(4);
        lista.VerticalAlignment = VerticalAlignment.Top;
        foreach (var a in avisos)
        {
            var app = Texto(a.App, 12, Azul);
            app.Width = 96;
            var texto = Texto(string.Join(" · ", new[] { a.Titulo, string.Join(' ', a.Texto.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) }.Where(t => t != "")), 13);
            var fila = Boton(Rejilla("Auto,*,Auto", 8, app, texto, Numeros(a.Cuando.ToLocalTime().ToString("t", CultureInfo.CurrentCulture), 12, Suave)), $"{a.App}: {a.Titulo}", () =>
            {
                if (a.Destino is { } d) { Sistema.AbrirFuera(d); _isla.Cerrar(); }
                Quitar(a.Id);
            }, soloIcono: false);
            (fila.HorizontalAlignment, fila.HorizontalContentAlignment, fila.Padding) = (HorizontalAlignment.Stretch, HorizontalAlignment.Stretch, new(12, 6));
            ToolTip.SetTip(fila, a.Destino is null ? "Quitar" : "Abrir la app");
            lista.Children.Add(Rejilla("*,Auto", 2, fila, Boton(Icono(Equis, 9, Suave), "Quitar", () => Quitar(a.Id))));
        }
        return ConPie(new ScrollViewer { Content = lista }, asomar, Boton(Texto("Quitar todos", 12.5, Suave), "Quitar todos los avisos", () => { foreach (var a in avisos) _sistema.QuitarAviso(a.Id); _isla.PonerAvisos([], Ahora); }, soloIcono: false));
    }

    // ── Equipo: brillo, volumen y batería ────────────────────────────────────

    async Task LeerBrillos()
    {
        var brillos = await _sistema.LeerBrillos(soloPropia: false);
        _brillosLeidos = true;
        _isla.PonerBrillos(brillos, completa: true, Ahora);
        Actualizar();
    }

    Control VerEquipo()
    {
        if (_parte != $"a{Pestana.Equipo}") Dispatcher.UIThread.Post(() => _ = LeerBrillos()); // después de armar esta pantalla
        var filas = Columna(0);
        void Sumar(string dibujo, string nombre, Control que) { var t = Texto(nombre, 12.5); t.Width = 170; var g = Rejilla("Auto,Auto,*", 10, Icono(dibujo, 15, Suave), t, que); g.Height = 33; filas.Children.Add(g); }
        foreach (var d in _isla.Dispositivos)
        {
            var dibujo = d.Clase switch { Clase.Audifonos => Audifonos, Clase.Parlante => Parlante, Clase.Teclado => Teclado, Clase.Raton => Raton, Clase.Control => Piezas.Control, _ => Antena };
            if (d.Nivel is null) { Sumar(dibujo, d.Nombre, Texto("Conectado, no informa su batería", 12.5, Suave)); continue; }
            var barra = Barra($"Batería de {d.Nombre}", 6);
            var estado = Numeros("", 12.5, Suave);
            Vivo(() =>
            {
                if (_isla.Dispositivos.FirstOrDefault(x => x.Id == d.Id) is not { Nivel: { } n } x) return;
                (barra.Value, barra.Foreground, estado.Text) = (n, n <= 0.2 ? Rojo : Azul, x.Partes ?? Porciento(n));
            });
            Sumar(dibujo, d.Nombre, Rejilla("*,Auto", 10, barra, estado));
        }
        foreach (var b in _isla.Brillos)
        {
            var id = b.Id;
            Sumar(Sol, b.Nombre, Deslizador($"Brillo de {b.Nombre}", () => _isla.Brillos.FirstOrDefault(x => x.Id == id)?.Nivel, async v => { await _sistema.PonerBrillo(id, v); await LeerBrillos(); }));
        }
        if (_isla.Brillos.Count == 0) { var t = Texto(_brillosLeidos ? "Tus pantallas no dejan cambiar el brillo desde aquí." : "Buscando tus pantallas…", 12.5, Suave); t.Height = 32; filas.Children.Add(t); }
        if (_isla.Volumen is not null) Sumar(Parlante, "Volumen", Deslizador("Volumen", () => _isla.Volumen?.Nivel, _sistema.PonerVolumen));
        if (_isla.Bateria is not null)
        {
            var barra = Barra("Batería", 6);
            var estado = Numeros("", 12.5, Suave);
            Vivo(() =>
            {
                if (_isla.Bateria is not { } b) return;
                (barra.Value, barra.Foreground) = (b.Nivel, b.Nivel <= 0.2 && !b.Cargando ? Rojo : Azul);
                estado.Text = Porciento(b.Nivel) + (b.Cargando ? ", enchufada" : b.Queda is { } q ? $", quedan {(int)q.TotalHours} h {q.Minutes:00} min" : "");
            });
            var fila = Rejilla("*,Auto", 10, barra, estado);
            fila.Height = 32;
            Sumar(Carga, "Batería", fila);
        }
        return new ScrollViewer { Content = filas, VerticalAlignment = VerticalAlignment.Center };
    }

    // ── Mascotas ─────────────────────────────────────────────────────────────

    static readonly (Especie? E, string Nombre)[] Mascotas = [(null, "Ninguna"), (Especie.Gato, "Gato"), (Especie.Perro, "Perro"), (Especie.Lobo, "Lobo"), (Especie.Loro, "Loro"), (Especie.Conejo, "Conejo"), (Especie.Pinguino, "Pingüino")];

    Control VerMascotas()
    {
        var opciones = Fila(5);
        opciones.HorizontalAlignment = HorizontalAlignment.Center;
        foreach (var (especie, nombre) in Mascotas)
        {
            var esta = especie == _isla.Ajustes.Mascota;
            Control muestra = especie is { } e ? new VistaMascota(new(e) { Animada = true, TechoBajo = false }, 1.35, Quieta) { Width = 57, Height = 52 } : new Border { Width = 57, Height = 52, Child = Icono(Equis, 14, Suave) };
            var t = Texto(nombre, 11.5, esta ? Claro : Suave);
            t.HorizontalAlignment = HorizontalAlignment.Center;
            var b = Boton(Columna(2, muestra, t), nombre, () => Cambiar(a => a with { Mascota = especie }), soloIcono: false);
            (b.Padding, b.BorderThickness, b.BorderBrush) = (new(0, 0, 0, 5), new(1.5), esta ? Azul : Brushes.Transparent);
            if (esta) AutomationProperties.SetItemStatus(b, "Elegida");
            opciones.Children.Add(b);
        }
        return ConPie(opciones, "Vive en la isla cuando no pasa nada y a veces cruza de paseo.", Boton(Texto("Volver", 12.5), "Volver a Ajustes", () => _isla.Abrir(Pestana.Ajustes), soloIcono: false));
    }

    Control VerAtajos()
    {
        var volver = Boton(Texto("Volver", 12.5), "Volver a Ajustes", () => _isla.Abrir(Pestana.Ajustes), soloIcono: false);
        if (!_isla.Ajustes.Atajos) return Vacio(Teclado, "Los atajos están apagados", "Préndelos en Ajustes para abrir la isla desde cualquier programa.", volver);
        if (_sistema.AtajosPuestos.Count == 0) return Vacio(Teclado, "Este escritorio no deja que las apps pongan atajos", "Crea uno en la configuración de tu sistema que abra Islote: si ya está abierto, muestra la isla.", volver);
        var filas = Columna(0);
        foreach (var (cual, _, hace) in Atajos.Todos)
        {
            var fila = Rejilla("*,Auto", 10, Texto(hace, 12.5), Texto(_sistema.AtajosPuestos.GetValueOrDefault(cual) ?? "Lo usa otra app", 12.5, Suave));
            fila.Height = 21;
            filas.Children.Add(fila);
        }
        return ConPie(filas, "Funcionan desde cualquier programa.", volver);
    }

    Control VerEnfoque()
    {
        var r = _isla.Reloj;
        if (!r.Puesto)
        {
            var tiempos = Fila(8);
            foreach (var min in new[] { 5, 15, 25, 50 })
                tiempos.Children.Add(Boton(Texto($"{min} min", 14), $"Empezar {min} minutos", () => { r.Empezar(TimeSpan.FromMinutes(min), Ahora); _isla.Tocar(); }, soloIcono: false));
            return Vacio(Piezas.Reloj, "¿Cuánto te quieres concentrar?", "Te aviso aquí arriba cuando se acabe.", tiempos);
        }
        var falta = Numeros("", 44, peso: FontWeight.SemiBold);
        falta.HorizontalAlignment = HorizontalAlignment.Center;
        var barra = Barra("Tiempo pasado");
        var palabra = Texto("Pausar", 13);
        var pausar = Boton(palabra, "Pausar o seguir", () => { r.PausarOSeguir(Ahora); _isla.Tocar(); }, soloIcono: false);
        pausar.MinWidth = 86;
        Vivo(() => (falta.Text, barra.Value, palabra.Text) = (Temporizador.Reloj(r.Falta(Ahora).TotalSeconds), r.Avance(Ahora), r.EnPausa ? "Seguir" : "Pausar"));
        var botones = Fila(8, pausar, Boton(Texto("+5 min", 13), "Sumar 5 minutos", () => { r.Sumar(TimeSpan.FromMinutes(5), Ahora); _isla.Tocar(); }, soloIcono: false),
            Boton(Texto("Quitar", 13, Suave), "Quitar el temporizador", () => { r.Quitar(); _isla.Tocar(); }, soloIcono: false));
        botones.HorizontalAlignment = HorizontalAlignment.Center;
        return Columna(10, falta, barra, botones);
    }

    Control VerArchivos()
    {
        if (_isla.Bandeja.Rutas.Count == 0) return Vacio(Carpeta, "Suelta archivos aquí", "Se quedan a mano para llevarlos a otra ventana. Los originales no se mueven.");
        var lista = new WrapPanel { ItemSpacing = 6, LineSpacing = 6 };
        foreach (var ruta in _isla.Bandeja.Rutas)
        {
            var nombre = Texto(System.IO.Path.GetFileName(ruta.TrimEnd('/', '\\')), 12.5);
            nombre.MaxWidth = 130;
            var quitar = Boton(Icono(Equis, 9, Suave), "Quitar de aquí", () => { _isla.Bandeja.Quitar(ruta); _isla.Tocar(); });
            var ficha = new Border { Background = Caja, CornerRadius = new(10), Padding = new(12, 0, 0, 0), Cursor = new Cursor(StandardCursorType.Hand), Child = Fila(2, nombre, quitar) };
            ToolTip.SetTip(ficha, "Arrástralo a donde lo necesites. Doble clic para abrirlo.");
            Arrastrable(ficha, ruta);
            ficha.DoubleTapped += (_, _) => { if (System.IO.Path.Exists(ruta)) Sistema.AbrirFuera(ruta); };
            lista.Children.Add(ficha);
        }
        var vaciar = Boton(Texto("Vaciar", 12.5, Suave), "Vaciar la bandeja", () => { _isla.Bandeja.Vaciar(); _isla.Tocar(); }, soloIcono: false);
        return ConPie(new ScrollViewer { Content = lista }, "Arrástralos a donde los necesites.", vaciar);
    }

    static Control ConPie(Control cuerpo, string nota, Control boton) => ConPie(cuerpo, Texto(nota, 12, Suave), boton);
    static Control ConPie(Control cuerpo, Control nota, Control boton)
    {
        var d = new DockPanel();
        var pie = Rejilla("*,Auto", 8, nota, boton);
        pie.Margin = new(0, 6, 0, 0);
        DockPanel.SetDock(pie, Dock.Bottom);
        d.Children.Add(pie);
        d.Children.Add(cuerpo);
        return d;
    }

    void Arrastrable(Control ficha, string ruta)
    {
        PointerPressedEventArgs? inicio = null;
        ficha.PointerPressed += (_, e) => inicio = e.GetCurrentPoint(ficha).Properties.IsLeftButtonPressed ? e : null;
        ficha.PointerReleased += (_, _) => inicio = null;
        ficha.PointerMoved += async (_, e) =>
        {
            if (inicio is not { } i || Point.Distance(i.GetPosition(ficha), e.GetPosition(ficha)) < 5) return;
            inicio = null;
            if (TopLevel.GetTopLevel(this)?.StorageProvider is not { } disco) return;
            IStorageItem? archivo = Directory.Exists(ruta) ? await disco.TryGetFolderFromPathAsync(ruta) : await disco.TryGetFileFromPathAsync(ruta);
            if (archivo is null) { _isla.Bandeja.Quitar(ruta); _isla.Tocar(); return; } // ya no existe
            var datos = new DataTransfer();
            datos.Add(DataTransferItem.CreateFile(archivo));
            Arrastrando = true;
            try { await DragDrop.DoDragDropAsync(i, datos, DragDropEffects.Copy); }
            finally { Arrastrando = false; }
        };
    }

    Control VerCopiados()
    {
        if (!_isla.Ajustes.GuardarCopiados) return Vacio(Hojas, "Está apagado", "Préndelo en Ajustes si quieres tener a mano lo último que copiaste.");
        var copiados = _isla.Copiados.Lista;
        if (copiados.Count == 0) return Vacio(Hojas, "Todavía no has copiado nada", "Lo que copies aparece aquí por 24 horas. Las contraseñas de tu gestor no se guardan.");
        var lista = Columna(4);
        lista.VerticalAlignment = VerticalAlignment.Top;
        foreach (var c in copiados)
        {
            var corto = string.Join(' ', c.Texto[..Math.Min(c.Texto.Length, 200)].Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            var fila = Boton(Texto(corto, 13), "Copiar otra vez", async () =>
            {
                if (TopLevel.GetTopLevel(this)?.Clipboard is { } p) await p.SetTextAsync(c.Texto);
                _isla.Cerrar();
            }, soloIcono: false);
            AutomationProperties.SetName(fila, $"Copiar otra vez: {corto}");
            _primero ??= fila;
            (fila.HorizontalAlignment, fila.HorizontalContentAlignment, fila.Padding) = (HorizontalAlignment.Stretch, HorizontalAlignment.Left, new(12, 6));
            lista.Children.Add(Rejilla("*,Auto", 2, fila, Boton(Icono(Chincheta, 13, c.Fijo ? Azul : Suave), c.Fijo ? "Soltar" : "Guardar siempre arriba", () => { _isla.Copiados.Fijar(c); _isla.Tocar(); })));
        }
        var borrar = Boton(Texto("Borrar todo", 12.5, Suave), "Borrar todo lo copiado", () => { _isla.Copiados.Vaciar(); _isla.Tocar(); }, soloIcono: false);
        return ConPie(new ScrollViewer { Content = lista }, "Toca uno para copiarlo otra vez.", borrar);
    }

    static CheckBox Opcion(string nombre, bool puesto, Action<bool> poner)
    {
        var c = new CheckBox { Content = Texto(nombre, 12.5), IsChecked = puesto, MinHeight = 30, Padding = new(8, 0, 0, 0) };
        c.IsCheckedChanged += (_, _) => poner(c.IsChecked == true);
        return c;
    }

    Control VerAjustes()
    {
        var aj = _isla.Ajustes;
        var izquierda = Columna(0,
            Opcion("Abrir al acercar el puntero", aj.AbrirAlPasar, v => Cambiar(a => a with { AbrirAlPasar = v })),
            Opcion("Recordar lo que copio", aj.GuardarCopiados, v => Cambiar(a => a with { GuardarCopiados = v })),
            Opcion("Sólo una línea si no pasa nada", aj.EsconderEnReposo, v => Cambiar(a => a with { EsconderEnReposo = v })));
        var derecha = Columna(0,
            Opcion("Menos movimiento", aj.MenosMovimiento, v => Cambiar(a => a with { MenosMovimiento = v })),
            Opcion("Abrir al prender la PC", _sistema.ArrancaConElSistema, v => _sistema.ArrancaConElSistema = v),
            Rejilla("Auto,Auto", 8, Opcion("Atajos de teclado", aj.Atajos, v => { Cambiar(a => a with { Atajos = v }); CambiarAtajos(); }),
                Boton(Texto("Ver", 12.5), "Ver los atajos", () => _isla.Abrir(Pestana.Atajos), soloIcono: false)));
        derecha.VerticalAlignment = VerticalAlignment.Top;
        var pie = Fila(8, Boton(Texto("Mascota", 12.5), "Elegir una mascota", () => _isla.Abrir(Pestana.Mascota), soloIcono: false));
        if (Pantallas() > 1)
        {
            string Cual() => _isla.Ajustes.Pantalla < 0 ? "Pantalla principal" : $"Pantalla {_isla.Ajustes.Pantalla + 1}";
            var palabra = Texto(Cual(), 12.5);
            pie.Children.Add(Boton(palabra, "Cambiar de pantalla", () =>
            {
                Cambiar(a => a with { Pantalla = a.Pantalla + 1 >= Pantallas() ? -1 : a.Pantalla + 1 });
                palabra.Text = Cual();
            }, soloIcono: false));
        }
        pie.Children.Add(Boton(Texto("Modo privado", 12.5), "Modo privado: no mostrar nada", () => { _isla.CambiarPrivado(); _isla.Cerrar(); }, soloIcono: false));
        pie.Children.Add(Boton(Texto("Cerrar Islote", 12.5, Suave), "Cerrar Islote", Salir, soloIcono: false));
        return Columna(12, Rejilla("*,*", 8, izquierda, derecha), pie);
    }
}
