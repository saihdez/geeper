using System.Text.RegularExpressions;
using Ical.Net.CalendarComponents;
using Ical.Net.DataTypes;

namespace Islote.Nucleo;

/// <param name="Entrar">El enlace de la videollamada, si tiene.</param>
public sealed record Evento(string Titulo, DateTime Inicio, DateTime Fin, bool TodoElDia, string? Entrar)
{
    public string Clave => $"{Inicio.Ticks}\n{Titulo}";
}

/// <summary>
/// Calendarios por su enlace iCal, que dan Google, Outlook, iCloud y casi todos: es la única vía igual en los tres sistemas.
/// Sólo se leen.
/// </summary>
public static partial class Calendario
{
    public const int Dias = 14, Tope = 60;

    /// <summary>El enlace que se puede guardar, o null si no parece un calendario.</summary>
    public static string? Enlace(string? texto)
    {
        var t = texto?.Trim() ?? "";
        if (t.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase)) t = "https://" + t[9..];
        return t.Length < 2000 && Uri.TryCreate(t, UriKind.Absolute, out var u) && u.Scheme == "https" && (u.AbsolutePath.EndsWith(".ics", StringComparison.OrdinalIgnoreCase) || t.Contains("ical", StringComparison.OrdinalIgnoreCase) || u.AbsolutePath.Contains("published", StringComparison.OrdinalIgnoreCase)) ? t : null;
    }

    /// <summary>Lo que queda de hoy y las próximas dos semanas, con las repeticiones ya puestas y en la hora de esta PC.</summary>
    public static IReadOnlyList<Evento> Leer(string ics, DateTime ahoraUtc, TimeZoneInfo zona)
    {
        if (!ics.Contains("BEGIN:VCALENDAR", StringComparison.Ordinal)) throw new FormatException("No es un calendario.");
        var calendario = Ical.Net.Calendar.Load(ics) ?? throw new FormatException("No es un calendario.");
        // Desde ayer: lo que empezó anoche puede seguir.
        DateTime desde = ahoraUtc.AddDays(-1), hasta = ahoraUtc.AddDays(Dias);
        var lista = new List<Evento>();
        foreach (var o in calendario.GetOccurrences<CalendarEvent>(new CalDateTime(desde, "UTC")).TakeWhile(o => Utc(o.Period.StartTime, zona) < hasta).Take(2000))
        {
            if (o.Source is not CalendarEvent e || string.Equals(e.Status, "CANCELLED", StringComparison.OrdinalIgnoreCase)) continue;
            DateTime inicio = Utc(o.Period.StartTime, zona), fin = o.Period.EffectiveEndTime is { } f ? Utc(f, zona) : inicio;
            if (fin <= ahoraUtc && inicio <= ahoraUtc) continue;
            lista.Add(new(string.IsNullOrWhiteSpace(e.Summary) ? "Sin título" : e.Summary.Trim(), inicio, fin, !o.Period.StartTime.HasTime, Reunion(e)));
        }
        return [.. lista.DistinctBy(e => e.Clave).OrderBy(e => e.Inicio).Take(Tope)];
    }

    /// <summary>Un día entero, o una hora sin zona, es de aquí: de la zona de esta PC.</summary>
    static DateTime Utc(CalDateTime d, TimeZoneInfo zona) =>
        d.HasTime && d.TzId is not null ? d.AsUtc : TimeZoneInfo.ConvertTimeToUtc(Valida(DateTime.SpecifyKind(d.Value, DateTimeKind.Unspecified), zona), zona);
    // La hora que el cambio de horario se salta no existe.
    static DateTime Valida(DateTime d, TimeZoneInfo zona) => zona.IsInvalidTime(d) ? d.AddHours(1) : d;

    static string? Reunion(CalendarEvent e)
    {
        var google = e.Properties.FirstOrDefault(p => p.Name == "X-GOOGLE-CONFERENCE")?.Value as string;
        foreach (var t in new[] { google, e.Location, e.Url?.ToString(), e.Description })
            if (t is not null && Videollamada().Match(t) is { Success: true } m) return m.Value;
        return null;
    }
    [GeneratedRegex(@"https://(meet\.google\.com/[a-z]|([\w-]+\.)?zoom\.us/(j|my|w)/|teams\.microsoft\.com/(l/meetup-join|meet)/|teams\.live\.com/meet/|([\w-]+\.)?webex\.com/|whereby\.com/)[^\s""<>\\]*", RegexOptions.IgnoreCase)]
    private static partial Regex Videollamada();
}
