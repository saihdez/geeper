#if !WINDOWS
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Islote.Nucleo;

namespace Islote.Plataforma;

/// <summary>MPRIS (lo hablan Spotify, Firefox, Chrome, VLC…), PipeWire o PulseAudio, y X11.</summary>
public sealed partial class Linux : Sistema
{
    const string Ruta = "/org/mpris/MediaPlayer2", Reproductor = "org.mpris.MediaPlayer2.Player";
    string? _actual, _pista;

    static Task<string?> Bus(params string[] a) => Correr("busctl", ["--user", "--json=short", .. a]);

    public override async Task<Musica?> LeerMusica(Musica? anterior)
    {
        if (await Bus("list") is not { } lista) return null;
        (string Bus, Musica M, string? Portada, string? Pista)? elegida = null;
        foreach (var bus in Reproductores(lista))
        {
            if (await Bus("call", bus, Ruta, "org.freedesktop.DBus.Properties", "GetAll", "s", Reproductor) is not { } json) continue;
            if (Interpretar(bus, json, DateTime.UtcNow) is not { } leida) continue;
            // El que suena gana; si ninguno suena, el último que se usó.
            if (elegida is null || leida.M.Sonando && !elegida.Value.M.Sonando || !elegida.Value.M.Sonando && bus == _actual) elegida = (bus, leida.M, leida.Portada, leida.Pista);
        }
        (_actual, _pista) = (elegida?.Bus, elegida?.Pista);
        if (elegida is not { } e) return null;
        return e.M with { Portada = e.M.Clave == anterior?.Clave && anterior.Portada is not null ? anterior.Portada : await Portada(e.Portada) };
    }

    public static IReadOnlyList<string> Reproductores(string json)
    {
        using var doc = JsonDocument.Parse(json);
        return [.. doc.RootElement.EnumerateArray().Select(x => x.GetProperty("name").GetString()!).Where(n => n.StartsWith("org.mpris.MediaPlayer2.") && !n.EndsWith(".playerctld"))];
    }

    /// <summary>Lo que contesta GetAll, en el JSON de busctl: cada valor viene como {"type":…,"data":…}.</summary>
    public static (Musica M, string? Portada, string? Pista)? Interpretar(string bus, string json, DateTime ahora)
    {
        using var doc = JsonDocument.Parse(json);
        var p = doc.RootElement.GetProperty("data")[0];
        JsonElement? Dato(JsonElement de, string campo) => de.TryGetProperty(campo, out var v) ? v.GetProperty("data") : null;
        var estado = Dato(p, "PlaybackStatus")?.GetString();
        if (estado is not ("Playing" or "Paused") || Dato(p, "Metadata") is not { } meta) return null;
        string? Texto(string campo) => Dato(meta, campo) is { } v ? v.ValueKind == JsonValueKind.Array ? string.Join(", ", v.EnumerateArray().Select(x => x.GetString())) : v.ToString() : null;
        double Segundos(JsonElement? v) => v is { ValueKind: JsonValueKind.Number } n ? n.GetDouble() / 1e6 : 0;
        var app = bus["org.mpris.MediaPlayer2.".Length..].Split('.')[0];
        return (new(char.ToUpper(app[0]) + app[1..], Texto("xesam:title") ?? "", Texto("xesam:artist") ?? "", estado == "Playing",
            Segundos(Dato(p, "Position")), Segundos(Dato(meta, "mpris:length")), ahora), Texto("mpris:artUrl"), Texto("mpris:trackid"));
    }

    public override Task Mandar(Orden orden, double segundos = 0) => _actual is not { } bus ? Task.CompletedTask : orden switch
    {
        Orden.PausarOSeguir => Bus("call", bus, Ruta, Reproductor, "PlayPause"),
        Orden.Siguiente => Bus("call", bus, Ruta, Reproductor, "Next"),
        Orden.Anterior => Bus("call", bus, Ruta, Reproductor, "Previous"),
        _ => _pista is null ? Task.CompletedTask : Bus("call", bus, Ruta, Reproductor, "SetPosition", "ox", _pista, ((long)(segundos * 1e6)).ToString(CultureInfo.InvariantCulture)),
    };

