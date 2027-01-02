namespace Islote.Nucleo;

public enum Modo { Compacta, Asomo, Abierta }
public enum Que { Nada, Privado, Volumen, Brillo, Trabajo, Reloj, Reunion, Musica, Archivos }
public enum Pestana { Musica, Geeper, Calendario, Enfoque, Avisos, Archivos, Copiados, Equipo, Ajustes, Mascota, Atajos, Geepy }

/// <param name="Clave">Cambia con la canción: sirve para saber cuándo pedir otra portada.</param>
public sealed record Musica(string App, string Titulo, string Artista, bool Sonando, double Posicion, double Dura, DateTime Leida, byte[]? Portada = null)
{
    public string Clave => $"{App}\n{Titulo}\n{Artista}";
    public double PosicionEn(DateTime ahora)
    {
        var p = Posicion + (Sonando ? (ahora - Leida).TotalSeconds : 0);
        return Dura > 0 ? Math.Clamp(p, 0, Dura) : Math.Max(0, p);
    }
}

public sealed record Volumen(double Nivel, bool Mudo);
/// <param name="Propia">La pantalla de la laptop: se lee al instante y cambia con las teclas.</param>
public sealed record Brillo(string Id, string Nombre, double Nivel, bool Propia);
public sealed record Bateria(double Nivel, bool Cargando, TimeSpan? Queda);
/// <summary>Lo que avisó otra app.</summary>
/// <param name="Destino">Con qué se abre esa app, si se sabe.</param>
public sealed record AvisoDeApp(string Id, string App, string Titulo, string Texto, DateTime Cuando, string? Destino);
/// <param name="Enlace">Una página de Geeper («/trabajos») o una dirección completa.</param>
/// <param name="Abre">La pestaña a la que lleva, si no hay enlace.</param>
public sealed record Aviso(string Titulo, string Detalle, bool Error = false, string? Enlace = null, Pestana? Abre = null);
public readonly record struct Medida(double Ancho, double Alto, double Radio);
/// <summary>El hueco de la cámara en la pantalla de una laptop, en puntos y desde la izquierda de esa pantalla.</summary>
public readonly record struct Muesca(double Izquierda, double Ancho, double Alto);

/// <summary>Todo lo que sabe la isla y qué muestra en cada momento. No conoce la pantalla.</summary>
public sealed class Isla
{
    public Ajustes Ajustes { get; private set; } = new();
    public Musica? Musica { get; private set; }
    public Volumen? Volumen { get; private set; }
    public IReadOnlyList<Trabajo> Trabajos { get; private set; } = [];
    public bool GeeperAbierto { get; private set; }
    public Temporizador Reloj { get; } = new();
    public Copiados Copiados { get; } = new();
    public Bandeja Bandeja { get; } = new();
    public Aviso? Aviso { get; private set; }
    public bool Privado { get; private set; }
    public bool Abierta { get; private set; }
    /// <summary>Se queda abierta aunque la persona pase a otra ventana.</summary>
    public bool Fijada { get; private set; }
    /// <summary>Sin nada en marcha, la isla se abre en Geepy.</summary>
    public Pestana Pestana { get; private set; } = Pestana.Geepy;

    public IReadOnlyList<Brillo> Brillos { get; private set; } = [];
    public Bateria? Bateria { get; private set; }
    public IReadOnlyList<Dispositivo> Dispositivos { get; private set; } = [];
    bool _dispositivosLeidos;
    /// <summary>null: el sistema no deja leerlos, o falta el permiso.</summary>
    public IReadOnlyList<AvisoDeApp>? Avisos { get; private set; }
    public IReadOnlyList<Evento> Eventos { get; private set; } = [];
    public bool FalloCalendario { get; private set; }
    /// <summary>La mascota está cruzando por debajo de lo que se muestra.</summary>
    public bool Cruza => _paseo && Que is (Que.Trabajo or Que.Reloj or Que.Musica or Que.Archivos);
    bool _paseo;

    DateTime _avisoHasta, _hudHasta;
    Que _hud;
    readonly HashSet<string> _recordados = [];
    HashSet<string>? _vistos;
    bool _eligioPestana;

    public event Action? Cambio;
    void Avisar() => Cambio?.Invoke();

