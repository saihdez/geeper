using Avalonia;
using Avalonia.Media;
using Islote.Nucleo;
using V = Avalonia.Point;

namespace Islote.Vistas;

// Portado de Veylit (PetArt.swift, MIT; ver AVISOS.md). Cada mascota es un esqueleto chico: se ve nítida a cualquier tamaño.
// La mascota mira a la derecha, se para en y = 0 y la y crece hacia arriba.

/// <summary>Los trazos, con «guardar» y «volver» para mover, girar y recortar.</summary>
sealed class Lienzo(DrawingContext c)
{
    static readonly Dictionary<(uint, double), IBrush> Colores = [];
    readonly Stack<IDisposable?> _pila = new();

    public static IBrush Color(uint hex, double alfa = 1)
    {
        if (!Colores.TryGetValue((hex, alfa), out var b)) Colores[(hex, alfa)] = b = new SolidColorBrush(Avalonia.Media.Color.FromUInt32((uint)(alfa * 255) << 24 | hex)).ToImmutable();
        return b;
    }

    public void Guardar() => _pila.Push(null);
    public void Volver() { while (_pila.Pop() is { } d) d.Dispose(); }
    public void Mover(double x, double y) => _pila.Push(c.PushTransform(Matrix.CreateTranslation(x, y)));
    public void Girar(double a) => _pila.Push(c.PushTransform(Matrix.CreateRotation(a)));
    public void Escalar(double x, double y) => _pila.Push(c.PushTransform(Matrix.CreateScale(x, y)));
    public void Recortar(Geometry g) => _pila.Push(c.PushGeometryClip(g));

    public void Punto(double x, double y, double rx, double ry, IBrush color) => c.DrawEllipse(color, null, new V(x, y), rx, ry);
    public void Llenar(Geometry g, uint color, double alfa = 1) => c.DrawGeometry(Color(color, alfa), null, g);

    /// <summary>Con luz de arriba, para que nada parezca una calcomanía.</summary>
    public void Llenar(Geometry g, uint arriba, uint abajo, double alfaArriba = 1, double alfaAbajo = 1)
    {
        if (arriba == abajo && alfaArriba == alfaAbajo) { Llenar(g, arriba, alfaArriba); return; }
        c.DrawGeometry(new LinearGradientBrush
        {
            StartPoint = new(0.5, 1, RelativeUnit.Relative), EndPoint = new(0.5, 0, RelativeUnit.Relative),
            GradientStops = { new(((ISolidColorBrush)Color(arriba, alfaArriba)).Color, 0), new(((ISolidColorBrush)Color(abajo, alfaAbajo)).Color, 1) },
        }, null, g);
    }

    public void Trazo(IBrush color, double grosor, Action<StreamGeometryContext> como)
    {
        var g = new StreamGeometry();
        using (var x = g.Open()) como(x);
        c.DrawGeometry(null, new Pen(color, grosor, lineCap: PenLineCap.Round, lineJoin: PenLineJoin.Round), g);
    }
}

static class DibujoMascota
{
    const double Pi = Math.PI;
    /// <summary>Lo que ocupa alrededor de sus patas, con alas y saltos.</summary>
    public const double MedioAncho = 23, Alto = 33;

    public static void Dibujar(DrawingContext dc, Especie especie, Postura p)
    {
        var c = new Lienzo(dc);
        c.Guardar();
        c.Mover(0, p.Altura);
        if (especie != Especie.Pinguino) c.Girar(p.Balanceo * 0.6);
        c.Escalar(1 + p.Aplaste * 0.5, 1 - p.Aplaste);
        switch (especie)
        {
            case Especie.Conejo: Conejo(p, c); break;
            case Especie.Loro: Loro(p, c); break;
            case Especie.Pinguino: Pinguino(p, c); break;
            default: Cuadrupedo(especie, p, c); break;
        }
        c.Volver();
    }

    static double Mezcla(double a, double b, double t) => a + (b - a) * t;
    static V Mezcla(V a, V b, double t) => new(Mezcla(a.X, b.X, t), Mezcla(a.Y, b.Y, t));
    static V Hacia(V a, double angulo, double largo) => new(a.X + Math.Cos(angulo) * largo, a.Y + Math.Sin(angulo) * largo);
    static EllipseGeometry Ovalo(double x, double y, double rx, double ry) => new(new Rect(x - rx, y - ry, rx * 2, ry * 2));
    static StreamGeometry Forma(Action<StreamGeometryContext> como)
    {
        var g = new StreamGeometry();
        using var x = g.Open();
        como(x);
        return g;
    }

