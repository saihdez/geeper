#if !WINDOWS
using System.Globalization;
using System.Runtime.InteropServices;
using Islote.Nucleo;

namespace Islote.Plataforma;

/// <summary>
/// Música y Spotify por AppleScript, que es la vía permitida: la primera vez macOS pide permiso. Los navegadores no se ven,
/// porque Apple sólo da eso por una vía privada.
/// </summary>
public sealed partial class Mac : Sistema
{
    const string Separador = "\u001f";
    string? _app;

    static Task<string?> Script(string s) => Correr("osascript", "-e", s);

    // `is running` no abre la app: sólo se le pregunta a la que ya está abierta.
    static string Pregunta(string app, string portada, string divisor) => $$"""
        if application "{{app}}" is running then
          tell application "{{app}}"
            if player state is playing or player state is paused then
              set t to current track
              set d to (character id 31)
              set r to "{{app}}" & d & (name of t) & d & (artist of t) & d & (player state as text) & d & ((player position * 1000) as integer) & d & (((duration of t) {{divisor}}) as integer) & d & {{portada}}
              if player state is playing then return r
              if pausada is "" then set pausada to r
            end if
          end tell
        end if

        """;
    static readonly string Todas = "set pausada to \"\"\n" + Pregunta("Spotify", "(artwork url of t)", "* 1") + Pregunta("Music", "\"\"", "* 1000") + "return pausada";

    public override async Task<Musica?> LeerMusica(Musica? anterior)
    {
        if (await Script(Todas) is not { } s || Interpretar(s, DateTime.UtcNow) is not { } leida) { _app = null; return null; }
        _app = leida.M.App;
        return leida.M with { Portada = leida.M.Clave == anterior?.Clave && anterior.Portada is not null ? anterior.Portada : await Portada(leida.Portada) };
    }

    public static (Musica M, string? Portada)? Interpretar(string s, DateTime ahora)
    {
        var c = s.TrimEnd('\n').Split(Separador);
        if (c.Length != 7) return null;
        double Mil(string v) => double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n / 1000 : 0;
        return (new(c[0], c[1], c[2], c[3] == "playing", Mil(c[4]), Mil(c[5]), ahora), c[6]);
    }

    public override Task Mandar(Orden orden, double segundos = 0) => _app is null ? Task.CompletedTask : Script($"tell application \"{_app}\" to " + orden switch
    {
        Orden.PausarOSeguir => "playpause",
        Orden.Siguiente => "next track",
        Orden.Anterior => "previous track",
        _ => $"set player position to {segundos.ToString("0", CultureInfo.InvariantCulture)}",
    });

    public override async Task<Volumen?> LeerVolumen() =>
        await Script("set v to get volume settings\nreturn (output volume of v as text) & \" \" & (output muted of v as text)") is { } s && DeVolumen(s) is { } v ? v : null;

    /// <summary>«40 false»; una salida sin control de volumen (HDMI) dice «missing value».</summary>
    public static Volumen? DeVolumen(string s) => s.Trim().Split(' ') is [var n, var mudo] && int.TryParse(n, out var nivel) ? new(nivel / 100.0, mudo == "true") : null;

    public override Task PonerVolumen(double nivel) => Script($"set volume output volume {(int)Math.Round(Math.Clamp(nivel, 0, 1) * 100)}");

    [LibraryImport("/usr/lib/libobjc.A.dylib", StringMarshalling = StringMarshalling.Utf8)] private static partial nint objc_getClass(string nombre);
    [LibraryImport("/usr/lib/libobjc.A.dylib", StringMarshalling = StringMarshalling.Utf8)] private static partial nint sel_registerName(string nombre);
    [LibraryImport("/usr/lib/libobjc.A.dylib", EntryPoint = "objc_msgSend")] private static partial nint Pedir(nint a, nint que);
    [LibraryImport("/usr/lib/libobjc.A.dylib", EntryPoint = "objc_msgSend")] private static partial void Poner(nint a, nint que, nint valor);

    public override long? VueltaDelPortapapeles => Pedir(Pedir(objc_getClass("NSPasteboard"), sel_registerName("generalPasteboard")), sel_registerName("changeCount"));

    /// <summary>Por encima de la barra de menús, y quieta al cambiar de escritorio.</summary>
    public override void PrepararVentana(Avalonia.Controls.Window v) => v.Opened += (_, _) =>
    {
        if (v.TryGetPlatformHandle()?.Handle is not { } ventana) return;
        Poner(ventana, sel_registerName("setLevel:"), 25);
        Poner(ventana, sel_registerName("setCollectionBehavior:"), 1 | 16);
    };

    [StructLayout(LayoutKind.Sequential)] struct Cuatro { public double A, B, C, D; }
    [LibraryImport("/usr/lib/libobjc.A.dylib", EntryPoint = "objc_msgSend")] private static partial Cuatro PedirCuatro(nint a, nint que);
    [LibraryImport("/usr/lib/libobjc.A.dylib", EntryPoint = "objc_msgSend")] private static partial nint PedirEn(nint a, nint que, nint cual);

