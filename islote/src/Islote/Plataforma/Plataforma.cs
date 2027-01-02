using System.Diagnostics;
using Islote.Nucleo;

namespace Islote.Plataforma;

public enum Orden { PausarOSeguir, Siguiente, Anterior, Ir }

/// <summary>
/// Lo que cada sistema hace a su manera. Nada de esto puede tumbar la isla: si algo no está disponible devuelve null
/// o falso, y esa parte simplemente no aparece.
/// </summary>
public abstract class Sistema : IDisposable
{
    /// <summary>Cada cuánto conviene preguntar. En Linux y Mac cada pregunta abre un programa.</summary>
    public virtual TimeSpan Ritmo => TimeSpan.FromSeconds(2);
    public virtual TimeSpan RitmoDeVolumen => TimeSpan.FromSeconds(1.5);
    /// <param name="anterior">Si sigue la misma canción, su portada sirve y no se pide otra vez.</param>
    public abstract Task<Musica?> LeerMusica(Musica? anterior);
    public abstract Task Mandar(Orden orden, double segundos = 0);
    public abstract Task<Volumen?> LeerVolumen();
    public abstract Task PonerVolumen(double nivel);
    /// <param name="soloPropia">Sólo la pantalla de la laptop, que se lee al instante. Un monitor tarda.</param>
    public virtual Task<IReadOnlyList<Brillo>> LeerBrillos(bool soloPropia) => Task.FromResult<IReadOnlyList<Brillo>>([]);
    public virtual Task PonerBrillo(string id, double nivel) => Task.CompletedTask;
    public virtual Task<Bateria?> LeerBateria() => Task.FromResult<Bateria?>(null);
    /// <summary>Lo conectado por Bluetooth, tenga batería o no.</summary>
    public virtual Task<IReadOnlyList<Dispositivo>> LeerDispositivos() => Task.FromResult<IReadOnlyList<Dispositivo>>([]);
    public virtual TimeSpan RitmoDeDispositivos => TimeSpan.FromSeconds(5);
    /// <summary>¿Este sistema deja leer los avisos de otras apps?</summary>
    public virtual bool VeAvisos => false;
    /// <summary>Los que siguen sin atender, o null si falta el permiso.</summary>
    public virtual Task<IReadOnlyList<AvisoDeApp>?> LeerAvisos() => Task.FromResult<IReadOnlyList<AvisoDeApp>?>(null);
    public virtual void QuitarAviso(string id) { }
    public virtual Task PedirPermisoDeAvisos() => Task.CompletedTask;
    /// <summary>Segundos sin tocar el teclado ni el ratón; 0 si no se sabe.</summary>
    public virtual Task<double> SinUsar() => Task.FromResult(0.0);
    public virtual void Dispose() => GC.SuppressFinalize(this);

    /// <summary>Los atajos que quedaron puestos y cómo se escriben.</summary>
    public IReadOnlyDictionary<Atajo, string> AtajosPuestos { get; private set; } = new Dictionary<Atajo, string>();
    /// <summary>Se llama con el atajo que la persona tocó. Puede venir de otro hilo.</summary>
    protected Action<Atajo> AlTocarAtajo { get; private set; } = _ => { };
    /// <summary>Si otra app ya usa una combinación, se prueba la misma con Mayús.</summary>
    public void PonerAtajos(nint ventana, Action<Atajo> hacer)
    {
        QuitarAtajos();
        AlTocarAtajo = hacer;
        var puestos = new Dictionary<Atajo, string>();
        if (EmpezarAtajos(ventana))
        {
            foreach (var (cual, tecla, _) in Atajos.Todos)
                foreach (var mayus in new[] { false, true })
                    if (PonerAtajo((int)cual, tecla, mayus)) { puestos[cual] = Atajos.Escrito(tecla, mayus, OperatingSystem.IsMacOS()); break; }
            TerminarAtajos();
        }
        AtajosPuestos = puestos;
    }
    public void QuitarAtajos() { SoltarAtajos(); AtajosPuestos = new Dictionary<Atajo, string>(); }
    protected virtual bool EmpezarAtajos(nint ventana) => false;
    protected virtual bool PonerAtajo(int id, char tecla, bool mayus) => false;
    protected virtual void TerminarAtajos() { }
    protected virtual void SoltarAtajos() { }