    /// <summary>Una extremidad blanda: círculos en fila unidos por lados rectos, así puede cambiar de grosor.</summary>
    static StreamGeometry Cadena(ReadOnlySpan<V> puntos, ReadOnlySpan<double> radios)
    {
        var g = new StreamGeometry();
        using var x = g.Open();
        x.SetFillRule(FillRule.NonZero);
        void Arco(V o, double r, double de, double a, bool empieza)
        {
            const int n = 10;
            for (var i = 0; i <= n; i++)
            {
                var q = Hacia(o, Mezcla(de, a, i / (double)n), r);
                if (empieza && i == 0) x.BeginFigure(q, true); else x.LineTo(q);
            }
        }
        for (var i = 0; i < puntos.Length - 1; i++)
        {
            V a = puntos[i], b = puntos[i + 1];
            double ra = radios[i], rb = radios[i + 1], d = Math.Sqrt((b.X - a.X) * (b.X - a.X) + (b.Y - a.Y) * (b.Y - a.Y));
            if (d <= Math.Abs(ra - rb) + 0.001) { Arco(ra > rb ? a : b, Math.Max(ra, rb), 0, 2 * Pi, true); Cerrar(); continue; } // uno se traga al otro
            double rumbo = Math.Atan2(b.Y - a.Y, b.X - a.X), lado = Math.Acos((ra - rb) / d);
            Arco(a, ra, rumbo + lado, rumbo - lado + 2 * Pi, true);
            Arco(b, rb, rumbo - lado, rumbo + lado, false);
            Cerrar();
        }
        void Cerrar() => x.EndFigure(true);
        return g;
    }

    /// <summary>Cada articulación gira un poco más que la anterior, así se mueve como un látigo.</summary>
    static (Geometry Toda, Geometry Punta) Cola(V de, double angulo, double curva, double meneo, double largo, double r0, double r1)
    {
        const int n = 8;
        var puntos = new V[n + 1];
        var radios = new double[n + 1];
        puntos[0] = de;
        for (var i = 0; i <= n; i++)
        {
            var f = i / (double)n;
            radios[i] = Mezcla(r0, r1, Math.Sin(Math.Min(1, f * 1.25) * Pi / 2)) * (f > 0.82 ? 1 - (f - 0.82) * 2.4 : 1);
            if (i == 0) continue;
            angulo += curva / n + meneo * f * 0.42;
            puntos[i] = Hacia(puntos[i - 1], angulo, largo / n);
        }
        return (Cadena(puntos, radios), Cadena(puntos.AsSpan(6), radios.AsSpan(6)));
    }

    static void Ojo(Lienzo c, double x, double y, double r, double cerrado, uint tinta = 0x1B1518, uint parpado = 0x1B1518)
    {
        if (cerrado > 0.6) { c.Trazo(Lienzo.Color(parpado), 0.75, g => { g.BeginFigure(new(x - r, y + 0.15), false); g.QuadraticBezierTo(new(x, y - r * 0.9), new(x + r, y + 0.15)); g.EndFigure(false); }); return; }
        var h = r * 1.18 * (1 - cerrado);
        c.Punto(x, y, r, h, Lienzo.Color(tinta));
        if (h > 0.6) c.Punto(x + r * 0.32, y + h * 0.42, r * 0.36, r * 0.36, Lienzo.Color(0xFFFFFF, 0.95));
    }

    /// <summary>Dónde va una pata: apoyada y yendo atrás; después, en el aire y hacia adelante.</summary>
    static V Pisada(double fase, double alcance, double alto)
    {
        const double apoyada = 0.58;
        var f = fase - Math.Floor(fase);
        if (f < apoyada) return new(Mezcla(alcance, -alcance, f / apoyada), 0);
        double s = (f - apoyada) / (1 - apoyada), e = s * s * (3 - 2 * s);
        return new(Mezcla(-alcance, alcance, e), Math.Sin(s * Pi) * alto);
    }

    static void Raya(StreamGeometryContext g, double x1, double y1, double x2, double y2) { g.BeginFigure(new(x1, y1), false); g.LineTo(new(x2, y2)); g.EndFigure(false); }

    // ── Gato, perro y lobo ───────────────────────────────────────────────────

    sealed record Cuerpo(double Largo, double Pata, double Cadera, double Pecho, double Grosor, double Cabeza, V Cuello, uint Claro, uint Oscuro, uint Lejos, uint Palido, uint Media, double Zancada);
    static readonly Cuerpo Gato = new(8.4, 3.7, 3.1, 2.8, 1.9, 4.3, new(2.5, 3.7), 0xFFB45C, 0xEE8A2F, 0xC96C1F, 0xFFF1DF, 0xFFF1DF, 2.7);
    static readonly Cuerpo Perro = new(9.0, 3.5, 3.2, 3.4, 2.2, 4.4, new(2.7, 4.1), 0xFFFDF8, 0xE6DCCF, 0xBFB2A4, 0xFFFFFF, 0xFFFFFF, 3.3);
    static readonly Cuerpo Lobo = new(10.2, 4.6, 3.1, 3.7, 2.0, 4.1, new(3.3, 3.5), 0x9FB0C6, 0x6B7D96, 0x4C5B71, 0xEEF3F9, 0xD5DEE9, 3.6);

