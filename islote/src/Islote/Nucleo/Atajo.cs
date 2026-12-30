namespace Islote.Nucleo;

public enum Atajo { Mostrar, Copiados, Enfoque, Geeper, Hablar, Privado }

public static class Atajos
{
    /// <summary>Todos van con Ctrl + Alt (⌃⌥ en Mac), como en Veylit.</summary>
    public static readonly (Atajo Cual, char Tecla, string Hace)[] Todos =
    [
        (Atajo.Mostrar, ' ', "Abrir o cerrar la isla"), (Atajo.Copiados, 'V', "Lo que copiaste"), (Atajo.Enfoque, 'F', "Enfoque"),
        (Atajo.Geeper, 'G', "Tus trabajos de Geeper"), (Atajo.Hablar, 'H', "Hablar con Geepy"),
        (Atajo.Privado, 'P', "Modo privado"),
    ];

    public static string Escrito(char tecla, bool mayus, bool mac)
    {
        var t = tecla == ' ' ? "Espacio" : $"{tecla}";
        return mac ? $"⌃⌥{(mayus ? "⇧" : "")}{t}" : $"Ctrl + Alt + {(mayus ? "Mayús + " : "")}{t}";
    }
}