    public override async Task<Volumen?> LeerVolumen()
    {
        if (await Correr("wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@") is { } w) return DeWpctl(w);
        return await Correr("pactl", "get-sink-volume", "@DEFAULT_SINK@") is { } v ? DePactl(v, await Correr("pactl", "get-sink-mute", "@DEFAULT_SINK@") ?? "") : null;
    }

    public static Volumen? DeWpctl(string s) => Decimal().Match(s) is { Success: true } m ? new(double.Parse(m.Value, CultureInfo.InvariantCulture), s.Contains("MUTED")) : null;
    // `yes`, `sí`…: con otro idioma cambia, pero «no» se escribe igual en los que traduce de forma corriente.
    public static Volumen? DePactl(string v, string mudo) => Porciento().Match(v) is { Success: true } m ? new(int.Parse(m.Groups[1].Value) / 100.0, mudo.Contains(':') && !mudo.TrimEnd().EndsWith("no")) : null;
    [GeneratedRegex(@"\d+\.\d+")] private static partial Regex Decimal();
    [GeneratedRegex(@"(\d+)%")] private static partial Regex Porciento();

    public override async Task PonerVolumen(double nivel)
    {
        var n = Math.Clamp(nivel, 0, 1);
        if (await Correr("wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", n.ToString("0.00", CultureInfo.InvariantCulture)) is null)
            await Correr("pactl", "set-sink-volume", "@DEFAULT_SINK@", $"{Math.Round(n * 100)}%");
    }

    public override async Task<bool> PantallaCompleta(nint ventana)
    {
        if (await Correr("xprop", "-root", "_NET_ACTIVE_WINDOW") is not { } raiz || Ventana().Match(raiz) is not { Success: true } v || v.Value == "0x0") return false;
        return (await Correr("xprop", "-id", v.Value, "_NET_WM_STATE"))?.Contains("_NET_WM_STATE_FULLSCREEN") ?? false;
    }
    [GeneratedRegex("0x[0-9a-f]+")] private static partial Regex Ventana();