    static void Cuadrupedo(Especie especie, Postura p, Lienzo c)
    {
        bool gato = especie == Especie.Gato, perro = especie == Especie.Perro;
        var q = gato ? Gato : perro ? Perro : Lobo;
        // Hombros y cadera: todo lo demás cuelga de esos dos puntos.
        double vaiven = p.Paso * Math.Sin(p.Fase * 4 * Pi) * 0.32, s = p.Sentada, l = Math.Max(p.Echada, p.Enroscada), r = p.Enroscada;
        V cadera = new(-q.Largo / 2, q.Pata + q.Cadera * 0.62 + vaiven), pecho = new(q.Largo / 2, q.Pata + q.Pecho * 0.62 - vaiven);
        cadera = Mezcla(cadera, new(-q.Largo * 0.30, q.Cadera * 0.98), s);
        pecho = Mezcla(pecho, new(q.Largo * 0.17, q.Pata + q.Pecho * 1.28), s);
        cadera = Mezcla(cadera, new(-q.Largo * 0.44, q.Cadera * 0.95), l);
        pecho = Mezcla(pecho, new(q.Largo * 0.42, q.Pecho * 0.92), l);
        cadera = Mezcla(cadera, new(-q.Largo * 0.26, q.Cadera * 1.12), r);
        pecho = Mezcla(pecho, new(q.Largo * 0.20, q.Pecho), r);
        pecho = new(pecho.X + p.Reverencia * 1.4, Mezcla(pecho.Y, q.Pecho * 0.98, p.Reverencia));
        cadera = new(cadera.X, cadera.Y + p.Reverencia * 0.7);
        if (p.Cabeceo != 0)
        {
            var m = Mezcla(cadera, pecho, 0.35);
            double cs = Math.Cos(p.Cabeceo), sn = Math.Sin(p.Cabeceo);
            V Gira(V a) => new(m.X + (a.X - m.X) * cs - (a.Y - m.Y) * sn, m.Y + (a.X - m.X) * sn + (a.Y - m.Y) * cs);
            (cadera, pecho) = (Gira(cadera), Gira(pecho));
        }

        if (r < 0.5)
        {
            var raiz = new V(cadera.X - q.Cadera * 0.72, cadera.Y + q.Cadera * 0.42);
            var (toda, punta) = gato ? Cola(raiz, 2.75 - p.Cola + s * 0.35, -1.5 - p.Cola * 0.5, p.Meneo, 11.5, 1.15, 0.95)
                : perro ? Cola(raiz, 2.35 - p.Cola * 0.6, -1.0, p.Meneo, 7.4, 1.35, 1.15) : Cola(raiz, 3.75 - p.Cola * 1.15, -0.35, p.Meneo, 9.6, 1.3, 2.25);
            c.Llenar(toda, perro ? 0xA9673A : q.Claro, perro ? 0x8E512B : q.Oscuro);
            c.Llenar(punta, gato ? 0xD9741F : q.Palido, gato ? 0xC9641A : q.Palido);
        }

        void Pata(bool delante, bool cerca)
        {
            var turno = cerca ? 0.0 : 0.5;
            var propia = delante ? pecho : cadera;
            var fase = p.Fase + Mezcla(delante ? turno + 0.25 : turno, delante ? 0.42 + turno * 0.16 : turno * 0.16, p.Juntas);
            var g = Pisada(fase, q.Zancada * p.Paso * Mezcla(1, 1.5, p.Juntas), 2.1 * p.Paso);
            var dx = (delante ? 0.7 : -0.5) + (cerca ? 0.55 : -0.75);
            var arriba = new V(propia.X + dx, propia.Y - (delante ? q.Pecho : q.Cadera) * 0.30);
            double tx = propia.X + dx + (delante ? 0.2 : -0.1) + g.X, ty = 0.85 + g.Y;
            if (p.Altura > 0.4) { tx += (delante ? 1 : -1) * Math.Min(2.6, p.Altura * 0.5); ty += Math.Min(1.6, p.Altura * 0.3); }
            if (delante)
            {
                tx = Mezcla(tx, pecho.X + (cerca ? 1.5 : 0.5), s);
                tx = Mezcla(tx, pecho.X + 3.4 + (cerca ? 0.5 : -0.4), Math.Max(l, p.Reverencia));
                if (cerca && p.Pata > 0) (tx, ty) = (Mezcla(tx, pecho.X + q.Cuello.X + 2.2, p.Pata), Mezcla(ty, pecho.Y + 1.4, p.Pata)); // a la boca
            }
            else
            {
                tx = Mezcla(tx, cadera.X + 3.5 + (cerca ? 0.3 : -0.5), Math.Max(s, l));
                arriba = Mezcla(arriba, new(cadera.X + 0.4, cadera.Y * 0.8), Math.Max(s, l));
            }
            var pie = new V(tx, ty);
            var rodilla = new V((arriba.X + tx) / 2 + (delante ? 0.35 : -0.75) * (1 - Math.Max(s, l)) + g.Y * (delante ? 0.55 : -0.25), (arriba.Y + ty) / 2 + 0.15);
            var w = q.Grosor / 2;
            c.Llenar(Cadena([arriba, rodilla, pie], [w * 1.25, w * 1.02, w * 0.92]), cerca ? q.Oscuro : q.Lejos);
            var media = cerca ? q.Media : q.Lejos;
            c.Llenar(Cadena([Mezcla(rodilla, pie, 0.72), pie], [w * 0.98, w * 0.98]), media);
            c.Punto(tx + 0.45, ty - 0.12, w * 1.22, w * 0.86, Lienzo.Color(media));
        }
        Pata(false, false); Pata(true, false);

        var medio = new V((cadera.X + pecho.X) / 2, (cadera.Y + pecho.Y) / 2 + 0.15 + r * 0.7);
        var cuerpo = Cadena([cadera, medio, pecho], [q.Cadera, (q.Cadera + q.Pecho) / 2 * (gato ? 0.93 : 0.95) + r * 0.5, q.Pecho]);
        var parada = s < 0.5 && l < 0.5;
        if (parada) Pata(false, true);
        c.Llenar(cuerpo, q.Claro, q.Oscuro);
        c.Guardar(); c.Recortar(cuerpo);
        if (gato)
            c.Trazo(Lienzo.Color(0xD06C1C, 0.85), 0.95, x =>
            {
                double nx = -(pecho.Y - cadera.Y), ny = pecho.X - cadera.X, n = Math.Max(0.01, Math.Sqrt(nx * nx + ny * ny));
                for (var i = 0; i < 3; i++) { var a = Mezcla(cadera, pecho, 0.12 + i * 0.27); Raya(x, a.X + nx / n * 4, a.Y + ny / n * 4, a.X + nx / n * 0.9 - 0.3, a.Y + ny / n * 0.9); }
            });
        else if (perro) c.Punto(Mezcla(cadera.X, pecho.X, 0.22), Mezcla(cadera.Y, pecho.Y, 0.22) + 1.6, 3.3, 2.5, Lienzo.Color(0xA9673A));
        else c.Llenar(Cadena([new(cadera.X, cadera.Y + 2.4), new(medio.X, medio.Y + 2.6), new(pecho.X, pecho.Y + 2.9)], [1.5, 1.7, 1.9]), 0x5C6D86, 0x5C6D86, 0.9, 0.55);
        c.Punto(pecho.X + 1.5, pecho.Y - 1.1, 2.4, 2.9, Lienzo.Color(q.Palido, gato ? 0.95 : 1));
        c.Volver();
        if (!parada)
        {
            Pata(false, true);
            c.Punto(cadera.X + 0.7, cadera.Y - 0.1, q.Cadera * 0.92, q.Cadera * 0.95, Lienzo.Color(q.Oscuro));
        }
        Pata(true, true);
        if (r >= 0.5) // la cola, alrededor
            c.Llenar(Cadena([new(cadera.X - 2.2, 2.2), new(cadera.X + 0.5, 1.2), new(pecho.X, 1.0), new(pecho.X + 3, 1.5)], gato ? [1.1, 1.15, 1.1, 0.9] : [1.3, 1.8, 1.8, 1.2]), perro ? 0xA9673A : q.Claro, perro ? 0x8E512B : q.Oscuro);

        var h = new V(pecho.X + q.Cuello.X + p.Adelante, pecho.Y + q.Cuello.Y - p.Baja);
        h = Mezcla(h, new(pecho.X + q.Cuello.X * 0.55, pecho.Y + q.Cuello.Y * 0.98 - p.Baja), s);
        h = Mezcla(h, new(pecho.X + 2.8, q.Cabeza * 0.86), Math.Max(0, l - s * 0.2) * (0.45 + 0.55 * p.Ojos));
        h = Mezcla(h, new(pecho.X + 1.9, q.Cabeza * 0.92), r);
        h = new(h.X, Math.Max(h.Y, q.Cabeza * 0.80));
        var nuca = new V(pecho.X + 0.3, pecho.Y + 0.5);
        if (!gato || s > 0.2) c.Llenar(Cadena([nuca, h], [q.Pecho * 0.78, q.Cabeza * 0.62]), q.Claro, q.Oscuro);
        if (perro && r < 0.5) // collar
        {
            var n = Mezcla(nuca, h, 0.42);
            c.Trazo(Lienzo.Color(0xF0483E), 1.25, x => { x.BeginFigure(new(n.X - 2.3, n.Y + 0.9), false); x.QuadraticBezierTo(new(n.X + 0.6, n.Y - 1.1), new(n.X + 2.5, n.Y - 1.0)); x.EndFigure(false); });
            c.Punto(n.X + 1.9, n.Y - 1.8, 0.75, 0.75, Lienzo.Color(0xFFCF4A));
        }
        c.Guardar(); c.Mover(h.X, h.Y); c.Girar(p.Mirada);
        if (gato) CabezaGato(q, p, c); else if (perro) CabezaPerro(q, p, c); else CabezaLobo(q, p, c);
        c.Volver();
        if (p.Pata > 0.5) Pata(true, true);
    }