    public Modo Modo => Abierta ? Modo.Abierta : Aviso is not null && !Privado ? Modo.Asomo : Modo.Compacta;

    public Trabajo? Corriendo => Trabajos.FirstOrDefault(t => t.Estado == "corriendo") ?? Trabajos.FirstOrDefault(t => t.Activo);

    /// <summary>Lo más importante de ahora, en orden.</summary>
    public Que Que =>
        Privado ? Que.Privado
        : _hudHasta != default ? _hud
        : Corriendo is not null ? Que.Trabajo
        : Reloj.Puesto ? Que.Reloj
        : Proxima is not null ? Que.Reunion
        : Musica is { Sonando: true } ? Que.Musica
        : Bandeja.Rutas.Count > 0 ? Que.Archivos
        : Que.Nada;

    /// <summary>Cerrada, mide lo que la muesca de una MacBook Air: se ve igual donde no la hay.</summary>
    public const double AnchoCerrada = 179, AltoCerrada = 32;
    /// <summary>Donde hay muesca, manda la de esa pantalla: en reposo la isla mide justo eso, sin asomarse por ningún lado.</summary>
    public Muesca? Muesca { get; set; }

    /// <summary>La parte que se ve: no cuenta lo que queda detrás de la muesca.</summary>
    public Medida Medida => DeModo is var m && Muesca is { } c ? m with
    {
        Ancho = m.Ancho == AnchoCerrada ? c.Ancho : Math.Max(m.Ancho, c.Ancho),
        Alto = EnReposo ? 0 : m.Alto,
    } : m;

    bool EnReposo => Modo == Modo.Compacta && Que == Que.Nada && Ajustes.Mascota is null;

    Medida DeModo => Modo switch
    {
        Modo.Abierta => new(500, 214, 30),
        Modo.Asomo => new(388, 68, 24),
        _ => Que switch
        {
            Que.Nada when Ajustes.Mascota is not null => new(AnchoCerrada, AltoCerrada, 12),
            Que.Nada => Ajustes.SoloLinea ? new(AnchoCerrada, 6, 6) : new(AnchoCerrada, AltoCerrada, 12),
            Que.Privado => new(AnchoCerrada, AltoCerrada, 12),
            Que.Volumen or Que.Brillo => new(230, 30, 12),
            Que.Reunion => new(270, 30, 12),
            _ when Cruza => new(210, 58, 16),
            _ => new(210, 30, 12),
        },
    };

    /// <summary>La pestaña que corresponde a lo que está pasando.</summary>
    public Pestana Oportuna => Corriendo is not null ? Pestana.Geeper
        : Reloj.Puesto && Musica is not { Sonando: true } ? Pestana.Enfoque
        : Proxima is not null ? Pestana.Calendario
        : Musica is not null ? Pestana.Musica
        : Reloj.Puesto ? Pestana.Enfoque
        : Bandeja.Rutas.Count > 0 ? Pestana.Archivos
        : Pestana is Pestana.Mascota or Pestana.Atajos ? Pestana.Geepy
        : Pestana;

    /// <summary>La reunión que está por empezar: desde diez minutos antes hasta cinco después.</summary>
    public Evento? Proxima { get; private set; }

    public void Abrir(Pestana? cual = null)
    {
        if (cual is { } p) (Pestana, _eligioPestana) = (p, true);
        else if (!Abierta && !_eligioPestana) Pestana = Oportuna;
        Abierta = true;
        Aviso = null;
        Avisar();
    }

    public void Cerrar()
    {
        if (!Abierta) return;
        (Abierta, Fijada, _eligioPestana) = (false, false, false);
        Avisar();
    }

    public void Fijar() { Fijada = !Fijada; Avisar(); }
    public void CambiarPrivado() { Privado = !Privado; Avisar(); }

    public void Asomar(Aviso aviso, DateTime ahora)
    {
        if (Abierta || Privado) return;
        (Aviso, _avisoHasta) = (aviso, ahora.AddSeconds(5));
        Avisar();
    }

    public void Callar() { Aviso = null; Avisar(); }

