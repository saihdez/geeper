using System.Text.Json;

namespace Islote.Nucleo;

public sealed record Ajustes
{
    public bool AbrirAlPasar { get; init; } = true;
    public bool GuardarCopiados { get; init; } = true;
    public bool MenosMovimiento { get; init; }
    /// <summary>En reposo queda una línea fina, para no tapar las pestañas del navegador.</summary>
    public bool EsconderEnReposo { get; init; } = true;
    /// <summary>Cuál pantalla, contando desde 0; −1 es la principal.</summary>
    public int Pantalla { get; init; } = -1;
    /// <summary>Los avisos de las otras apps también se asoman en la isla.</summary>
    public bool AsomarAvisos { get; init; } = true;
    /// <summary>Abrir la isla con el teclado desde cualquier programa.</summary>
    public bool Atajos { get; init; } = true;
    public Especie? Mascota { get; init; }
    /// <summary>Enlaces iCal. Son privados: quien los tenga puede ver el calendario.</summary>
    public string[] Calendarios { get; init; } = [];
    public string Geeper { get; init; } = "http://localhost:3300";

    static readonly JsonSerializerOptions Formato = new() { WriteIndented = true, Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };

    public static string Carpeta => Environment.GetEnvironmentVariable("ISLOTE_DATOS")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create), "Islote");
    static string Archivo => Path.Combine(Carpeta, "ajustes.json");

    public static Ajustes Leer()
    {
        try { return JsonSerializer.Deserialize<Ajustes>(File.ReadAllText(Archivo), Formato) ?? new(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return new(); }
    }

    public void Guardar()
    {
        Directory.CreateDirectory(Carpeta);
        // Primero a otro archivo: un corte a mitad no deja los ajustes rotos.
        var temporal = Archivo + ".nuevo";
        File.WriteAllText(temporal, JsonSerializer.Serialize(this, Formato));
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temporal, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        File.Move(temporal, Archivo, overwrite: true);
    }
}
