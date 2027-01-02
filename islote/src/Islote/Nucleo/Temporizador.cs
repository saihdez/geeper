namespace Islote.Nucleo;

/// <summary>El temporizador de enfoque. La hora la pone quien llama, así se prueba sin esperar.</summary>
public sealed class Temporizador
{
    DateTime? _fin;
    TimeSpan? _pausado;
    TimeSpan _total;

    public bool EnPausa => _pausado is not null;
    public bool Puesto => _fin is not null || EnPausa;

    public void Empezar(TimeSpan dura, DateTime ahora) => (_total, _fin, _pausado) = (dura, ahora + dura, null);
    public void Quitar() => (_fin, _pausado) = (null, null);

    public TimeSpan Falta(DateTime ahora)
    {
        var falta = _pausado ?? _fin - ahora ?? TimeSpan.Zero;
        return falta > TimeSpan.Zero ? falta : TimeSpan.Zero;
    }

    public double Avance(DateTime ahora) => _total > TimeSpan.Zero ? Math.Clamp(1 - Falta(ahora) / _total, 0, 1) : 0;

    public void PausarOSeguir(DateTime ahora)
    {
        if (_pausado is { } p) (_fin, _pausado) = (ahora + p, null);
        else if (_fin is not null) (_pausado, _fin) = (Falta(ahora), null);
    }

    public void Sumar(TimeSpan mas, DateTime ahora)
    {
        if (!Puesto) return;
        var falta = Falta(ahora) + mas;
        if (falta > _total) _total = falta;
        if (EnPausa) _pausado = falta; else _fin = ahora + falta;
    }

    /// <summary>Verdadero una sola vez, cuando se acaba.</summary>
    public bool Termino(DateTime ahora)
    {
        if (_fin is not { } fin || ahora < fin) return false;
        Quitar();
        return true;
    }

    /// <summary>«4:05», o «1:02:03» si pasa de una hora.</summary>
    public static string Reloj(double segundos)
    {
        var n = (int)Math.Ceiling(Math.Max(0, double.IsFinite(segundos) ? segundos : 0));
        return n >= 3600 ? $"{n / 3600}:{n / 60 % 60:00}:{n % 60:00}" : $"{n / 60}:{n % 60:00}";
    }
}
