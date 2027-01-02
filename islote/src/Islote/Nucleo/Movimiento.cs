namespace Islote.Nucleo;

/// <summary>Un resorte que se puede interrumpir: al cambiar de destino conserva la velocidad que llevaba.</summary>
public sealed class Resorte(double valor)
{
    public double Valor { get; private set; } = valor;
    public double Destino { get; private set; } = valor;
    double _velocidad, _rigidez = 1, _freno = 1;

    public bool Quieto => Math.Abs(Valor - Destino) < 0.3 && Math.Abs(_velocidad) < 4;

    /// <param name="respuesta">Segundos que tarda, más o menos, en llegar.</param>
    /// <param name="amortiguacion">1 no rebota; menos de 1, se pasa un poco y vuelve.</param>
    public void Ir(double destino, double respuesta, double amortiguacion)
    {
        Destino = destino;
        var w = 2 * Math.PI / respuesta;
        _rigidez = w * w;
        _freno = 2 * amortiguacion * w;
    }

    public void Saltar(double valor) { Valor = Destino = valor; _velocidad = 0; }

    public void Avanzar(double segundos)
    {
        // Pasos cortos: si la PC se traba un momento, el resorte no sale disparado.
        for (var resto = Math.Min(segundos, 0.1); resto > 0; resto -= 0.004)
        {
            var dt = Math.Min(resto, 0.004);
            _velocidad += (_rigidez * (Destino - Valor) - _freno * _velocidad) * dt;
            Valor += _velocidad * dt;
        }
        if (Quieto) Saltar(Destino);
    }
}

/// <summary>
/// Se abre cuando el puntero se queda, no cuando pasa camino a una pestaña. Pegado al borde de arriba se abre
/// antes: ahí el puntero se lanza a propósito.
/// </summary>
public sealed class Intencion
{
    (double X, double Y, double Desde)? _quieto;

    public void Olvidar() => _quieto = null;

    public bool QuiereAbrir(double x, double y, double ahora)
    {
        var enElBorde = y <= 2;
        if (_quieto is not { } q || Math.Sqrt(Math.Pow(x - q.X, 2) + Math.Pow(y - q.Y, 2)) > (enElBorde ? 24 : 3))
        {
            _quieto = (x, y, ahora);
            return false;
        }
        return ahora - q.Desde >= (enElBorde ? 0.1 : 0.26);
    }
}