    /// <summary>El puntero está encima del aviso: no se va mientras se lee.</summary>
    public void Sostener(DateTime ahora)
    {
        if (Aviso is not null && _avisoHasta < ahora.AddSeconds(1.5)) _avisoHasta = ahora.AddSeconds(1.5);
    }

    public void PonerAjustes(Ajustes a)
    {
        Ajustes = a;
        if (!a.GuardarCopiados) Copiados.Vaciar();
        Avisar();
    }

    public void PonerMusica(Musica? m, DateTime ahora)
    {
        var otra = m is { Sonando: true } && m.Titulo != "" && Musica is not null && m.Clave != Musica.Clave;
        Musica = m;
        if (otra) Asomar(new(m!.Titulo, m.Artista == "" ? m.App : m.Artista), ahora);
        else Avisar();
    }

    public void PonerVolumen(Volumen? v, DateTime ahora)
    {
        if (v == Volumen) return;
        // La primera lectura no es un cambio: nadie movió nada.
        if (Volumen is not null && v is not null && !Abierta) Hud(Que.Volumen, ahora);
        Volumen = v;
        Avisar();
    }

    void Hud(Que que, DateTime ahora) => (_hud, _hudHasta) = (que, ahora.AddSeconds(1.6));

    /// <param name="completa">Falso si sólo se leyó la pantalla propia: las demás quedan como estaban.</param>
    public void PonerBrillos(IReadOnlyList<Brillo> nuevos, bool completa, DateTime ahora)
    {
        if (!completa) nuevos = [.. nuevos, .. Brillos.Where(b => !b.Propia)];
        if (nuevos.SequenceEqual(Brillos)) return;
        var (antes, despues) = (Brillos.FirstOrDefault(b => b.Propia), nuevos.FirstOrDefault(b => b.Propia));
        // Un cambio de menos del 2 % es el sensor de luz, no una tecla.
        if (antes is not null && despues is not null && Math.Abs(antes.Nivel - despues.Nivel) >= 0.02 && !Abierta) Hud(Que.Brillo, ahora);
        Brillos = nuevos;
        Avisar();
    }

    public void PonerBateria(Bateria? b, DateTime ahora)
    {
        var antes = Bateria;
        if (b == antes) return;
        Bateria = b;
        if (antes is not null && b is not null)
        {
            var nivel = $"{Math.Round(b.Nivel * 100)} %";
            if (b.Cargando != antes.Cargando) Asomar(new(b.Cargando ? "Cargando" : "Con batería", nivel, Abre: Pestana.Equipo), ahora);
            else if (!b.Cargando && Baja(antes.Nivel, b.Nivel)) Asomar(new("Queda poca batería", $"{nivel}. Conecta el cargador.", Error: true, Abre: Pestana.Equipo), ahora);
        }
        Avisar();
    }

    static bool Baja(double antes, double ahora) => new[] { 0.2, 0.1, 0.05 }.Any(t => antes > t && ahora <= t);

    public void PonerDispositivos(IReadOnlyList<Dispositivo> nuevos, DateTime ahora)
    {
        nuevos = [.. nuevos.OrderBy(d => d.Clase).ThenBy(d => d.Nombre)];
        var antes = Dispositivos;
        if (_dispositivosLeidos && nuevos.SequenceEqual(antes)) return;
        Dispositivos = nuevos;
        // Los que ya estaban conectados al abrir Islote no son novedad.
        foreach (var d in _dispositivosLeidos ? nuevos : [])
        {
            var era = antes.FirstOrDefault(a => a.Id == d.Id);
            if (era is null) Asomar(new(d.Nombre, d.Nivel is { } n ? $"Conectado · {Math.Round(n * 100)} % de batería" : "Conectado", Abre: Pestana.Equipo), ahora);
            else if (era.Nivel is { } a && d.Nivel is { } b && Baja(a, b)) Asomar(new("Queda poca batería", $"{d.Nombre}: {Math.Round(b * 100)} %", Error: true, Abre: Pestana.Equipo), ahora);
        }
        _dispositivosLeidos = true;
        Avisar();
    }