    static void Oreja(Lienzo c, double x, double y, double w, double h, double cae, uint color, uint? dentro)
    {
        StreamGeometry Tri(double k) => Forma(g =>
        {
            g.BeginFigure(new(x - w * k, y), true);
            g.QuadraticBezierTo(new(x - w * 0.72 * k + cae * 0.4, y + h * 0.72 * k), new(x + cae, y + h * k));
            g.QuadraticBezierTo(new(x + w * 0.8 * k + cae * 0.4, y + h * 0.62 * k), new(x + w * k, y - 0.3));
            g.EndFigure(true);
        });
        c.Llenar(Tri(1), color);
        if (dentro is { } d) c.Llenar(Tri(0.55), d);
    }

    static void CabezaGato(Cuerpo q, Postura p, Lienzo c)
    {
        var e = p.Orejas * 0.5;
        Oreja(c, -2.0, 2.3, 1.75, 3.7, -0.7 + e, q.Oscuro, 0xF7A7A0);
        Oreja(c, 2.0, 2.4, 1.75, 3.7, 0.6 + e, q.Claro, 0xFFBFB6);
        c.Llenar(Ovalo(0, 0, 4.55, 3.85), q.Claro, q.Oscuro);
        c.Trazo(Lienzo.Color(0xD06C1C), 0.8, g => { foreach (var x in new[] { -0.6, 0.6, 1.8 }) Raya(g, x, 3.55, x + 0.05, 2.3); });
        c.Punto(1.5, -1.5, 2.25, 1.6, Lienzo.Color(q.Palido));
        Ojo(c, -0.75, 0.35, 0.92, p.Ojos); Ojo(c, 3.05, 0.35, 0.86, p.Ojos);
        c.Punto(1.45, -0.72, 0.62, 0.45, Lienzo.Color(0xF0797A));
        if (p.Boca > 0.15) c.Punto(1.5, -1.95, 0.75, 0.95 * p.Boca, Lienzo.Color(0x8C2F39));
        if (p.Lengua > 0.1) c.Punto(1.7, -2.1 - 0.5 * p.Lengua, 0.7, 0.9 * p.Lengua, Lienzo.Color(0xFF8FA0));
        c.Trazo(Lienzo.Color(0xFFFFFF, 0.55), 0.32, g => { foreach (var (y, d) in new[] { (-0.9, 0.45), (-1.6, -0.35) }) { Raya(g, -1.0, y, -4.6, y + d); Raya(g, 3.6, y, 6.0, y + d); } });
    }

