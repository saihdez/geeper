namespace Islote.Nucleo;

/// <summary>
/// Abrir Islote cuando ya está abierto no abre otro: le deja un recado al primero. Así también lo muestra o lo cierra Geeper.
/// </summary>
public sealed class Recado : IDisposable
{
    public const string Mostrar = "--mostrar", Cerrar = "--cerrar";
    static string Archivo => Path.Combine(Ajustes.Carpeta, "recado");
    readonly FileSystemWatcher _vigia;

    public static void Dejar(string que)
    {
        // Se arma aparte y se mueve: el otro nunca lee uno a medio escribir.
        var temporal = $"{Archivo}.{Environment.ProcessId}";
        File.WriteAllText(temporal, que);
        File.Move(temporal, Archivo, overwrite: true);
    }

    public Recado(Action<string> alLlegar)
    {
        File.Delete(Archivo); // uno viejo ya no vale
        void Leer()
        {
            try { var que = File.ReadAllText(Archivo); File.Delete(Archivo); alLlegar(que); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // ya se leyó
        }
        _vigia = new(Ajustes.Carpeta, "recado");
        _vigia.Created += (_, _) => Leer();
        _vigia.Renamed += (_, _) => Leer();
        _vigia.Changed += (_, _) => Leer();
        _vigia.EnableRaisingEvents = true;
    }

    public void Dispose() => _vigia.Dispose();
}
