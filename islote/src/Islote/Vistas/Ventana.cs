using System.Diagnostics;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Platform;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using Islote.Nucleo;
using Islote.Plataforma;

namespace Islote.Vistas;

/// <summary>
/// La ventana pegada arriba. En reposo mide justo lo que la isla, para no tapar clics de lo que hay detrás; se agranda antes
/// de animar y vuelve a ajustarse al final.
/// </summary>
public sealed class Ventana : Window
{
    const double Aire = 16; // lo que el resorte se puede pasar
    readonly Isla _isla;
    readonly Sistema _sistema;
    readonly Resorte _ancho = new(Isla.AnchoCerrada), _alto = new(Isla.AltoCerrada), _radio = new(12);
    readonly Border _pastilla;
    readonly Intencion _intencion = new();
    readonly Stopwatch _reloj = Stopwatch.StartNew();
    readonly DispatcherTimer _vigia;
    Medida _meta;
    TimeSpan? _cuadro;
    bool _animando, _soltando;
    Point? _puntero;
    double? _fuera;
    double _noAntes, _clic = -1, _espera;

    public Vista Vista { get; }
    public nint Manija => TryGetPlatformHandle()?.Handle ?? 0;

    public Ventana(Isla isla, Sistema sistema)
    {
        (_isla, _sistema) = (isla, sistema);
        Title = "Islote";
        WindowDecorations = WindowDecorations.None;
        (CanResize, ShowInTaskbar, ShowActivated, Topmost) = (false, false, false, true);
        TransparencyLevelHint = [WindowTransparencyLevel.Transparent];
        Background = TransparencyBackgroundFallback = Brushes.Transparent;
        WindowStartupLocation = WindowStartupLocation.Manual;
        (MinWidth, MinHeight) = (1, 1);
        Vista = new(isla, sistema) { Pantallas = () => Screens.ScreenCount };
        _pastilla = new() { Background = Piezas.Fondo, BorderBrush = Piezas.Borde, BorderThickness = new(1, 0, 1, 1), ClipToBounds = true, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top, Child = Vista };
        Content = _pastilla;

        // Con las flechas se pasa de un botón a otro.
        XYFocus.SetNavigationModes(this, XYFocusNavigationModes.Enabled);
        _sistema.PrepararVentana(this);

        PointerEntered += (_, e) => Mover(e);
        PointerMoved += (_, e) => Mover(e);
        // Al hacer clic, Linux avisa que el puntero salió aunque siga encima.
        AddHandler(PointerPressedEvent, (_, _) => _clic = Ahora, RoutingStrategies.Tunnel);
        AddHandler(PointerReleasedEvent, (_, _) => _clic = Ahora, RoutingStrategies.Tunnel);
        PointerExited += (_, _) => { if (Ahora - _clic > 0.2) _puntero = null; _intencion.Olvidar(); };
        _pastilla.PointerReleased += (_, e) => { if (e.InitialPressMouseButton == MouseButton.Left) Tocar(); };
        KeyDown += (_, e) => { if (e.Key == Key.Escape) Cerrar(); };
        Deactivated += (_, _) => { if (!_isla.Fijada && !Vista.Arrastrando) Cerrar(); };
        Opened += (_, _) => Recolocar();
        Screens.Changed += (_, _) => Recolocar();

        DragDrop.SetAllowDrop(this, true);
        DragDrop.AddDragEnterHandler(this, Arrastrar);
        DragDrop.AddDragOverHandler(this, Arrastrar);
        DragDrop.AddDragLeaveHandler(this, (_, _) => { _soltando = false; _puntero = null; });
        DragDrop.AddDropHandler(this, Soltar);

        _vigia = new(TimeSpan.FromMilliseconds(50), DispatcherPriority.Background, (_, _) => Vigilar());
        _isla.Cambio += Actualizar;
        _meta = _isla.Medida;
        _ancho.Saltar(_meta.Ancho); _alto.Saltar(_meta.Alto); _radio.Saltar(_meta.Radio);
        Pintar();
        Actualizar();
    }