    static void CabezaPerro(Cuerpo q, Postura p, Lienzo c)
    {
        const uint cafe = 0xA9673A, oscuro = 0x8E512B;
        void Caida(double x, double lado, uint a, uint b)
        {
            var sube = p.Orejas * 2.6;
            c.Llenar(Cadena([new(x, 2.9), new(x + lado * 1.7, 1.9 + sube * 0.7), new(x + lado * 2.1, -1.3 + sube * 1.6)], [1.2, 1.55, 1.35]), a, b);
        }
        Caida(2.5, 0.75, oscuro, oscuro);
        var craneo = Ovalo(0, 0.1, 4.3, 3.95);
        c.Llenar(craneo, q.Claro, q.Oscuro);
        c.Guardar(); c.Recortar(craneo);
        c.Punto(-2.1, 1.5, 3.1, 3.1, Lienzo.Color(cafe)); c.Punto(4.0, 1.9, 1.7, 2.6, Lienzo.Color(cafe));
        c.Volver();
        if (p.Boca > 0.1) c.Punto(3.1, -2.2 - p.Boca * 0.5, 1.6, 1.0 + p.Boca * 0.4, Lienzo.Color(0x7D2C34));
        if (p.Lengua > 0.1) c.Llenar(Cadena([new(3.2, -2.1), new(3.5, -2.6 - 2.0 * p.Lengua)], [0.85, 0.95]), 0xFF93A2, 0xF4697D);
        c.Llenar(Ovalo(3.0, -0.95, 2.75, 1.85), 0xFFFFFF, 0xEFE7DC);
        c.Punto(4.85, -0.05, 1.0, 0.8, Lienzo.Color(0x2A1F22)); c.Punto(5.0, 0.25, 0.3, 0.18, Lienzo.Color(0xFFFFFF, 0.7));
        Ojo(c, -0.35, 0.85, 0.95, p.Ojos, parpado: 0x2A1A12); Ojo(c, 3.1, 1.3, 0.85, p.Ojos, parpado: 0x2A1A12);
        Caida(-2.3, -0.85, cafe, oscuro);
    }