    /// <summary>¿Hay un juego o un video a pantalla completa en la pantalla de la isla?</summary>
    public virtual Task<bool> PantallaCompleta(nint ventana) => Task.FromResult(false);
    /// <summary>Un número que cambia con cada copia, o null si el sistema no lo dice.</summary>
    public virtual long? VueltaDelPortapapeles => null;
    /// <summary>¿Quien copió pidió que no se guarde?</summary>
    public virtual bool CopiaPrivada(IEnumerable<string> formatos) => formatos.Any(MarcasPrivadas.Contains);
    /// <summary>La muesca de esa pantalla, o null si no tiene. `x` y `ancho` van en puntos.</summary>
    public virtual Muesca? LeerMuesca(double x, double ancho) => null;
    public virtual void PrepararVentana(Avalonia.Controls.Window ventana) { }
    /// <summary>Al cerrarse, la isla devuelve el teclado a la ventana donde estaba la persona.</summary>
    public virtual void RecordarFoco(nint ventana) { }
    public virtual void DevolverFoco() { }
    /// <summary>Windows puede decirle a la ventana que está activa sin haberle dado el teclado.</summary>
    public virtual bool TieneElTeclado(nint ventana) => true;
    public virtual bool MenosMovimiento => false;
    public abstract bool ArrancaConElSistema { get; set; }

    /// <summary>Marcas con las que un gestor de contraseñas pide que no se guarde lo copiado.</summary>
    public static readonly string[] MarcasPrivadas =
    [
        "ExcludeClipboardContentFromMonitorProcessing", "CanIncludeInClipboardHistory", "Clipboard Viewer Ignore",
        "org.nspasteboard.ConcealedType", "org.nspasteboard.TransientType", "x-kde-passwordManagerHint",
    ];

    public static Sistema Actual() =>
#if WINDOWS
        new Windows();
#else
        OperatingSystem.IsMacOS() ? new Mac() : new Linux();
#endif

    protected static string Programa => Environment.GetEnvironmentVariable("APPIMAGE") ?? Environment.ProcessPath ?? "";

    public static void AbrirFuera(string destino)
    {
        try { Process.Start(new ProcessStartInfo(destino) { UseShellExecute = true })?.Dispose(); }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or FileNotFoundException) { }
    }

    /// <summary>Corre un programa del sistema y devuelve lo que escribió, o null si no está, falla o tarda.</summary>
    protected static async Task<string?> Correr(string programa, params string[] argumentos)
    {
        using var p = new Process { StartInfo = new(programa, argumentos) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true } };
        try { p.Start(); }
        catch (System.ComponentModel.Win32Exception) { return null; }
        p.ErrorDataReceived += (_, _) => { };
        p.BeginErrorReadLine();
        using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(4));
        try
        {
            var salida = await p.StandardOutput.ReadToEndAsync(limite.Token);
            await p.WaitForExitAsync(limite.Token);
            return p.ExitCode == 0 ? salida : null;
        }
        catch (OperationCanceledException)
        {
            try { p.Kill(entireProcessTree: true); } catch (InvalidOperationException) { }
            return null;
        }
    }

    protected static readonly HttpClient Red = new() { Timeout = TimeSpan.FromSeconds(6), MaxResponseContentBufferSize = 8 << 20 };

    /// <summary>La portada, que suele ser un archivo o un enlace del servicio de música.</summary>
    protected static async Task<byte[]?> Portada(string? enlace)
    {
        if (!Uri.TryCreate(enlace, UriKind.Absolute, out var u)) return null;
        try
        {
            if (u.IsFile) return new FileInfo(u.LocalPath) is { Exists: true, Length: < 8 << 20 } ? await File.ReadAllBytesAsync(u.LocalPath) : null;
            return u.Scheme == "https" ? await Red.GetByteArrayAsync(u) : null;
        }
        catch (Exception e) when (e is IOException or HttpRequestException or OperationCanceledException or UnauthorizedAccessException) { return null; }
    }
}