    public void PonerAvisos(IReadOnlyList<AvisoDeApp>? avisos, DateTime ahora)
    {
        var nuevos = _vistos is null ? [] : (avisos ?? []).Where(a => !_vistos.Contains(a.Id)).ToList();
        // Los que ya estaban al abrir Islote no son nuevos.
        if (avisos is not null) _vistos = [.. avisos.Select(a => a.Id)];
        var cambio = avisos is null != Avisos is null || avisos is not null && !avisos.SequenceEqual(Avisos!);
        Avisos = avisos;
        // Lo de Geeper ya lo cuenta la isla.
        if (GeeperAbierto) nuevos.RemoveAll(a => a.App.Equals("Geeper", StringComparison.OrdinalIgnoreCase));
        if (Ajustes.AsomarAvisos && nuevos.MaxBy(a => a.Cuando) is { } n && Aviso is not { Error: true })
            Asomar(nuevos.Count == 1 ? new(n.Titulo == "" ? n.App : n.Titulo, n.Texto == "" ? n.App : $"{n.App} · {n.Texto}", Abre: Pestana.Avisos) : new($"{nuevos.Count} avisos nuevos", string.Join(", ", nuevos.Select(a => a.App).Distinct()), Abre: Pestana.Avisos), ahora);
        if (cambio) Avisar();
    }

    /// <param name="eventos">null: no se pudo leer; sigue lo último que se supo.</param>
    public void PonerEventos(IReadOnlyList<Evento>? eventos, DateTime ahora)
    {
        FalloCalendario = eventos is null;
        if (eventos is not null) Eventos = eventos;
        MirarReuniones(ahora);
        Avisar();
    }

    void MirarReuniones(DateTime ahora)
    {
        Proxima = Eventos.FirstOrDefault(e => !e.TodoElDia && e.Inicio - ahora <= TimeSpan.FromMinutes(10) && ahora - e.Inicio < TimeSpan.FromMinutes(5) && ahora < e.Fin);
        if (Proxima is not { } p) return;
        var falta = p.Inicio - ahora;
        var (momento, titulo) = falta > TimeSpan.FromMinutes(1) ? ("antes", $"En {Math.Ceiling(falta.TotalMinutes)} min") : ("ya", "Empieza ahora");
        // Una vez al acercarse y otra al empezar; nada si ya empezó hace rato.
        if (falta < TimeSpan.FromMinutes(-1) || Abierta || Privado || !_recordados.Add(p.Clave + momento)) return;
        Asomar(new(p.Titulo, p.Entrar is null ? titulo : $"{titulo} · Toca para entrar", Enlace: p.Entrar, Abre: Pestana.Calendario), ahora);
    }

    public void Pasear(bool si) { if (_paseo != si) { _paseo = si; Avisar(); } }

    /// <param name="trabajos">null: Geeper no está abierto.</param>
    public void PonerTrabajos(IReadOnlyList<Trabajo>? trabajos, DateTime ahora)
    {
        // Si Geeper se cierra no se sabe cómo terminó nada: no se inventa un «terminó».
        var nuevos = trabajos is not null ? Nucleo.Geeper.QueTermino(Trabajos, trabajos) : [];
        (GeeperAbierto, Trabajos) = (trabajos is not null, trabajos ?? []);
        if (nuevos.Count == 1)
        {
            var t = nuevos[0];
            Asomar(new(t.Fallo ? "No se pudo terminar" : "Terminó", t.Proyecto ?? t.Nombre, t.Fallo, t.Fallo ? "/trabajos" : t.Ruta), ahora);
        }
        else if (nuevos.Count > 1) Asomar(new($"Terminaron {nuevos.Count} trabajos", "Míralos en Geeper", nuevos.Any(t => t.Fallo), "/trabajos"), ahora);
        Avisar();
    }

    /// <summary>Una vez por segundo, o más seguido.</summary>
    public void Tic(DateTime ahora)
    {
        if (Aviso is not null && ahora >= _avisoHasta) Aviso = null;
        if (_hudHasta != default && ahora >= _hudHasta) _hudHasta = default;
        MirarReuniones(ahora);
        if (_paseo && (Abierta || Que is Que.Nada or Que.Privado)) _paseo = false;
        Copiados.Vencer(ahora);
        if (Reloj.Termino(ahora)) Asomar(new("Se acabó el tiempo", "Tómate un respiro."), ahora);
        Avisar();
    }

    public void Tocar() => Avisar();
}