    static void CabezaLobo(Cuerpo q, Postura p, Lienzo c)
    {
        double e = p.Orejas * 0.6, abre = p.Boca;
        Oreja(c, -1.0, 2.3, 1.45, 4.0, -0.5 + e, 0x4C5B71, null);
        Oreja(c, 1.5, 2.2, 1.45, 4.0, 0.1 + e, q.Oscuro, 0x3F4C60);
        foreach (var (x, y, r) in new[] { (-3.1, -1.2, 2.0), (-2.2, -2.5, 1.9), (-3.3, 0.6, 1.8) }) c.Punto(x, y, r, r, Lienzo.Color(q.Oscuro));
        c.Llenar(Ovalo(0, 0, 3.95, 3.45), q.Claro, q.Oscuro);
        c.Punto(-0.7, -1.9, 2.7, 1.5, Lienzo.Color(q.Palido));
        if (abre > 0.1)
        {
            c.Llenar(Forma(g => { g.BeginFigure(new(1.2, -1.4), true); g.LineTo(new(6.0, -1.6 - abre * 1.6)); g.QuadraticBezierTo(new(3.6, -4.2), new(1.0, -3.2)); g.EndFigure(true); }), 0xDCE5EF, 0xC3CEDB);
            c.Punto(3.2, -1.7 - abre * 0.4, 1.9, 0.75 * abre, Lienzo.Color(0x7D2C34));
        }
        c.Llenar(Forma(g =>
        {
            g.BeginFigure(new(1.4, 1.5), true); g.QuadraticBezierTo(new(4.2, 1.0), new(7.1, -0.3)); g.QuadraticBezierTo(new(7.4, -1.6), new(5.9, -1.75));
            g.QuadraticBezierTo(new(3.4, -2.6), new(0.8, -2.4)); g.EndFigure(true);
        }), q.Claro, q.Palido);
        c.Punto(6.75, -0.35, 0.92, 0.74, Lienzo.Color(0x20242C)); c.Punto(6.9, -0.08, 0.28, 0.16, Lienzo.Color(0xFFFFFF, 0.6));
        c.Punto(1.55, 0.65, 1.25, 0.95, Lienzo.Color(0xE8EEF6, 0.85));
        if (p.Ojos > 0.6) { Ojo(c, 1.6, 0.6, 0.85, p.Ojos); return; }
        c.Punto(1.6, 0.6, 0.9, 0.85 * (1 - p.Ojos), Lienzo.Color(0xFFC53D)); c.Punto(1.8, 0.6, 0.46, 0.6 * (1 - p.Ojos), Lienzo.Color(0x1B1518)); c.Punto(1.95, 0.85, 0.2, 0.2, Lienzo.Color(0xFFFFFF));
    }

    // ── Conejo ───────────────────────────────────────────────────────────────

    static void Conejo(Postura p, Lienzo c)
    {
        const uint claro = 0xF3EBF4, bajo = 0xCDBFD3, lejos = 0xA797AF, palido = 0xFFFBFF, rosa = 0xF6A9B8;
        double s = p.Sentada, aire = Math.Min(1, p.Altura / 3), cs = Math.Cos(p.Cabeceo), sn = Math.Sin(p.Cabeceo);
        V Gira(double x, double y) => new(x * cs - (y - 4) * sn, 4 + x * sn + (y - 4) * cs);
        var cadera = Gira(-2.6 + s, 4.0) - new V(0, p.Echada * 0.6);
        var pecho = Gira(2.2 - s * 1.6, 4.3 + s * 2.6) - new V(0, p.Echada * 1.4);
        c.Punto(cadera.X - 3.8, cadera.Y + 0.7 + p.Meneo, 1.75, 1.75, Lienzo.Color(palido));
        void Atras(bool cerca)
        {
            var o = cerca ? 0.4 : -0.7;
            var talon = Mezcla(new V(cadera.X - 0.6 + o, 1.0), new V(cadera.X - 3.4 + o, cadera.Y - 3.0), aire);
            var pie = Mezcla(new V(talon.X + 3.4, 0.85), new V(talon.X - 2.0, talon.Y - 1.2), aire);
            c.Llenar(Cadena([new(cadera.X + o * 0.4, cadera.Y - 0.6), talon], [1.7, 1.0]), cerca ? bajo : lejos);
            c.Llenar(Cadena([talon, pie], [0.95, 0.9]), cerca ? palido : lejos);
        }
        void Delante(bool cerca)
        {
            var o = cerca ? 0.5 : -0.5;
            var pie = Mezcla(new V(pecho.X + 0.9 + o, 0.85), new V(pecho.X + 3.0 + o, pecho.Y - 2.6), aire);
            pie = Mezcla(pie, new(pecho.X + 1.9 + o, pecho.Y - 0.6), Math.Max(s * 0.9, 0) * (1 - p.Pata));
            pie = Mezcla(pie, new(pecho.X + 3.0 + o, pecho.Y + 2.1), p.Pata);
            c.Llenar(Cadena([new(pecho.X + 0.6 + o * 0.5, pecho.Y - 0.9), pie], [1.05, 0.85]), cerca ? bajo : lejos, cerca ? palido : lejos);
        }
        Atras(false); Delante(false);
        var cuerpo = Cadena([cadera, pecho], [3.75, 2.95]);
        c.Llenar(cuerpo, claro, bajo);
        c.Guardar(); c.Recortar(cuerpo); c.Punto(pecho.X + 1.4, pecho.Y - 1.2, 2.2, 2.9, Lienzo.Color(palido)); c.Volver();
        c.Punto(cadera.X + 0.3, cadera.Y - 0.7, 2.7, 2.6, Lienzo.Color(bajo)); c.Punto(cadera.X + 0.2, cadera.Y - 0.3, 2.5, 2.3, Lienzo.Color(0xDDD1E1));
        Atras(true);

        c.Guardar(); c.Mover(pecho.X + 2.3 + p.Adelante - s * 0.6 - p.Echada * 0.2, pecho.Y + 3.6 - p.Baja); c.Girar(p.Mirada);
        // Las orejas se quedan atrás en el salto y se pasan de largo al caer.
        void Larga(double x, double a, uint color, bool dentro)
        {
            var angulo = 1.75 - p.Orejas * 1.05 + a;
            V raiz = new(x, 2.6), punta = Hacia(raiz, angulo, 7.4), dobla = Hacia(raiz, angulo - 0.16, 4);
            c.Llenar(Cadena([raiz, dobla, punta], [0.95, 1.55, 0.85]), color);
            if (dentro) c.Llenar(Cadena([Mezcla(raiz, dobla, 0.35), dobla, Mezcla(dobla, punta, 0.7)], [0.4, 0.8, 0.4]), rosa);
        }
        Larga(-0.1, -0.22, bajo, false); Larga(-1.3, 0.16, claro, true);
        c.Llenar(Ovalo(0, 0, 4.0, 3.55), claro, bajo);
        c.Punto(2.4, -1.25, 1.95, 1.5, Lienzo.Color(palido)); c.Punto(0.35, -1.35, 1.1, 0.7, Lienzo.Color(0xF9B9C6, 0.75));
        Ojo(c, 1.0, 0.55, 1.0, p.Ojos, 0x2B1B2C, 0x4A3650);
        c.Punto(3.75, -0.45 + p.Boca * 0.35, 0.62, 0.48, Lienzo.Color(0xEF7C93));
        c.Volver();
        Delante(true);
    }

