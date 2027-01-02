namespace Islote.Nucleo;

// Portado de Veylit (Pets.swift, MIT; ver AVISOS.md). Aquí está lo que hace cada mascota, sin dibujo ni reloj propio.

public enum Especie { Gato, Perro, Lobo, Loro, Conejo, Pinguino }

/// <summary>Una postura: unos pocos números. Como la conducta sólo cambia números, cualquier postura se funde con otra.</summary>
public sealed class Postura
{
    const int Lentos = 15, Todos = 23; // los primeros se acomodan despacio; el resto reacciona enseguida
    readonly double[] _v = new double[Todos];
    /// <summary>Cuántas zancadas lleva. Nunca se funde.</summary>
    public double Fase;
    public double Paso { get => _v[0]; set => _v[0] = value; }        // largo de la zancada: 0 quieta, 1 caminando
    public double Juntas { get => _v[1]; set => _v[1] = value; }      // 0 las patas se turnan, 1 de a pares
    public double Sentada { get => _v[2]; set => _v[2] = value; }
    public double Echada { get => _v[3]; set => _v[3] = value; }
    public double Enroscada { get => _v[4]; set => _v[4] = value; }
    public double Reverencia { get => _v[5]; set => _v[5] = value; }  // pecho abajo, cola arriba
    public double Mirada { get => _v[6]; set => _v[6] = value; }      // cabeza, en radianes, + arriba
    public double Baja { get => _v[7]; set => _v[7] = value; }        // cabeza agachada
    public double Adelante { get => _v[8]; set => _v[8] = value; }    // cabeza hacia adelante
    public double Cola { get => _v[9]; set => _v[9] = value; }
    public double Pata { get => _v[10]; set => _v[10] = value; }      // pata delantera a la boca
    public double Orejas { get => _v[11]; set => _v[11] = value; }    // + atentas, − atrás
    public double Ala { get => _v[12]; set => _v[12] = value; }       // 0 plegada, 1 abierta
    public double Panza { get => _v[13]; set => _v[13] = value; }     // deslizándose
    public double Lengua { get => _v[14]; set => _v[14] = value; }
    public double Altura { get => _v[15]; set => _v[15] = value; }    // despegada del piso
    public double Cabeceo { get => _v[16]; set => _v[16] = value; }   // todo el cuerpo, + nariz arriba
    public double Balanceo { get => _v[17]; set => _v[17] = value; }
    public double Aplaste { get => _v[18]; set => _v[18] = value; }   // + más chata, − más alta
    public double Ojos { get => _v[19]; set => _v[19] = value; }      // 1 cerrados
    public double Boca { get => _v[20]; set => _v[20] = value; }
    public double Meneo { get => _v[21]; set => _v[21] = value; }
    public double Aleteo { get => _v[22]; set => _v[22] = value; }    // −1 abajo … 1 arriba

    public Postura Copia() { var p = new Postura { Fase = Fase }; _v.CopyTo(p._v, 0); return p; }
    public void Acercar(Postura meta, double dt)
    {
        double lento = 1 - Math.Exp(-dt * 9), rapido = 1 - Math.Exp(-dt * 34);
        for (var i = 0; i < Todos; i++) _v[i] += (meta._v[i] - _v[i]) * (i < Lentos ? lento : rapido);
        Fase = meta.Fase;
    }
    public bool Cerca(Postura o) { for (var i = 0; i < Todos; i++) if (Math.Abs(_v[i] - o._v[i]) >= 0.012) return false; return true; }
}

/// <summary>Un guion corto de pasos, uno tras otro. Con el mismo azar hace siempre lo mismo, así se prueba.</summary>
public sealed class Mascota(Especie especie, Random? azar = null)
{
    enum Marcha { Paseo, Trote, Carrera, Acecho, Galope, Saltos, Anadeo, Panza, Vuelo, DeLado }
    abstract record Acto;
    sealed record Ir(double A, Marcha Como) : Acto;
    sealed record Hacer(double Dura, Action<Postura, double, double> Que) : Acto; // postura, 0…1, segundos
    sealed record Descansar(double Dura) : Acto;
    sealed record Quedar(Action<Postura> Como) : Acto; // cómo se sostiene desde ahora
    sealed record Voltear(double Lado) : Acto;
    sealed record Irse : Acto;

