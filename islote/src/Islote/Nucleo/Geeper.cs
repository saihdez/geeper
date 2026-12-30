using System.Text.Json;

namespace Islote.Nucleo;

public sealed record Trabajo(string Id, string Tipo, string Nombre, string Estado, double Progreso, string? ProyectoId, string? Proyecto)
{
    public bool Activo => Estado is "pendiente" or "corriendo";
    public bool Fallo => Estado is "fallido" or "interrumpido";
    public string Ruta => ProyectoId is null ? "/trabajos" : $"/proyectos/{Uri.EscapeDataString(ProyectoId)}";
}

/// <summary>Los trabajos de Geeper: la isla sólo los lee (GET /api/trabajos/activos).</summary>
public static class Geeper
{
    public static IReadOnlyList<Trabajo> Leer(string json)
    {
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("trabajos", out var lista) || lista.ValueKind != JsonValueKind.Array) return [];
        return [.. lista.EnumerateArray().Select(t =>
        {
            var p = t.TryGetProperty("proyecto", out var x) && x.ValueKind == JsonValueKind.Object ? x : (JsonElement?)null;
            return new Trabajo(Texto(t, "id") ?? "", Texto(t, "tipo") ?? "", Texto(t, "nombre") ?? "Trabajo de Geeper", Texto(t, "estado") ?? "",
                t.TryGetProperty("progreso", out var n) && n.ValueKind == JsonValueKind.Number ? Math.Clamp(n.GetDouble(), 0, 1) : 0,
                p is { } a ? Texto(a, "id") : null, p is { } b ? Texto(b, "nombre") : null);
        })];
    }

    static string? Texto(JsonElement e, string campo) => e.TryGetProperty(campo, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    static bool MismaTanda(Trabajo a, Trabajo b) => a.ProyectoId is not null || b.ProyectoId is not null ? a.ProyectoId == b.ProyectoId : a.Tipo == b.Tipo;

    /// <summary>
    /// Lo que acaba de terminar y ya se puede contar, con las reglas de Geeper (src/lib/avisar-afuera.ts): un fallo, enseguida;
    /// lo que salió bien, una vez y al final de su tanda; lo que la persona detuvo o pausó, nunca.
    /// </summary>
    public static IReadOnlyList<Trabajo> QueTermino(IReadOnlyList<Trabajo> antes, IReadOnlyList<Trabajo> ahora)
    {
        var vivos = ahora.Where(t => t.Activo || t.Estado == "pausado").ToList();
        var acabaron = antes.Where(t => t.Activo)
            // Lo que salió bien deja de venir a los pocos segundos: si no está, terminó.
            .Select(t => ahora.FirstOrDefault(x => x.Id == t.Id) ?? t with { Estado = "hecho" })
            .Where(t => t.Estado == "hecho" || t.Fallo).ToList();
        return [.. acabaron.Where((t, i) => t.Fallo || (!vivos.Any(v => MismaTanda(v, t)) && !acabaron.Skip(i + 1).Any(v => MismaTanda(v, t))))];
    }
}
