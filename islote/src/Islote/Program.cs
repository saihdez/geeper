using Avalonia;
using Islote.Nucleo;

namespace Islote;

static class Program
{
    [STAThread]
    static int Main(string[] argumentos)
    {
        Directory.CreateDirectory(Ajustes.Carpeta);
        FileStream candado;
        // Una sola isla a la vez.
        try { candado = new(Path.Combine(Ajustes.Carpeta, "abierto"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
        catch (IOException)
        {
#if WINDOWS
            Plataforma.Windows.CederElTeclado();
#endif
            Recado.Dejar(argumentos.Contains(Recado.Cerrar) ? Recado.Cerrar : Recado.Mostrar);
            return 0;
        }
        if (argumentos.Contains(Recado.Cerrar)) { candado.Dispose(); return 0; }
        using (candado)
        {
            AppDomain.CurrentDomain.UnhandledException += (_, e) => Anotar(e.ExceptionObject);
            // Los carteles van dentro de la isla: en otra ventana, el sistema avisa que el puntero salió y la isla se cierra.
            return AppBuilder.Configure<Aplicacion>().UsePlatformDetect()
                .With(new Win32PlatformOptions { OverlayPopups = true }).With(new X11PlatformOptions { OverlayPopups = true }).With(new AvaloniaNativePlatformOptions { OverlayPopups = true })
                .With(new MacOSPlatformOptions { ShowInDock = false }).StartWithClassicDesktopLifetime(argumentos);
        }
    }

    /// <summary>Los fallos, sin nada de lo que la persona copió. Empieza de nuevo al pasar 1 MB.</summary>
    public static void Anotar(object fallo)
    {
        try
        {
            var archivo = new FileInfo(Path.Combine(Ajustes.Carpeta, "fallos.txt"));
            if (archivo is { Exists: true, Length: > 1 << 20 }) archivo.Delete();
            File.AppendAllText(archivo.FullName, $"{DateTime.Now:s} {fallo}\n");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