    const double Medio = 17; // media mascota: lejos de las esquinas redondas
    const double Pi = Math.PI;
    readonly Random _azar = azar ?? Random.Shared;

    public Especie Especie { get; } = especie;
    public Postura Postura { get; private set; } = new();
    public double Ancho { get; set; } = 150;
    /// <summary>Un techo bajo: los saltos y vuelos van cortos.</summary>
    public bool TechoBajo { get; set; } = true;
    public double X { get; private set; } = 20;
    /// <summary>Hacia dónde está vuelta, de −1 a 1; en el medio mientras gira.</summary>
    public double Lado { get; private set; } = 1;
    public bool Dormida { get; private set; }
    public bool DeVisita { get; private set; }
    public bool SeFue { get; private set; }
    /// <summary>Segundos hasta que tenga algo que hacer. Antes no hay nada que dibujar.</summary>
    public double Pausa { get; private set; }
    public Func<bool> NadieEsta { get; set; } = () => false;
    public bool Animada { get; set; }

    Postura _base = new();
    double _giro = 1, _velocidad, _reloj, _empezo, _desde, _proximoPaseo = 6;
    readonly Queue<Acto> _actos = new();
    Acto? _acto;
    int _ultimo = -1;

    double Al(double a, double b) => a + (b - a) * _azar.NextDouble();
    bool Quiza(double p) => _azar.NextDouble() < p;
    double Derecha => Math.Max(Medio, Ancho - Medio);
    bool EnLaIzquierda => X < Ancho / 2;

    void Poner(params IEnumerable<Acto> actos) { _actos.Clear(); foreach (var a in actos) _actos.Enqueue(a); }

    public void Acomodar()
    {
        _actos.Clear(); _acto = null; SeFue = DeVisita = false; Pausa = _velocidad = 0;
        X = Math.Clamp(X, Medio, Derecha);
        Postura = _base.Copia();
    }

    /// <summary>Quieta, para quien pidió menos movimiento.</summary>
    public void Congelar()
    {
        Acomodar();
        _base = new() { Sentada = Especie is Especie.Loro or Especie.Pinguino ? 0 : 1 };
        Postura = _base.Copia(); _giro = Lado = 1; Pausa = double.PositiveInfinity;
    }

    public void Saludar() { Pausa = 0; _proximoPaseo = _reloj + 1.2; }

    /// <summary>Entra por un lado y sale por el otro.</summary>
    public void Visitar(bool musica)
    {
        SeFue = Dormida = false; DeVisita = true; _base = new(); Postura = new(); Pausa = _velocidad = 0; _acto = null;
        var izquierda = Quiza(0.5);
        double inicio = izquierda ? -22 : Ancho + 22, fin = izquierda ? Ancho + 22 : -22;
        X = inicio; _giro = Lado = izquierda ? 1 : -1;
        var (entra, sale) = Especie switch
        {
            Especie.Gato => (Marcha.Paseo, Marcha.Paseo), Especie.Perro => (Marcha.Carrera, Marcha.Carrera), Especie.Lobo => (Marcha.Acecho, Marcha.Galope),
            Especie.Loro => (Marcha.Vuelo, Marcha.Vuelo), Especie.Conejo => (Marcha.Saltos, Marcha.Saltos), _ => (Marcha.Anadeo, Marcha.Panza),
        };
        Acto mira = new Hacer(1.5, (p, t, s) => { var h = Sostener(t); p.Mirada = 0.3 * h; p.Orejas = 0.4 * h; p.Meneo = Math.Sin(s * 9) * 0.5 * h; });
        Poner(new Ir(inicio + (fin - inicio) * Al(0.44, 0.56), entra), musica ? new Hacer(3.6, Bailar) : mira, new Ir(fin, sale), new Irse());
    }