    const string Luces = "/sys/class/backlight", Energia = "/sys/class/power_supply";
    static string? Dato(string carpeta, string nombre)
    {
        try { return File.ReadAllText(Path.Combine(carpeta, nombre)).Trim(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }
    static string[] Carpetas(string de) => Directory.Exists(de) ? Directory.GetDirectories(de) : [];

    public override async Task<IReadOnlyList<Brillo>> LeerBrillos(bool soloPropia)
    {
        var lista = new List<Brillo>();
        foreach (var c in Carpetas(Luces).Take(1))
            if (double.TryParse(Dato(c, "brightness"), out var v) && double.TryParse(Dato(c, "max_brightness"), out var max) && max > 0) lista.Add(new(Path.GetFileName(c), "Esta pantalla", v / max, true));
        // Los monitores, sólo si está instalado ddcutil.
        if (!soloPropia && await Correr("ddcutil", "detect", "--brief") is { } hay)
            foreach (Match m in Monitor().Matches(hay))
                if (await Correr("ddcutil", "getvcp", "10", "--brief", "--display", m.Groups[1].Value) is { } r && DeDdcutil(r) is { } nivel) lista.Add(new("ddc:" + m.Groups[1].Value, $"Monitor {m.Groups[1].Value}", nivel, false));
        return lista;
    }

    /// <summary>«VCP 10 C 50 100»: el actual y el máximo.</summary>
    public static double? DeDdcutil(string s) => s.Trim().Split(' ') is ["VCP", "10", "C", var v, var max] && double.TryParse(v, out var a) && double.TryParse(max, out var b) && b > 0 ? a / b : null;
    [GeneratedRegex(@"^Display (\d+)", RegexOptions.Multiline)] private static partial Regex Monitor();

    public override async Task PonerBrillo(string id, double nivel)
    {
        nivel = Math.Clamp(nivel, 0, 1);
        if (id.StartsWith("ddc:")) await Correr("ddcutil", "setvcp", "10", $"{Math.Round(nivel * 100)}", "--display", id[4..]);
        else if (double.TryParse(Dato(Path.Combine(Luces, id), "max_brightness"), out var max))
            await Correr("busctl", "call", "org.freedesktop.login1", "/org/freedesktop/login1/session/auto", "org.freedesktop.login1.Session", "SetBrightness", "ssu", "backlight", id, $"{Math.Max(1, Math.Round(nivel * max))}");
    }

    public override Task<Bateria?> LeerBateria() => Task.FromResult(DeCarpeta(Energia));

    /// <summary>La batería de la laptop; la de un ratón o unos audífonos dice «Device» y no cuenta.</summary>
    public static Bateria? DeCarpeta(string energia)
    {
        foreach (var c in Carpetas(energia))
        {
            if (Dato(c, "type") != "Battery" || Dato(c, "scope") == "Device" || !double.TryParse(Dato(c, "capacity"), out var n)) continue;
            var usa = double.TryParse(Dato(c, "power_now") ?? Dato(c, "current_now"), out var p) ? p : 0;
            var tiene = double.TryParse(Dato(c, "energy_now") ?? Dato(c, "charge_now"), out var t) ? t : 0;
            var estado = Dato(c, "status");
            return new(n / 100, estado != "Discharging", estado == "Discharging" && usa > 0 && tiene > 0 ? TimeSpan.FromHours(tiene / usa) : null);
        }
        return null;
    }

    public override TimeSpan RitmoDeDispositivos => TimeSpan.FromSeconds(10);

    public override async Task<IReadOnlyList<Dispositivo>> LeerDispositivos() =>
        Carpetas("/sys/class/bluetooth").Length > 0 && await Correr("busctl", "--system", "--json=short", "call", "org.bluez", "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects") is { } s ? DeBluez(s) : [];

    public static IReadOnlyList<Dispositivo> DeBluez(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var lista = new List<Dispositivo>();
        foreach (var objeto in doc.RootElement.GetProperty("data")[0].EnumerateObject())
        {
            if (!objeto.Value.TryGetProperty("org.bluez.Device1", out var d)) continue;
            JsonElement? Dato(string campo) => d.TryGetProperty(campo, out var v) ? v.GetProperty("data") : null;
            if (Dato("Connected")?.GetBoolean() != true) continue;
            var nombre = Dato("Alias")?.GetString() ?? "Dispositivo Bluetooth";
            var servicios = Dato("UUIDs")?.EnumerateArray().Select(u => u.GetString()!).Where(u => u.Length == 36).Select(u => u[4..8]).ToHashSet() ?? [];
            var clase = Dato("Icon")?.GetString() switch { "input-keyboard" => Clase.Teclado, "input-mouse" => Clase.Raton, "input-gaming" => Clase.Control, _ => Dispositivo.QueEs(nombre, servicios) };
            double? nivel = objeto.Value.TryGetProperty("org.bluez.Battery1", out var b) && b.TryGetProperty("Percentage", out var p) ? p.GetProperty("data").GetDouble() / 100 : null;
            lista.Add(new(objeto.Name, nombre, clase, nivel));
        }
        return lista;
    }

    // En Wayland las apps no pueden tomar teclas: quedan los atajos del escritorio, que pueden abrir «Islote».
    AtajosX11? _atajos;
    protected override bool EmpezarAtajos(nint ventana) =>
        string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")) && (_atajos = AtajosX11.Abrir(id => AlTocarAtajo((Atajo)id))) is not null;
    protected override bool PonerAtajo(int id, char tecla, bool mayus) => _atajos!.Poner(id, tecla, mayus);
    protected override void TerminarAtajos() => _atajos!.Escuchar();
    protected override void SoltarAtajos() { _atajos?.Dispose(); _atajos = null; }

    // Escritorios GNOME; en otros no se sabe y la mascota no se duerme.
    public override async Task<double> SinUsar() =>
        await Bus("call", "org.gnome.Mutter.IdleMonitor", "/org/gnome/Mutter/IdleMonitor/Core", "org.gnome.Mutter.IdleMonitor", "GetIdletime") is { } s ? JsonDocument.Parse(s).RootElement.GetProperty("data")[0].GetDouble() / 1000 : 0;

    // ── Avisos: se escucha lo que las apps le piden al escritorio que muestre ──

    readonly List<AvisoDeApp> _avisos = [];
    Process? _oyente;
    bool _sinOyente;
    public override bool VeAvisos => !_sinOyente;

    public override Task<IReadOnlyList<AvisoDeApp>?> LeerAvisos()
    {
        if (_oyente is null or { HasExited: true } && !_sinOyente) Escuchar();
        lock (_avisos) return Task.FromResult<IReadOnlyList<AvisoDeApp>?>(_sinOyente ? null : [.. _avisos.OrderByDescending(a => a.Cuando)]);
    }

    void Escuchar()
    {
        _oyente?.Dispose();
        _oyente = new() { StartInfo = new("busctl", ["--user", "--json=short", "monitor", "--match", "type='method_call',interface='org.freedesktop.Notifications',member='Notify'"]) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false } };
        _oyente.OutputDataReceived += (_, e) =>
        {
            if (e.Data is null || DeNotify(e.Data, DateTime.UtcNow) is not { } a) return;
            lock (_avisos) { _avisos.Add(a); if (_avisos.Count > 40) _avisos.RemoveAt(0); }
        };
        _oyente.ErrorDataReceived += (_, _) => { };
        try { _oyente.Start(); _oyente.BeginOutputReadLine(); _oyente.BeginErrorReadLine(); }
        catch (System.ComponentModel.Win32Exception) { _sinOyente = true; }
    }

    /// <summary>app, reemplaza, icono, título, texto…; null si la línea es otra cosa.</summary>
    public static AvisoDeApp? DeNotify(string linea, DateTime ahora)
    {
        try
        {
            using var doc = JsonDocument.Parse(linea);
            if (!doc.RootElement.TryGetProperty("member", out var m) || m.GetString() != "Notify") return null;
            var d = doc.RootElement.GetProperty("payload").GetProperty("data");
            string Texto(int i) => System.Net.WebUtility.HtmlDecode(Etiqueta().Replace(d[i].GetString() ?? "", "")).Trim();
            return new(Guid.NewGuid().ToString(), Texto(0) is { Length: > 0 } app ? app : "Aviso", Texto(3), Texto(4), ahora, null);
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException) { return null; }
    }
    [GeneratedRegex(@"</?[a-zA-Z][^>]*>")] private static partial Regex Etiqueta();

    public override void QuitarAviso(string id) { lock (_avisos) _avisos.RemoveAll(a => a.Id == id); }

    public override void Dispose()
    {
        SoltarAtajos();
        try { _oyente?.Kill(); } catch (InvalidOperationException) { }
        base.Dispose();
    }

    static string Entrada => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "autostart", "islote.desktop");
    public override bool ArrancaConElSistema
    {
        get => File.Exists(Entrada);
        set
        {
            if (!value) { File.Delete(Entrada); return; }
            Directory.CreateDirectory(Path.GetDirectoryName(Entrada)!);
            File.WriteAllText(Entrada, $"[Desktop Entry]\nType=Application\nName=Islote\nExec=\"{Programa}\"\n");
        }
    }
}
#endif