    double Ahora => _reloj.Elapsed.TotalSeconds;
    bool Quieta => _isla.Ajustes.MenosMovimiento || _sistema.MenosMovimiento;

    /// <summary>Lo que la isla baja para no quedar detrás de la cámara.</summary>
    double Techo => _isla.Muesca?.Alto ?? 0;

    void Recolocar()
    {
        Actualizar();
        Pintar();
        Colocar(_meta.Ancho, _meta.Alto);
    }

    void Actualizar()
    {
        var antes = _isla.Muesca;
        if (Donde is { } p) _isla.Muesca = _sistema.LeerMuesca(p.Bounds.X / p.Scaling, p.Bounds.Width / p.Scaling);
        if (antes != _isla.Muesca && !_animando) { Pintar(); Colocar(_meta.Ancho, _meta.Alto); }
        Vista.Quieta = Quieta;
        Vista.Actualizar();
        var nueva = _isla.Medida;
        if (nueva == _meta) return;
        var crece = nueva.Ancho * nueva.Alto > _meta.Ancho * _meta.Alto;
        _meta = nueva;
        if (Quieta || !IsVisible)
        {
            _ancho.Saltar(nueva.Ancho); _alto.Saltar(nueva.Alto); _radio.Saltar(nueva.Radio);
            Pintar();
            Colocar(nueva.Ancho, nueva.Alto);
            return;
        }
        var (respuesta, freno) = _isla.Modo == Modo.Compacta && !crece ? (0.30, 0.94) : _isla.Modo == Modo.Compacta ? (0.32, 0.86) : (0.36, 0.8);
        _ancho.Ir(nueva.Ancho, respuesta, freno); _alto.Ir(nueva.Alto, respuesta, freno); _radio.Ir(nueva.Radio, respuesta, freno);
        Colocar(Math.Max(_ancho.Valor, nueva.Ancho) + Aire * 2, Math.Max(_alto.Valor, nueva.Alto) + Aire);
        if (_animando) return;
        (_animando, _cuadro) = (true, null);
        RequestAnimationFrame(Cuadro);
    }

    void Cuadro(TimeSpan ahora)
    {
        var dt = _cuadro is { } antes ? (ahora - antes).TotalSeconds : 1 / 60.0;
        _cuadro = ahora;
        foreach (var r in new[] { _ancho, _alto, _radio }) r.Avanzar(dt);
        Pintar();
        if (_ancho.Quieto && _alto.Quieto && _radio.Quieto)
        {
            _animando = false;
            Colocar(_meta.Ancho, _meta.Alto);
        }
        else RequestAnimationFrame(Cuadro);
    }

    void Pintar()
    {
        (_pastilla.Width, _pastilla.Height) = (Math.Max(1, _ancho.Valor), Math.Max(1, Math.Max(0, _alto.Valor) + Techo));
        _pastilla.Padding = new(0, Techo, 0, 0);
        _pastilla.CornerRadius = new(0, 0, Math.Max(0, _radio.Valor), Math.Max(0, _radio.Valor));
    }

    Screen? Donde => _isla.Ajustes.Pantalla is var n && n >= 0 && n < Screens.ScreenCount ? Screens.All[n] : Screens.Primary ?? Screens.All.FirstOrDefault();

    void Colocar(double ancho, double alto)
    {
        if (Donde is { } q && _isla.Muesca is { } m)
        {
            // Nace en el borde de la pantalla y envuelve la cámara. Mac no coloca ventanas en medio punto, y la muesca puede
            // empezar ahí: la ventana se ensancha hasta el punto entero y la isla, centrada en ella, queda exacta.
            var centro = m.Izquierda + m.Ancho / 2;
            var izquierda = Math.Floor(centro - ancho / 2);
            (Width, Height) = ((centro - izquierda) * 2, alto + Techo);
            Position = new(q.Bounds.X + (int)Math.Round(izquierda * q.Scaling), q.Bounds.Y);
            return;
        }
        (Width, Height) = (ancho, alto + Techo);
        if (Donde is not { } p) return;
        // El área útil: así no tapa la barra de menús de Mac ni el panel de Linux.
        Position = new(p.WorkingArea.X + (int)Math.Round((p.WorkingArea.Width - ancho * p.Scaling) / 2), p.WorkingArea.Y);
    }