    /// <summary>Avanza el tiempo. Dice si cambió algo en la pantalla.</summary>
    public bool Avanzar(double dt)
    {
        _reloj += dt;
        if (Pausa > 0)
        {
            Pausa = Math.Max(0, Pausa - dt);
            if (Pausa > 0) return false;
            dt = Math.Min(dt, 1 / 60.0); // lo que sobra de una espera larga no es un salto
        }
        var meta = _base.Copia();
        meta.Fase = Postura.Fase;
        if (_acto is null) Empezar(ref meta);
        if (_acto is { } a && Actuar(a, dt, meta)) _acto = null;
        if (TechoBajo && !DeVisita) meta.Altura *= 0.35;
        Postura.Acercar(meta, dt);
        var antes = Lado;
        Lado += (_giro - Lado) * (1 - Math.Exp(-dt * 16));
        if (Math.Abs(_giro - Lado) < 0.02) Lado = _giro;
        if (_acto is Descansar d && Lado == antes && Postura.Cerca(_base))
        {
            var fase = Postura.Fase;
            Postura = _base.Copia(); Postura.Fase = fase;
            Pausa = Math.Max(0.01, d.Dura - (_reloj - _empezo));
        }
        return true;
    }

    void Empezar(ref Postura meta)
    {
        if (_actos.Count == 0) Poner(SeFue ? [new Descansar(3600)] : Planear());
        while (_actos.TryDequeue(out var a))
        {
            (_empezo, _desde, _velocidad) = (_reloj, X, 0);
            switch (a)
            {
                case Quedar q: _base = new(); q.Como(_base); var fase = meta.Fase; meta = _base.Copia(); meta.Fase = fase; break;
                case Voltear v: _giro = v.Lado; break;
                case Irse: SeFue = true; break;
                default: _acto = a; return;
            }
        }
        _acto = new Descansar(0.1);
    }

    bool Actuar(Acto acto, double dt, Postura meta)
    {
        var t = _reloj - _empezo;
        switch (acto)
        {
            case Descansar d: return t >= d.Dura;
            case Hacer h: h.Que(meta, Math.Min(1, t / h.Dura), t); return t >= h.Dura;
            case Ir i: return Moverse(i.A, i.Como, t, dt, meta);
            default: return true;
        }
    }

    double Zancada => Especie switch { Especie.Gato => 2.7, Especie.Perro => 3.3, Especie.Lobo => 3.6, Especie.Pinguino => 1.7, _ => 1.5 };

