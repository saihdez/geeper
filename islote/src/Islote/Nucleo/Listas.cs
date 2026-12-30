namespace Islote.Nucleo;

public sealed record Copiado(string Texto, DateTime Cuando, bool Fijo = false);

/// <summary>Los textos copiados en las últimas 24 horas. Sólo en la memoria: nunca se escriben en el disco.</summary>
public sealed class Copiados
{
    public const int Tope = 50;
    const int LargoMaximo = 100_000;
    readonly List<Copiado> _lista = [];

    /// <summary>Lo fijado primero; después, lo más nuevo.</summary>
    public IReadOnlyList<Copiado> Lista => [.. _lista.OrderByDescending(c => c.Fijo).ThenByDescending(c => c.Cuando)];

    public bool Sumar(string? texto, DateTime ahora)
    {
        if (string.IsNullOrWhiteSpace(texto) || texto.Length > LargoMaximo) return false;
        // Copiar lo mismo otra vez lo sube, no lo repite.
        var estaba = _lista.Find(c => c.Texto == texto);
        if (estaba is not null) _lista.Remove(estaba);
        _lista.Add(new(texto, ahora, estaba?.Fijo ?? false));
        while (_lista.Count(c => !c.Fijo) > Tope) _lista.Remove(_lista.Where(c => !c.Fijo).MinBy(c => c.Cuando)!);
        return true;
    }

    public void Quitar(string texto) => _lista.RemoveAll(c => c.Texto == texto);

    public void Fijar(Copiado c)
    {
        var i = _lista.FindIndex(x => x.Texto == c.Texto);
        if (i >= 0) _lista[i] = _lista[i] with { Fijo = !_lista[i].Fijo };
    }

    public void Vencer(DateTime ahora) => _lista.RemoveAll(c => !c.Fijo && ahora - c.Cuando > TimeSpan.FromHours(24));
    public void Vaciar() => _lista.Clear();
}

/// <summary>Archivos que se dejan un rato en la isla para llevarlos a otro lado. Los originales no se mueven.</summary>
public sealed class Bandeja
{
    public const int Tope = 30;
    readonly List<string> _rutas = [];
    public IReadOnlyList<string> Rutas => _rutas;

    /// <summary>Cuántos quedaron afuera porque la bandeja se llenó.</summary>
    public int Dejar(IEnumerable<string> rutas)
    {
        var fuera = 0;
        foreach (var r in rutas.Distinct().Except(_rutas).ToList())
            if (_rutas.Count < Tope) _rutas.Add(r); else fuera++;
        return fuera;
    }

    public void Quitar(string ruta) => _rutas.Remove(ruta);
    public void Vaciar() => _rutas.Clear();
}