    /// <summary>Apple dice qué queda libre a cada lado de la cámara; la muesca es lo de en medio.</summary>
    public override Muesca? LeerMuesca(double x, double ancho)
    {
        // Ninguna Mac con Intel tiene muesca, y ahí estos datos se piden de otra forma.
        if (RuntimeInformation.ProcessArchitecture != Architecture.Arm64) return null;
        var pantallas = Pedir(objc_getClass("NSScreen"), sel_registerName("screens"));
        for (nint i = 0, n = Pedir(pantallas, sel_registerName("count")); i < n; i++)
        {
            var p = PedirEn(pantallas, sel_registerName("objectAtIndex:"), i);
            var marco = PedirCuatro(p, sel_registerName("frame"));
            if (Math.Abs(marco.A - x) > 1 || Math.Abs(marco.C - ancho) > 1) continue;
            var alto = PedirCuatro(p, sel_registerName("safeAreaInsets")).A;
            var (izquierda, derecha) = (PedirCuatro(p, sel_registerName("auxiliaryTopLeftArea")), PedirCuatro(p, sel_registerName("auxiliaryTopRightArea")));
            return DeLados(alto, izquierda.C, derecha.A - marco.A);
        }
        return null;
    }

    public static Muesca? DeLados(double alto, double finIzquierda, double inicioDerecha) =>
        alto > 0 && finIzquierda > 0 && inicioDerecha > finIzquierda ? new(finIzquierda, inicioDerecha - finIzquierda, alto) : null;

    // Apple no publica cómo cambiar el brillo. Esto lo usan muchas apps, pero si un día desaparece, el brillo sólo deja de salir.
    delegate int LeerNivel(uint pantalla, out float nivel);
    delegate int PonerNivel(uint pantalla, float nivel);
    [LibraryImport("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")] private static partial uint CGMainDisplayID();
    [LibraryImport("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")] private static partial double CGEventSourceSecondsSinceLastEventType(int estado, uint tipo);
    static readonly nint Pantallas = NativeLibrary.TryLoad("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", out var l) ? l : 0;
    static T? Funcion<T>(string nombre) where T : Delegate => Pantallas != 0 && NativeLibrary.TryGetExport(Pantallas, nombre, out var f) ? Marshal.GetDelegateForFunctionPointer<T>(f) : null;

    public override Task<IReadOnlyList<Brillo>> LeerBrillos(bool soloPropia) => Task.FromResult<IReadOnlyList<Brillo>>(
        Funcion<LeerNivel>("DisplayServicesGetBrightness") is { } leer && leer(CGMainDisplayID(), out var n) == 0 ? [new("mac", "Esta pantalla", n, true)] : []);
    public override Task PonerBrillo(string id, double nivel) { Funcion<PonerNivel>("DisplayServicesSetBrightness")?.Invoke(CGMainDisplayID(), (float)Math.Clamp(nivel, 0, 1)); return Task.CompletedTask; }

    public override async Task<Bateria?> LeerBateria() => await Correr("pmset", "-g", "batt") is { } s ? DePmset(s) : null;

    /// <summary>«Now drawing from 'Battery Power'» y «-InternalBattery-0 (id=1) 82%; discharging; 4:12 remaining».</summary>
    public static Bateria? DePmset(string s)
    {
        if (Carga().Match(s) is not { Success: true } m) return null;
        var enchufada = s.Contains("'AC Power'");
        return new(int.Parse(m.Groups[1].Value) / 100.0, enchufada, !enchufada && Queda().Match(s) is { Success: true } q ? new TimeSpan(int.Parse(q.Groups[1].Value), int.Parse(q.Groups[2].Value), 0) : null);
    }
    [System.Text.RegularExpressions.GeneratedRegex(@"InternalBattery.*?(\d+)%")] private static partial System.Text.RegularExpressions.Regex Carga();
    [System.Text.RegularExpressions.GeneratedRegex(@"(\d+):(\d\d) remaining")] private static partial System.Text.RegularExpressions.Regex Queda();

    public override TimeSpan RitmoDeDispositivos => TimeSpan.FromSeconds(30);

    public override async Task<IReadOnlyList<Dispositivo>> LeerDispositivos() => await Correr("system_profiler", "SPBluetoothDataType", "-json") is { } s ? DePerfil(s) : [];