    bool Moverse(double a, Marcha como, double t, double dt, Postura p)
    {
        double falta = Math.Abs(a - X), rumbo = a >= X ? 1 : -1, total = Math.Max(1, Math.Abs(a - _desde)), hecho = 1 - falta / total;
        if (como != Marcha.DeLado)
        {
            _giro = rumbo;
            if (Math.Abs(Lado - rumbo) > 0.5) return falta < 0.5; // primero gira
        }
        if (como == Marcha.Saltos)
        {
            // Todo el avance pasa en el aire: se agacha, salta y cae.
            const double ciclo = 0.42;
            double n = Math.Max(1, Math.Ceiling(total / 13)), salto = Math.Min(n - 1, Math.Floor(t / ciclo)), f = t - salto * ciclo, aire = Math.Clamp((f - 0.05) / 0.30, 0, 1);
            X = _desde + rumbo * total / n * (salto + aire);
            var vuela = aire is > 0 and < 1;
            p.Altura = Math.Sin(aire * Pi) * 4.6; p.Cabeceo = vuela ? Math.Cos(aire * Pi) * 0.34 : 0;
            p.Orejas = vuela ? -0.35 - 0.6 * (1 - aire) : 0.15; p.Aplaste = aire == 0 ? 0.10 : aire == 1 ? 0.12 : -0.05;
            if (t < n * ciclo) return false;
            X = a;
            return true;
        }
        var (tope, tiron) = como switch
        {
            Marcha.Paseo => (23.0, 90.0), Marcha.Trote => (46, 160), Marcha.Carrera => (135, 330), Marcha.Acecho => (17, 60), Marcha.Galope => (82, 190),
            Marcha.Anadeo => (16, 90), Marcha.Panza => (105, 105), Marcha.Vuelo => (88, 150), _ => (11, 90),
        };
        // Acelera, y frena a tiempo para quedar en su lugar.
        _velocidad = Math.Min(Math.Min(tope, _velocidad + tiron * dt), Math.Sqrt(2 * tiron * falta) + 3);
        var dx = Math.Min(falta, _velocidad * dt);
        X += rumbo * dx;
        double rapidez = Math.Min(1, _velocidad / tope), ciclos = 2 * Zancada / 0.58, onda = Math.Sin(Postura.Fase * 2 * Pi);
        switch (como)
        {
            case Marcha.Paseo: p.Paso = 0.5 + 0.5 * rapidez; p.Cola = 0.85; p.Meneo = Math.Sin(t * 2.1) * 0.35; p.Orejas = 0.2; break;
            case Marcha.Trote:
                p.Paso = 1.1; p.Altura = Math.Abs(onda) * 0.55; p.Cola = 0.8; p.Meneo = Math.Sin(t * 19) * 0.8; p.Orejas = 0.12 + Math.Sin(Postura.Fase * 4 * Pi) * 0.12; p.Lengua = 0.6; p.Boca = 0.5; ciclos *= 1.25; break;
            case Marcha.Carrera:
                p.Paso = 1.35; p.Juntas = 1; p.Altura = Math.Max(0, onda) * 2.4; p.Cabeceo = Math.Cos(Postura.Fase * 2 * Pi) * 0.11; p.Orejas = 0.55; p.Lengua = 0.9; p.Boca = 0.8; p.Cola = 0.4; p.Meneo = Math.Sin(t * 9) * 0.3; ciclos *= 3.1;
                if (falta < 26) { p.Cabeceo = 0.17; p.Paso = 0.3; p.Altura = 0; p.Orejas = -0.1; p.Sentada = 0.35; } // frena derrapando
                break;
            case Marcha.Acecho: p.Paso = 0.95; p.Baja = 3.4; p.Adelante = 1.3; p.Cola = -0.35; p.Orejas = 0.35; p.Echada = 0.22; p.Ojos = 0.25; p.Meneo = Math.Sin(t * 1.3) * 0.15; break;
            case Marcha.Galope: p.Paso = 1.25; p.Juntas = 0.75; p.Altura = Math.Max(0, onda) * 1.5; p.Cabeceo = Math.Cos(Postura.Fase * 2 * Pi) * 0.07; p.Cola = 0.5; p.Adelante = 0.7; p.Orejas = -0.3; ciclos *= 2.5; break;
            case Marcha.Anadeo: p.Paso = 1; p.Balanceo = onda * 0.17; p.Aleteo = -0.55 + Math.Sin(Postura.Fase * 4 * Pi) * 0.12; break;
            case Marcha.Panza: p.Panza = falta > 9 ? 1 : 0; p.Aleteo = -0.75; p.Meneo = Math.Sin(t * 14) * (1 - hecho); p.Mirada = 0.1; p.Altura = t < 0.24 ? Math.Sin(t / 0.24 * Pi) * 2.6 : 0; break;
            case Marcha.Vuelo:
                p.Ala = falta > 7 ? 1 : 0.3; p.Aleteo = Math.Sin(t * 2 * Pi * 5.2); p.Altura = Math.Min(1, t * 4) * Math.Min(1, falta / 16) * (3.0 + Math.Sin(hecho * Pi) * 2.2) + p.Aleteo * -0.5;
                p.Cabeceo = 0.16 - hecho * 0.3; p.Boca = hecho is > 0.4 and < 0.6 ? 0.8 : 0; break;
            case Marcha.DeLado: p.Paso = 1; p.Balanceo = onda * 0.14; p.Baja = Math.Abs(onda) * 0.8; break;
        }
        p.Fase = Postura.Fase + dx / (ciclos * Math.Max(0.4, p.Paso));
        return falta - dx < 0.05;
    }

