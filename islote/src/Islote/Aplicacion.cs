using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Input.Platform;
using Avalonia.Media;
using Avalonia.Platform;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using Avalonia.Threading;
using Islote.Nucleo;
using Islote.Plataforma;
using Islote.Vistas;

namespace Islote;

public sealed class Aplicacion : Application
{
    static readonly HttpClient Red = new() { Timeout = TimeSpan.FromSeconds(3), MaxResponseContentBufferSize = 4 << 20 };
    static readonly HttpClient RedLenta = new() { Timeout = TimeSpan.FromSeconds(25), MaxResponseContentBufferSize = 24 << 20 };
    readonly Isla _isla = new();
    Sistema _sistema = null!;
    Ventana _ventana = null!;
    bool _escondida;
    PosixSignalRegistration? _cierre;
    Recado? _recado;
    readonly Dictionary<Atajo, NativeMenuItem> _delMenu = [];

    public override void Initialize()
    {
        RequestedThemeVariant = ThemeVariant.Dark;
        Styles.Add(new FluentTheme { Palettes = { [ThemeVariant.Dark] = new ColorPaletteResources { Accent = Color.Parse("#7DB3FF") } } });
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime app)
        {
            app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
            var primeraVez = !Directory.Exists(Ajustes.Carpeta) || !File.Exists(Path.Combine(Ajustes.Carpeta, "ajustes.json"));
            _isla.PonerAjustes(Ajustes.Leer());
            _sistema = Sistema.Actual();
            _ventana = new(_isla, _sistema);
            _ventana.Vista.Salir = () => app.Shutdown();
            _ventana.Vista.LeerCalendarios = MirarCalendarios;
            _ventana.Vista.LeerAvisos = MirarAvisos;
            _ventana.Vista.CambiarAtajos = PonerAtajos;
            app.Exit += (_, _) => { _recado?.Dispose(); _sistema.QuitarAtajos(); _sistema.Dispose(); };
            // Al cerrar la sesión, Linux y Mac mandan esta señal; .NET ya no la convierte en un cierre normal.
            if (!OperatingSystem.IsWindows()) _cierre = PosixSignalRegistration.Create(PosixSignal.SIGTERM, s => { s.Cancel = true; Dispatcher.UIThread.Post(() => app.Shutdown()); });
            PonerIcono(() => app.Shutdown());
            _ventana.Show();
            PonerAtajos();
            _recado = new(que => Dispatcher.UIThread.Post(() => { if (que == Recado.Cerrar) app.Shutdown(); else Mostrar(); }));
            if (app.Args?.Contains(Recado.Mostrar) == true) Dispatcher.UIThread.Post(Mostrar, DispatcherPriority.Background);
            if (primeraVez)
            {
                _isla.Ajustes.Guardar();
                _isla.Asomar(new("Islote vive aquí arriba", "Acerca el puntero para abrirlo."), DateTime.UtcNow);
            }
            Repetir(() => TimeSpan.FromSeconds(1), Segundo);
            Repetir(() => _sistema.Ritmo, async () => _isla.PonerMusica(await _sistema.LeerMusica(_isla.Musica), DateTime.UtcNow));
            Repetir(() => _sistema.RitmoDeVolumen, async () => _isla.PonerVolumen(await _sistema.LeerVolumen(), DateTime.UtcNow));
            Repetir(() => _sistema.RitmoDeVolumen * 2, async () => _isla.PonerBrillos(await _sistema.LeerBrillos(soloPropia: true), completa: false, DateTime.UtcNow));
            Repetir(() => TimeSpan.FromSeconds(OperatingSystem.IsMacOS() ? 30 : 5), async () => _isla.PonerBateria(await _sistema.LeerBateria(), DateTime.UtcNow));
            Repetir(() => _sistema.RitmoDeDispositivos, async () => _isla.PonerDispositivos(await _sistema.LeerDispositivos(), DateTime.UtcNow));
            if (_sistema.VeAvisos) Repetir(() => TimeSpan.FromSeconds(2), MirarAvisos);
            Repetir(() => TimeSpan.FromMinutes(_isla.FalloCalendario ? 2 : 10), MirarCalendarios);
            Repetir(() => TimeSpan.FromSeconds(15), async () => _ventana.Vista.SinUsar = _isla.Ajustes.Mascota is null ? 0 : await _sistema.SinUsar());
            Repetir(() => TimeSpan.FromSeconds(Random.Shared.Next(60, 110)), Pasear);
            Repetir(() => TimeSpan.FromSeconds(_isla.GeeperAbierto ? 2 : 10), MirarGeeper);
            Repetir(() => _sistema.VueltaDelPortapapeles is null ? TimeSpan.FromSeconds(1.5) : TimeSpan.FromSeconds(0.4), MirarCopiados);
        }
        base.OnFrameworkInitializationCompleted();
    }

    /// <summary>La persona lo pidió: se muestra aunque haya algo a pantalla completa. Al cerrarla se vuelve a esconder.</summary>
    void Aparecer()
    {
        if (!_escondida) return;
        _escondida = false;
        _ventana.Show();
    }

    void Mostrar() { Aparecer(); _ventana.Abrir(conTeclado: true); }

    void PonerAtajos()
    {
        if (_isla.Ajustes.Atajos) _sistema.PonerAtajos(_ventana.Manija, a => Dispatcher.UIThread.Post(() => Hacer(a)));
        else _sistema.QuitarAtajos();
        foreach (var (cual, o) in _delMenu) o.Header = $"{o.CommandParameter}" + (_sistema.AtajosPuestos.TryGetValue(cual, out var t) ? $"  ({t})" : "");
    }

    void Hacer(Atajo cual)
    {
        if (cual == Atajo.Privado) { _isla.CambiarPrivado(); if (_isla.Privado) _isla.Cerrar(); return; }
        if (cual == Atajo.Hablar) { _ventana.Vista.HablarConGeepy(); return; }
        Aparecer();
        _ventana.Alternar(cual switch { Atajo.Copiados => Pestana.Copiados, Atajo.Enfoque => Pestana.Enfoque, Atajo.Geeper => Pestana.Geeper, _ => null });
    }

    void PonerIcono(Action salir)
    {
        NativeMenuItem Opcion(string nombre, Action hacer) { var o = new NativeMenuItem(nombre); o.Click += (_, _) => hacer(); return o; }
        var menu = new NativeMenu();
        // El nombre queda en CommandParameter: el atajo se le suma y se le quita.
        NativeMenuItem ConAtajo(Atajo cual, string nombre, Action hacer) { var o = _delMenu[cual] = Opcion(nombre, hacer); o.CommandParameter = nombre; return o; }
        menu.Add(ConAtajo(Atajo.Mostrar, "Abrir", Mostrar));
        menu.Add(ConAtajo(Atajo.Hablar, "Hablar con Geepy", _ventana.Vista.HablarConGeepy));
        menu.Add(ConAtajo(Atajo.Privado, "Modo privado", _isla.CambiarPrivado));
        menu.Add(Opcion("Ajustes", () => _ventana.Abrir(Pestana.Ajustes, conTeclado: true)));
        menu.Add(new NativeMenuItemSeparator());
        menu.Add(Opcion("Cerrar Islote", salir));
        var icono = new TrayIcon { Icon = new(AssetLoader.Open(new Uri("avares://Islote/Recursos/islote.png"))), ToolTipText = "Islote", Menu = menu };
        icono.Clicked += (_, _) => Mostrar();
        TrayIcon.SetIcons(this, [icono]);
    }

    /// <summary>Repite algo mientras la app viva. Un fallo se anota y no detiene lo demás.</summary>
    static async void Repetir(Func<TimeSpan> cada, Func<Task> que)
    {
        var fallos = 0;
        while (true)
        {
            try { await que(); fallos = 0; }
            catch (Exception e)
            {
                if (fallos == 0) Program.Anotar(e);
                fallos = Math.Min(fallos + 1, 6);
            }
            await Task.Delay(cada() * (1 << fallos));
        }
    }

    async Task Segundo()
    {
        _isla.Tic(DateTime.UtcNow);
        _sistema.RecordarFoco(_ventana.Manija);
        var tapar = await _sistema.PantallaCompleta(_ventana.Manija);
        if (tapar == _escondida || tapar && _isla.Abierta) return;
        _escondida = tapar;
        if (tapar) _ventana.Hide(); else _ventana.Show();
    }

    async Task MirarGeeper()
    {
        try { _isla.PonerTrabajos(Geeper.Leer(await Red.GetStringAsync(_isla.Ajustes.Geeper.TrimEnd('/') + "/api/trabajos/activos")), DateTime.UtcNow); }
        // Cerrado, arrancando, o en ese puerto contesta otro programa.
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException) { _isla.PonerTrabajos(null, DateTime.UtcNow); }
    }

    async Task MirarAvisos() => _isla.PonerAvisos(await _sistema.LeerAvisos(), DateTime.UtcNow);

    async Task MirarCalendarios()
    {
        var enlaces = _isla.Ajustes.Calendarios;
        if (enlaces.Length == 0) return;
        try
        {
            var textos = await Task.WhenAll(enlaces.Select(e => RedLenta.GetStringAsync(e)));
            var ahora = DateTime.UtcNow;
            var eventos = await Task.Run(() => textos.SelectMany(t => Calendario.Leer(t, ahora, TimeZoneInfo.Local)).DistinctBy(e => e.Clave).OrderBy(e => e.Inicio).Take(Calendario.Tope).ToList());
            if (ReferenceEquals(enlaces, _isla.Ajustes.Calendarios)) _isla.PonerEventos(eventos, ahora); // no se desconectó mientras tanto
        }
        // El enlace es privado: no se anota en el registro. Un archivo raro tampoco tumba la isla.
        catch (Exception) { _isla.PonerEventos(null, DateTime.UtcNow); }
    }

    /// <summary>De vez en cuando la mascota cruza por debajo de lo que se está mostrando.</summary>
    Task Pasear()
    {
        if (_isla.Ajustes.Mascota is not null && !_escondida && !_ventana.Vista.Quieta && _ventana.Vista.SinUsar < 60 && _isla.Modo == Modo.Compacta && _isla.Que is (Que.Trabajo or Que.Reloj or Que.Musica or Que.Archivos))
            _isla.Pasear(true);
        return Task.CompletedTask;
    }

    long? _vuelta;
    string? _ultimo;
    bool _empezo;

    async Task MirarCopiados()
    {
        var vuelta = _sistema.VueltaDelPortapapeles;
        if (vuelta is not null && vuelta == _vuelta) return;
        // Lo que ya estaba copiado antes de abrir Islote no se toma.
        var primera = !_empezo;
        (_empezo, _vuelta) = (true, vuelta);
        if (!_isla.Ajustes.GuardarCopiados || _isla.Privado || _ventana.Clipboard is not { } p || primera && vuelta is not null) { _ultimo = null; return; }
        var formatos = await p.GetDataFormatsAsync();
        var texto = _sistema.CopiaPrivada(formatos.Select(f => f.Identifier)) ? null : await p.TryGetTextAsync();
        if (texto is null || texto == _ultimo) return;
        _ultimo = texto;
        if (!primera && _isla.Copiados.Sumar(texto, DateTime.UtcNow)) _isla.Tocar();
    }
}