    /// <summary>«device_connected»: [{ "AirPods de Ana": { "device_batteryLevelLeft": "82%", "device_minorType": "Headphones" } }].</summary>
    public static IReadOnlyList<Dispositivo> DePerfil(string json)
    {
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        var lista = new List<Dispositivo>();
        foreach (var antena in doc.RootElement.GetProperty("SPBluetoothDataType").EnumerateArray())
        {
            if (!antena.TryGetProperty("device_connected", out var conectados)) continue;
            foreach (var d in conectados.EnumerateArray().SelectMany(x => x.EnumerateObject()))
            {
                string? Dato(string campo) => d.Value.TryGetProperty(campo, out var v) ? v.GetString() : null;
                double? Nivel(string parte) => double.TryParse(Dato("device_batteryLevel" + parte)?.TrimEnd('%'), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n / 100 : null;
                var (izq, der, estuche) = (Nivel("Left"), Nivel("Right"), Nivel("Case"));
                var partes = new[] { ("izq.", izq), ("der.", der), ("estuche", estuche) }.Where(p => p.Item2 is not null).Select(p => $"{p.Item1} {Math.Round(p.Item2!.Value * 100)} %").ToList();
                var clase = Dato("device_minorType") switch { "Headphones" or "Headset" => Clase.Audifonos, "Speaker" => Clase.Parlante, "Keyboard" => Clase.Teclado, "Mouse" or "Trackpad" => Clase.Raton, "Gamepad" or "Joystick" => Clase.Control, _ => Dispositivo.QueEs(d.Name, []) };
                lista.Add(new(Dato("device_address") ?? d.Name, d.Name, clase, new[] { Nivel("Main"), izq, der }.Min(), partes.Count > 0 ? string.Join(", ", partes) : null));
            }
        }
        return lista;
    }

    // Atajos (Carbon): sigue siendo la vía de Apple que no pide permisos.
    const string Carbon = "/System/Library/Frameworks/Carbon.framework/Carbon";
    [StructLayout(LayoutKind.Sequential)] struct TipoDeEvento { public uint Clase, Cual; }
    [StructLayout(LayoutKind.Sequential)] struct IdDeAtajo { public uint Firma, Numero; }
    [LibraryImport(Carbon)] private static partial nint GetApplicationEventTarget();
    [LibraryImport(Carbon)] private static partial int InstallEventHandler(nint destino, nint quien, nuint cuantos, in TipoDeEvento tipo, nint dato, out nint puesto);
    [LibraryImport(Carbon)] private static partial int RegisterEventHotKey(uint tecla, uint con, IdDeAtajo id, nint destino, uint opciones, out nint puesto);
    [LibraryImport(Carbon)] private static partial int UnregisterEventHotKey(nint puesto);
    [LibraryImport(Carbon)] private static partial int GetEventParameter(nint evento, uint nombre, uint tipo, nint tipoReal, nuint largo, nint largoReal, out IdDeAtajo id);

    static Mac? s_yo;
    static nint s_oyente;
    readonly List<nint> _atajos = [];

    [UnmanagedCallersOnly]
    static int Tocado(nint siguiente, nint evento, nint dato)
    {
        if (GetEventParameter(evento, 0x2D2D2D2D, 0x686B6964, 0, 8, 0, out var id) == 0) s_yo?.AlTocarAtajo((Atajo)(int)id.Numero); // '----' y 'hkid'
        return 0;
    }

    protected override unsafe bool EmpezarAtajos(nint ventana)
    {
        s_yo = this;
        var apretar = new TipoDeEvento { Clase = 0x6B657962, Cual = 5 }; // 'keyb', tecla de atajo apretada
        return s_oyente != 0 || InstallEventHandler(GetApplicationEventTarget(), (nint)(delegate* unmanaged<nint, nint, nint, int>)&Tocado, 1, apretar, 0, out s_oyente) == 0;
    }

    /// <summary>El número que Mac le da a cada tecla. Toda tecla de `Atajos.Todos` necesita el suyo.</summary>
    public static uint Codigo(char tecla) => tecla switch { ' ' => 49, 'V' => 9, 'F' => 3, 'G' => 5, 'H' => 4, 'P' => 35, _ => throw new ArgumentOutOfRangeException(nameof(tecla)) };

    protected override bool PonerAtajo(int id, char tecla, bool mayus)
    {
        if (RegisterEventHotKey(Codigo(tecla), 0x1800u | (mayus ? 0x200u : 0), new() { Firma = 0x49534C54, Numero = (uint)id }, GetApplicationEventTarget(), 0, out var puesto) != 0) return false;
        _atajos.Add(puesto);
        return true;
    }

    protected override void SoltarAtajos() { foreach (var a in _atajos) UnregisterEventHotKey(a); _atajos.Clear(); }

    public override Task<double> SinUsar() => Task.FromResult(CGEventSourceSecondsSinceLastEventType(0, uint.MaxValue));

    static string Agente => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "LaunchAgents", "com.dimerso.islote.plist");
    public override bool ArrancaConElSistema
    {
        get => File.Exists(Agente);
        set
        {
            if (!value) { File.Delete(Agente); return; }
            Directory.CreateDirectory(Path.GetDirectoryName(Agente)!);
            File.WriteAllText(Agente, $"""
                <?xml version="1.0" encoding="UTF-8"?>
                <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
                <plist version="1.0"><dict>
                  <key>Label</key><string>com.dimerso.islote</string>
                  <key>ProgramArguments</key><array><string>{System.Security.SecurityElement.Escape(Programa)}</string></array>
                  <key>RunAtLoad</key><true/>
                </dict></plist>
                """);
        }
    }
}
#endif