    /// <summary>0 → 1 → 0, sostenido en el medio.</summary>
    static double Sostener(double t, double borde = 0.18) { var a = Math.Min(1, Math.Min(t, 1 - t) / borde); return a * a * (3 - 2 * a); }

    static readonly Acto Parpadeo = new Hacer(0.17, (p, _, _) => p.Ojos = 1), Suelta = new Quedar(_ => { });
    static readonly Acto Brinco = new Hacer(0.62, (p, t, _) =>
    {
        double a = Math.Clamp((t - 0.12) / 0.72, 0, 1), alto = Math.Sin(a * Pi);
        p.Altura = alto * 6.4; p.Balanceo = Math.Sin(a * 2 * Pi) * 0.75; p.Cabeceo = alto * 0.35; p.Orejas = -0.7 * alto; p.Aplaste = a is 0 or 1 ? 0.14 : -0.07;
    });

    IEnumerable<Acto> Planear()
    {
        if (Dormida)
        {
            if (NadieEsta()) return [new Hacer(2.6, (p, t, _) => p.Aplaste = 0.035 * Math.Sin(t * Pi)), new Descansar(9)];
            Dormida = false;
            return [.. Despertar(), new Descansar(1)];
        }
        if (!Animada && NadieEsta())
        {
            Dormida = true;
            return [new Hacer(1.5, (p, t, _) => { p.Boca = p.Ojos = Sostener(t, 0.3); p.Mirada = 0.3 * p.Boca; }), new Quedar(p =>
            {
                p.Ojos = p.Echada = 1; p.Orejas = -0.3;
                if (Especie is Especie.Gato or Especie.Perro or Especie.Lobo) p.Enroscada = 1;
                if (Especie is Especie.Pinguino or Especie.Loro) { p.Echada = 0; p.Baja = 1.4; p.Mirada = -0.45; p.Aplaste = 0.06; }
            }), new Descansar(4)];
        }
        var espera = _proximoPaseo - _reloj;
        if (espera is > 0 and < 1.3) return [new Descansar(espera + 0.02)]; // por salir: no empieza otra cosa
        if (espera <= 0)
        {
            _proximoPaseo = _reloj + (Animada ? Al(3, 6) : Al(14, 34));
            var tramo = Derecha - Medio;
            if (tramo > 60) return [Suelta, .. Cruzar(X, EnLaIzquierda ? Al(Medio + tramo * 0.6, Derecha) : Al(Medio, Medio + tramo * 0.4)), new Descansar(1)];
        }
        if (!Animada && !Quiza(0.45)) return [new Descansar(Al(2.5, 5.5)), Parpadeo, .. Quiza(0.3) ? new Acto[] { new Descansar(0.12), Parpadeo } : []];
        var gracias = Gracias();
        var i = _azar.Next(gracias.Length);
        if (i == _ultimo) i = (i + 1) % gracias.Length;
        _ultimo = i;
        return [.. gracias[i], new Descansar(Animada ? Al(0.4, 1.1) : Al(2, 6))];
    }

    IEnumerable<Acto> Despertar()
    {
        Acto bosteza = new Hacer(1.3, (p, t, _) => { var h = Sostener(t, 0.3); p.Boca = p.Ojos = h; p.Mirada = 0.35 * h; p.Lengua = h * 0.5; });
        Acto estira = new Hacer(1.6, (p, t, _) => p.Reverencia = p.Cola = p.Ojos = Sostener(t, 0.3));
        return Especie switch
        {
            Especie.Loro or Especie.Pinguino => [Suelta, bosteza, new Hacer(1, (p, t, s) => { p.Ala = 0.6 * Sostener(t); p.Aleteo = Math.Sin(s * 18); p.Orejas = Sostener(t); })],
            Especie.Conejo => [Suelta, bosteza, new Hacer(0.8, (p, _, s) => p.Orejas = Math.Sin(s * 9) * 0.3)],
            _ => [Suelta, estira, bosteza],
        };
    }

