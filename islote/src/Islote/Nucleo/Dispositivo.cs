namespace Islote.Nucleo;

public enum Clase { Audifonos, Parlante, Teclado, Raton, Control, Otro }

/// <summary>Algo conectado por Bluetooth ahora mismo.</summary>
/// <param name="Nivel">El más bajo de sus baterías, o null si no la informa.</param>
/// <param name="Partes">Cada audífono y el estuche por separado, si el sistema lo dice.</param>
public sealed record Dispositivo(string Id, string Nombre, Clase Clase, double? Nivel, string? Partes = null)
{
    /// <param name="servicios">Lo que ofrece, con los números cortos de Bluetooth: «110b» es recibir música.</param>
    public static Clase QueEs(string nombre, IReadOnlyCollection<string> servicios)
    {
        bool Dice(params string[] palabras) => palabras.Any(p => nombre.Contains(p, StringComparison.OrdinalIgnoreCase));
        if (servicios.Intersect(["110b", "111e", "1108", "184e"]).Any() || Dice("airpods", "buds", "headphone", "headset", "audífono", "auricular"))
            return Dice("speaker", "parlante", "altavoz", "bocina", "soundbar", "boombox", "flip", "charge", "soundlink", "megaboom") ? Clase.Parlante : Clase.Audifonos;
        if (Dice("keyboard", "teclado", "keys")) return Clase.Teclado;
        if (Dice("mouse", "ratón", "raton", "trackpad", "trackball")) return Clase.Raton;
        return Dice("controller", "xbox", "dualsense", "dualshock", "gamepad", "joy-con") ? Clase.Control : Clase.Otro;
    }
}