    // ── Loro ─────────────────────────────────────────────────────────────────

    static void Loro(Postura p, Lienzo c)
    {
        const uint rojo = 0xFF5A4B, hondo = 0xD92F33, amarillo = 0xFFC93C, azul = 0x3D8BFF, marino = 0x2560D6;
        var vuela = p.Ala;
        c.Guardar();
        c.Mover(0, 7.2); c.Girar(-vuela * 0.95 + p.Cabeceo + p.Balanceo * 0.3); c.Mover(0, -7.2);
        void Ala(bool cerca)
        {
            var raiz = new V(0.4, 9.0);
            var golpe = p.Aleteo + (cerca ? 0 : 0.18);
            for (var i = 5; i >= 0; i--)
            {
                var f = i / 5.0;
                var punta = Hacia(raiz, Pi + 0.95 - (golpe + 0.35) * 1.15 - f * 0.62 * vuela, (11.0 - f * 4.0) * (0.35 + 0.65 * vuela));
                var a = !cerca ? marino : f < 0.35 ? azul : f < 0.7 ? amarillo : rojo;
                c.Llenar(Cadena([raiz, Mezcla(raiz, punta, 0.55), punta], [1.6, 1.75, 0.8]), a, cerca && f >= 0.35 ? a : marino);
            }
            c.Punto(raiz.X, raiz.Y, 2.2, 2.0, Lienzo.Color(cerca ? rojo : marino));
        }
        if (vuela > 0.25) Ala(false);
        foreach (var (dx, largo, color) in new[] { (-0.6, 8.6, marino), (0.1, 7.8, azul), (0.8, 6.4, hondo) })
        {
            var a = 4.05 + p.Cola * 0.35 + p.Meneo * 0.2 - vuela * 0.55;
            c.Llenar(Cadena([new(-1.4 + dx, 5.2), new(-1.4 + dx + Math.Cos(a) * largo, Math.Max(0.7 - vuela * 6, 5.2 + Math.Sin(a) * largo))], [1.35, 0.75]), color);
        }
        if (vuela < 0.6)
            c.Trazo(Lienzo.Color(0x8D93A3), 1.0, t =>
            {
                foreach (var (x, o) in new[] { (-0.6, 0.5), (1.4, 0.0) }) { var g = Pisada(p.Fase + o, 1.5 * p.Paso, 1.6 * p.Paso); Raya(t, x, 3.4, x + g.X, 0.6 + g.Y); Raya(t, x + g.X - 0.9, 0.5 + g.Y, x + g.X + 1.4, 0.5 + g.Y); }
            });
        c.Llenar(Cadena([new(-0.5, 5.2), new(0.5, 8.3), new(1.0, 10.6)], [3.0, 3.35, 2.7]), rojo, hondo);
        if (vuela <= 0.25)
        {
            var w = new V(-0.9, 8.9);
            c.Llenar(Cadena([w, new(-2.1, 6.0), new(-3.3, 3.0)], [2.15, 2.0, 0.8]), azul, marino);
            c.Llenar(Cadena([w, new(-1.6, 6.8)], [2.0, 1.65]), amarillo, 0xF0A92B);
            c.Llenar(Cadena([new(-0.8, 9.4), new(-1.1, 8.2)], [1.95, 1.75]), rojo, hondo);
        }
        else Ala(true);
        c.Volver();

        // La cabeza queda derecha aunque el cuerpo se incline, como en un pájaro.
        double g2 = -vuela * 0.95 + p.Cabeceo, rx = 1.4 + p.Adelante, ry = 5.6 - p.Baja;
        c.Guardar();
        c.Mover(rx * Math.Cos(g2) - ry * Math.Sin(g2), 7.2 + rx * Math.Sin(g2) + ry * Math.Cos(g2)); c.Girar(p.Mirada);
        if (p.Orejas > 0.2) foreach (var (a, largo) in new[] { (2.2, 3.6), (1.9, 4.2), (1.6, 3.6) }) c.Llenar(Cadena([new(-0.8, 2.4), Hacia(new(-0.8, 2.4), a, largo * p.Orejas)], [0.9, 0.5]), amarillo);
        c.Llenar(Ovalo(0, 0, 3.6, 3.45), rojo, hondo);
        c.Llenar(Forma(b => { b.BeginFigure(new(2.3, -0.9), true); b.QuadraticBezierTo(new(4.0, -0.8 - p.Boca * 0.4), new(4.6, -2.0 - p.Boca * 1.3)); b.QuadraticBezierTo(new(3.2, -3.1 - p.Boca), new(1.9, -2.5)); b.EndFigure(true); }), 0x3A3F4C, 0x262A34);
        c.Llenar(Forma(b => { b.BeginFigure(new(2.2, 1.7), true); b.CubicBezierTo(new(5.0, 2.2), new(6.4, -0.2), new(5.5, -2.4)); b.QuadraticBezierTo(new(4.2, -0.9), new(2.3, -1.0)); b.EndFigure(true); }), 0xFFF6E6, 0xE9D8BC);
        c.Punto(1.25, 0.1, 1.85, 1.75, Lienzo.Color(0xFFF9F2));
        Ojo(c, 1.15, 0.45, 0.88, p.Ojos);
        c.Volver();
    }