    /// <summary>Cada una cruza a su manera.</summary>
    IEnumerable<Acto> Cruzar(double a, double b)
    {
        double En(double f) => a + (b - a) * f;
        return Especie switch
        {
            // Sin apuro, y se para a mitad de camino porque puede.
            Especie.Gato => [new Ir(En(Al(0.42, 0.56)), Marcha.Paseo), new Quedar(p => { p.Sentada = 1; p.Cola = 0.2; }),
                new Hacer(2.2, (p, t, s) => { p.Mirada = 0.34 * Sostener(t); p.Orejas = 0.3; p.Meneo = Math.Sin(s * 3.2) * 0.5; p.Ojos = t is > 0.62 and < 0.7 ? 1 : 0; }), Suelta, new Ir(b, Marcha.Paseo)],
            // Sin frenos.
            Especie.Perro => [new Hacer(0.55, (p, t, s) => { p.Reverencia = Sostener(t, 0.35); p.Meneo = Math.Sin(s * 26); p.Cola = p.Lengua = 1; p.Boca = 0.8; }), new Ir(b, Marcha.Carrera),
                new Hacer(0.7, (p, _, s) => { p.Meneo = Math.Sin(s * 24); p.Cola = 0.8; p.Lengua = 1; p.Boca = 0.7; })],
            // Agachado y callado; se para a escuchar y sigue.
            Especie.Lobo => [new Ir(En(0.40), Marcha.Acecho), new Hacer(1.7, (p, t, _) => { var h = Sostener(t, 0.12); p.Mirada = Math.Sin(t * 2 * Pi) * 0.22; p.Orejas = 0.6 * h; p.Baja = -0.6 * h; p.Cola = 0.1; }), new Ir(b, Marcha.Galope)],
            Especie.Loro => [new Hacer(0.4, (p, t, _) => { p.Aplaste = 0.13 * Sostener(t, 0.4); p.Baja = p.Aplaste * 12; p.Orejas = 1; }), new Ir(b, Marcha.Vuelo),
                new Hacer(0.45, (p, t, s) => { p.Ala = 0.55 * (1 - t); p.Aleteo = Math.Sin(s * 24); p.Aplaste = 0.08 * (1 - t); p.Orejas = 1 - t; })],
            // A tirones, con un brinco porque sí.
            Especie.Conejo => [new Ir(En(0.30), Marcha.Saltos), new Hacer(0.9, (p, _, s) => { p.Boca = Math.Sin(s * 46) * 0.5 + 0.5; p.Orejas = Math.Sin(s * 5) * 0.22; }), new Ir(En(0.62), Marcha.Saltos), Brinco, new Ir(b, Marcha.Saltos)],
            // Muy lento, así que se tira de panza.
            _ => [new Ir(En(0.22), Marcha.Anadeo), new Hacer(0.35, (p, t, _) => { p.Aplaste = 0.12 * t; p.Aleteo = 0.7 * t; }), new Ir(En(0.90), Marcha.Panza),
                new Hacer(0.7, (p, t, s) => { p.Balanceo = Math.Sin(s * 30) * 0.12 * (1 - t); p.Aleteo = Math.Sin(s * 26) * (1 - t); }), new Ir(b, Marcha.Anadeo)],
        };
    }

    void Bailar(Postura p, double t, double s)
    {
        double h = Sostener(t, 0.1), pulso = s * 2 * Pi * 1.95;
        p.Aplaste = (0.07 + 0.07 * Math.Sin(pulso)) * h; p.Mirada = Math.Sin(pulso / 2) * 0.24 * h; p.Meneo = Math.Sin(pulso) * 0.8 * h; p.Cola = 0.7 * h;
        p.Orejas = (0.3 + 0.3 * Math.Sin(pulso)) * h; p.Ojos = 0.75 * h;
        if (Especie == Especie.Loro) { p.Baja = (1 + Math.Sin(pulso)) * 1.5 * h; p.Ojos = 0; }
        if (Especie == Especie.Pinguino) { p.Aleteo = Math.Sin(pulso) * h; p.Balanceo = Math.Sin(pulso / 2) * 0.17 * h; }
    }