    bool ConTeclado => IsActive && _sistema.TieneElTeclado(Manija);
    bool Encima => _puntero is { } p && _pastilla.Bounds.Contains(p);

    void Mover(PointerEventArgs e)
    {
        var apretado = e.GetCurrentPoint(this).Properties is { IsLeftButtonPressed: true } or { IsRightButtonPressed: true };
        _puntero = e.GetPosition(this);
        if (apretado) _noAntes = Ahora + 0.3;
        _vigia.Start();
    }

    /// <summary>Mientras el puntero está cerca o la isla está abierta: decide si abrir o cerrar.</summary>
    void Vigilar()
    {
        if (_isla.Abierta)
        {
            if (Encima) _espera = 0;
            if (Encima || Ahora < _espera || ConTeclado || _isla.Fijada || Vista.Arrastrando || _soltando) { _fuera = null; return; }
            _fuera ??= Ahora;
            if (Ahora - _fuera > 0.32) Cerrar();
        }
        else if (!Encima) _vigia.Stop();
        else if (_isla.Modo == Modo.Asomo) _isla.Sostener(DateTime.UtcNow);
        else if (_isla.Ajustes.AbrirAlPasar && !_isla.Privado && Ahora > _noAntes && _puntero is { } p && _intencion.QuiereAbrir(p.X - Width / 2, p.Y, Ahora)) Abrir();
    }

    void Tocar()
    {
        if (_isla.Abierta) return;
        if (_isla.Aviso is { Enlace: { } enlace }) { Vista.Seguir(enlace); _isla.Callar(); return; }
        if (_isla.Privado) _isla.CambiarPrivado();
        Abrir(_isla.Aviso?.Abre);
    }

    public void Abrir(Pestana? cual = null, bool conTeclado = false)
    {
        _sistema.RecordarFoco(Manija);
        _fuera = null;
        _isla.Abrir(cual);
        _vigia.Start();
        if (!conTeclado) return;
        // El sistema puede no darle el teclado, y el puntero está lejos: un rato para que la persona llegue.
        _espera = Ahora + 6;
        Activate();
    }

    /// <summary>Con el atajo: abre esa pestaña, o cierra si ya se estaba viendo.</summary>
    public void Alternar(Pestana? cual)
    {
        if (_isla.Abierta && (cual is null || cual == _isla.Pestana)) { Cerrar(); return; }
        Abrir(cual, conTeclado: true);
        Vista.Enfocar();
    }

    void Cerrar()
    {
        if (!_isla.Abierta) return;
        if (ConTeclado) _sistema.DevolverFoco();
        _noAntes = Ahora + 0.5;
        _intencion.Olvidar();
        _isla.Cerrar();
    }

    void Arrastrar(object? _, DragEventArgs e)
    {
        if (Vista.Arrastrando || !e.DataTransfer.Contains(DataFormat.File)) { e.DragEffects = DragDropEffects.None; return; }
        e.DragEffects = DragDropEffects.Copy;
        _soltando = true;
        _puntero = e.GetPosition(this);
        if (!_isla.Abierta || _isla.Pestana != Pestana.Archivos) Abrir(Pestana.Archivos);
    }

    void Soltar(object? _, DragEventArgs e)
    {
        _soltando = false;
        if (Vista.Arrastrando || e.DataTransfer.TryGetFiles() is not { } archivos) return;
        var fuera = _isla.Bandeja.Dejar(archivos.Select(a => a.TryGetLocalPath()).OfType<string>());
        _isla.Tocar();
        if (fuera == 0) return;
        _isla.Cerrar();
        _isla.Asomar(new($"No entraron {fuera}", $"La bandeja guarda hasta {Bandeja.Tope} archivos.", Error: true), DateTime.UtcNow);
    }
}