    // ── Pingüino ─────────────────────────────────────────────────────────────

    static void Pinguino(Postura p, Lienzo c)
    {
        const uint claro = 0x6E88B4, bajo = 0x465C86, oscuro = 0x3A4D73, naranja = 0xFFA62E;
        var g = p.Panza;
        // Las patas quedan planas en el piso mientras el cuerpo se mece.
        if (g < 0.5)
            foreach (var (x, o) in new[] { (-1.7, 0.0), (1.7, 0.5) }) { var f = Pisada(p.Fase + o, 1.7 * p.Paso, 1.5 * p.Paso); c.Punto(x + f.X + 0.5, 0.75 + f.Y, 1.85, 0.85, Lienzo.Color(naranja)); }
        void Inclinar() { c.Guardar(); c.Girar(p.Balanceo + p.Cabeceo); c.Mover(-g * 5.8, g * 3.7); c.Girar(-g * Pi / 2 * 0.97); }
        void Aleta(bool cerca)
        {
            double a = cerca ? -(1.95 - p.Aleteo * 1.25 - g * 0.1) : -(1.2 + p.Aleteo * 1.2), x = cerca ? -2.5 : 3.5;
            c.Llenar(Cadena([new(x, 8.6), Hacia(new(x, 8.6), a, 5.2)], [1.25, 0.75]), cerca ? oscuro : bajo, oscuro);
        }
        Inclinar();
        if (g >= 0.5) foreach (var x in new[] { -1.3, 1.5 }) c.Llenar(Cadena([new(x, 1.0), new(x + 0.2, -1.4 + p.Meneo * 1.4 * (x > 0 ? 1 : -1))], [0.95, 1.15]), naranja);
        c.Punto(-3.1, 1.7, 1.5, 0.9, Lienzo.Color(oscuro));
        Aleta(false);
        var cuerpo = Cadena([new(0, 4.9), new(0.1, 8.2), new(0.5, 12.3)], [4.5, 4.1, 3.45]);
        c.Llenar(cuerpo, claro, bajo);
        c.Guardar(); c.Recortar(cuerpo); c.Llenar(Cadena([new(1.7, 4.2), new(1.9, 8.3)], [3.75, 3.1]), 0xFFFFFF, 0xDDE7F5); c.Volver();
        c.Mover(0.5, 12.4 - p.Baja); c.Girar(p.Mirada + g * 1.42);
        c.Llenar(Ovalo(0, 0.1, 3.6, 3.45), claro, bajo);
        c.Punto(1.55, -0.55, 2.0, 2.0, Lienzo.Color(0xFFFFFF)); c.Punto(0.55, -1.0, 1.0, 0.75, Lienzo.Color(0xFFC2A8, 0.9));
        Ojo(c, 1.35, 0.35, 0.92, p.Ojos);
        if (p.Boca > 0.1) c.Llenar(Forma(b => { b.BeginFigure(new(2.7, -0.9), true); b.LineTo(new(5.0, -1.2 - p.Boca * 1.1)); b.LineTo(new(2.5, -1.7)); b.EndFigure(true); }), 0xE58A1C);
        c.Llenar(Forma(b => { b.BeginFigure(new(2.8, 0.45), true); b.QuadraticBezierTo(new(5.0, 0.2), new(5.9, -0.85)); b.QuadraticBezierTo(new(4.0, -1.3), new(2.6, -1.2)); b.EndFigure(true); }), 0xFFBE55, naranja);
        c.Volver();
        Inclinar(); Aleta(true); c.Volver();
    }
}