    static Acto Sentar(double cola = 0) => new Quedar(p => { p.Sentada = 1; p.Cola = cola; });
    static Acto Echar(double cola = 0, double orejas = 0) => new Quedar(p => { p.Echada = 1; p.Cola = cola; p.Orejas = orejas; });

    /// <summary>Las costumbres de cada una, para cuando está en casa.</summary>
    Acto[][] Gracias() => Especie switch
    {
        Especie.Gato =>
        [
            [Sentar(0.1), new Descansar(0.4), new Hacer(3.4, (p, t, s) => { double h = Sostener(t, 0.12), o = Math.Sin(s * 9); p.Pata = h * (0.86 + 0.14 * o); p.Mirada = -0.26 * h + o * 0.07 * h; p.Lengua = h * Math.Max(0, o); p.Ojos = 0.8 * h; })], // se lava
            [Suelta, new Hacer(2.0, (p, t, _) => { var h = Sostener(t, 0.3); p.Reverencia = p.Ojos = h; p.Cola = 1.1 * h; p.Boca = h * 0.8; })],
            [Echar(-0.2), new Hacer(3.0, (p, _, s) => p.Meneo = Math.Sin(s * 1.7) * 0.7), Parpadeo],
            [Sentar(0.1), new Hacer(2.6, (p, t, s) => { p.Mirada = 0.5 * Sostener(t, 0.14); p.Orejas = 0.4; p.Meneo = t > 0.5 ? Math.Sin(s * 11) * 0.5 : 0; })], // vio algo
        ],
        Especie.Perro =>
        [
            [Sentar(), new Hacer(2.4, (p, _, s) => { var o = Math.Sin(s * 16); p.Meneo = Math.Sin(s * 21); p.Cola = 0.6; p.Lengua = 0.8 + 0.2 * o; p.Boca = 0.6 + 0.2 * o; p.Aplaste = 0.012 * o; })],
            [Sentar(), new Hacer(1.8, (p, t, _) => { p.Mirada = (t < 0.5 ? 0.34 : -0.26) * Sostener(t < 0.5 ? t * 2 : t * 2 - 1, 0.25); p.Orejas = 0.8; })], // ¿qué fue eso?
            [Suelta, .. Enumerable.Range(0, 5).SelectMany(i => new Acto[] { new Voltear(i % 2 == 0 ? -_giro : _giro), new Hacer(0.24, (p, t, _) => { p.Paso = p.Meneo = p.Cola = 1; p.Mirada = -0.25; p.Altura = Math.Sin(t * Pi) * 1.4; p.Boca = 0.8; }) }), // ¡la cola!
                Sentar(), new Hacer(0.9, (p, _, s) => { p.Balanceo = Math.Sin(s * 9) * 0.09; p.Lengua = 1; p.Boca = 0.7; })],
            [Suelta, new Hacer(1.5, (p, t, s) => { p.Reverencia = Sostener(t); p.Meneo = Math.Sin(s * 25); p.Cola = p.Lengua = 1; p.Boca = 0.8; })],
            [Echar(), new Hacer(2.0, (p, _, s) => p.Meneo = Math.Sin(s * 6) * 0.6), Parpadeo],
        ],
        Especie.Lobo =>
        [
            [Sentar(-0.1), new Descansar(0.35), new Hacer(3.3, (p, t, s) => { var h = Sostener(t, 0.2); p.Mirada = 0.98 * h; p.Boca = h * (0.85 + 0.15 * Math.Sin(s * 22)); p.Ojos = h; p.Orejas = -0.9 * h; p.Aplaste = -0.05 * h; p.Adelante = -0.8 * h; })], // aúlla
            [Suelta, new Hacer(2.4, (p, t, s) => { var h = Sostener(t); p.Baja = 5.2 * h; p.Adelante = 1.4 * h; p.Mirada = -0.32 * h + Math.Sin(s * 12) * 0.04 * h; p.Cola = -0.2; })], // un rastro
            [Sentar(-0.1), new Hacer(2.2, (p, t, _) => { p.Mirada = Math.Sin(t * 2 * Pi) * 0.2; p.Orejas = 0.55 * Sostener(t); })],
            [Echar(-0.4), new Hacer(1.4, (p, t, _) => { p.Ojos = 0.5 * Sostener(t); p.Meneo = Math.Sin(t * Pi) * 0.4; })],
        ],
        Especie.Loro =>
        [
            [Suelta, new Hacer(2.6, (p, t, s) => { p.Baja = (1 - Math.Cos(s * 8.5)) * 1.7; p.Adelante = p.Baja * 0.25; p.Orejas = Sostener(t); p.Meneo = Math.Sin(s * 8.5) * 0.3; })],
            [Suelta, new Hacer(2.4, (p, t, s) => { double h = Sostener(t, 0.14), o = Math.Sin(s * 13); p.Mirada = -1.25 * h + o * 0.1 * h; p.Baja = 2.6 * h; p.Adelante = -1.6 * h; p.Boca = h * Math.Max(0, o) * 0.6; p.Ojos = 0.7 * h; })],
            [Suelta, new Hacer(1.1, (p, t, s) => { var h = Sostener(t); p.Ala = 0.9 * h; p.Aleteo = Math.Sin(s * 26); p.Altura = h * 1.2; p.Orejas = h; })],
            [Suelta, new Hacer(1.7, (p, t, s) => { p.Boca = Math.Max(0, Math.Sin(s * 15)) * Sostener(t); p.Mirada = Math.Sin(s * 5) * 0.13; p.Orejas = 0.8 * Sostener(t); })], // te lo cuenta
            [Suelta, new Ir(Math.Clamp(X + (EnLaIzquierda ? 5 : -5), Medio - 3, Derecha + 3), Marcha.DeLado), new Descansar(0.5), new Ir(X, Marcha.DeLado)],
        ],
        Especie.Conejo =>
        [
            [Suelta, new Hacer(1.6, (p, _, s) => p.Boca = 0.5 + 0.5 * Math.Sin(s * 44))],
            [Sentar(), new Descansar(0.25), new Hacer(2.6, (p, t, s) => { double h = Sostener(t, 0.12), o = Math.Sin(s * 14); p.Pata = h * (0.75 + 0.25 * o); p.Mirada = -0.16 * h + o * 0.07; p.Ojos = h; p.Orejas = -0.25 * h; })],
            [Sentar(), new Hacer(2.2, (p, t, s) => { p.Mirada = 0.18 * Sostener(t); p.Orejas = Math.Sin(s * 4) * 0.25; p.Boca = 0.5 + 0.5 * Math.Sin(s * 40); })],
            [Suelta, Brinco, new Descansar(0.2)],
            [Echar(0, -0.55), new Descansar(3), Parpadeo],
        ],
        _ =>
        [
            [Suelta, new Hacer(1.7, (p, t, s) => { var h = Sostener(t); p.Aleteo = -1 + h + h * Math.Sin(s * 21); p.Aplaste = -0.05 * h; p.Mirada = 0.25 * h; p.Boca = 0.7 * h; })],
            [Suelta, new Hacer(2.3, (p, t, s) => { var h = Sostener(t); p.Mirada = -0.75 * h + Math.Sin(s * 11) * 0.07 * h; p.Baja = 1.2 * h; p.Ojos = 0.8 * h; p.Adelante = 0.4; })],
            [Suelta, new Hacer(1.6, (p, _, s) => { p.Balanceo = Math.Sin(s * 7) * 0.13; p.Aleteo = -0.6 + Math.Sin(s * 7) * 0.3; })],
            [Suelta, new Hacer(0.5, (p, t, _) => { p.Altura = Math.Sin(t * Pi) * 2.6; p.Aleteo = Math.Sin(t * Pi); p.Aplaste = t is < 0.1 or > 0.9 ? 0.1 : 0; }), new Descansar(0.15), Parpadeo],
            [Suelta, new Hacer(2.2, (p, t, _) => p.Mirada = Math.Sin(t * 2 * Pi) * 0.3)],
        ],
    };
}
