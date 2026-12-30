using Islote.Nucleo;
using Islote.Plataforma;
using Xunit;

namespace Islote.Pruebas;

public class NuevoPruebas
{
    static readonly DateTime T = new(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);
    static readonly TimeZoneInfo Zona = TimeZoneInfo.FindSystemTimeZoneById("America/New_York"); // UTC−5

    static string Ics(params string[] eventos) => "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\n" + string.Concat(eventos.Select((e, i) => $"BEGIN:VEVENT\r\nUID:{i}\r\nDTSTAMP:20260101T000000Z\r\n{e.Replace("\n", "\r\n")}\r\nEND:VEVENT\r\n")) + "END:VCALENDAR\r\n";

    [Fact]
    public void El_calendario_repite_salta_y_pone_la_hora_de_aqui()
    {
        var e = Calendario.Leer(Ics(
            "SUMMARY:Diaria\nDTSTART;TZID=America/New_York:20261201T090000\nDTEND;TZID=America/New_York:20261201T093000\nRRULE:FREQ=DAILY\nEXDATE;TZID=America/New_York:20261229T090000\nDESCRIPTION:Entra en https://zoom.us/j/123?pwd=a y listo",
            "SUMMARY:Feriado\nDTSTART;VALUE=DATE:20270101\nDTEND;VALUE=DATE:20270102",
            "SUMMARY:Cancelada\nSTATUS:CANCELLED\nDTSTART:20261228T150000Z\nDTEND:20261228T160000Z",
            "SUMMARY:Vieja\nDTSTART:20200101T150000Z\nDTEND:20200101T160000Z",
            "SUMMARY:Sigue\nDTSTART:20261228T090000Z\nDTEND:20261228T110000Z"), T, Zona);
        Assert.Equal(["Sigue", "Diaria", "Diaria", "Diaria", "Feriado"], e.Take(5).Select(x => x.Titulo));
        Assert.Equal(T.AddHours(4), e[1].Inicio); // 9:00 en Nueva York
        Assert.Equal(T.AddHours(4).AddDays(2), e[2].Inicio); // el 29 se saltó
        Assert.Equal("https://zoom.us/j/123?pwd=a", e[1].Entrar);
        var feriado = e.Single(x => x.Titulo == "Feriado");
        Assert.True(feriado.TodoElDia);
        Assert.Equal(new DateTime(2027, 1, 1, 5, 0, 0), feriado.Inicio);
        Assert.Throws<FormatException>(() => Calendario.Leer("<html>", T, Zona));
    }

    [Theory]
    [InlineData("webcal://p1.icloud.com/published/2/abc", "https://p1.icloud.com/published/2/abc")]
    [InlineData(" https://calendar.google.com/calendar/ical/a/private-b/basic.ics ", "https://calendar.google.com/calendar/ical/a/private-b/basic.ics")]
    [InlineData("http://x.com/a.ics", null)]
    [InlineData("https://google.com", null)]
    [InlineData("hola", null)]
    [InlineData(null, null)]
    public void Solo_acepta_enlaces_de_calendario(string? copiado, string? queda) => Assert.Equal(queda, Calendario.Enlace(copiado));

    [Fact]
    public void Avisa_antes_de_la_reunion_y_al_empezar_una_vez()
    {
        var i = new Isla();
        i.PonerEventos([new("Demo", T.AddMinutes(30), T.AddMinutes(60), false, "https://meet.google.com/a"), new("Todo el día", T, T.AddDays(1), true, null)], T);
        Assert.Null(i.Aviso);
        i.Tic(T.AddMinutes(21));
        Assert.Equal(("Demo", "En 9 min · Toca para entrar", "https://meet.google.com/a"), (i.Aviso!.Titulo, i.Aviso.Detalle, i.Aviso.Enlace));
        i.Callar();
        i.Tic(T.AddMinutes(22));
        Assert.Null(i.Aviso);
        Assert.Equal(Que.Reunion, i.Que);
        i.Tic(T.AddMinutes(30));
        Assert.StartsWith("Empieza ahora", i.Aviso!.Detalle);
        i.Callar();
        i.Tic(T.AddMinutes(36));
        Assert.Null(i.Proxima);
        i.PonerEventos(null, T);
        Assert.True(i.FalloCalendario);
        Assert.Equal(2, i.Eventos.Count);
    }

    static AvisoDeApp Av(string id, string app = "Correo") => new(id, app, "Hola", "Texto", T, null);

    [Fact]
    public void Los_avisos_de_antes_no_son_nuevos_y_se_pueden_callar()
    {
        var i = new Isla();
        i.PonerAvisos([Av("1")], T);
        Assert.Null(i.Aviso);
        i.PonerAvisos([Av("1"), Av("2")], T);
        Assert.Equal(("Hola", "Correo · Texto", Pestana.Avisos), (i.Aviso!.Titulo, i.Aviso.Detalle, i.Aviso.Abre));
        i.Callar();
        i.PonerAvisos([Av("2")], T);
        Assert.Null(i.Aviso);
        i.PonerTrabajos([], T);
        i.PonerAvisos([Av("2"), Av("3", "Geeper")], T);
        Assert.Null(i.Aviso);
        i.PonerAjustes(new Ajustes { AsomarAvisos = false });
        i.PonerAvisos([Av("4")], T);
        Assert.Null(i.Aviso);
        Assert.Single(i.Avisos!);
    }

    [Fact]
    public void La_bateria_avisa_al_cruzar_y_al_enchufar()
    {
        var i = new Isla();
        i.PonerBateria(new(0.15, false, null), T);
        Assert.Null(i.Aviso);
        i.PonerBateria(new(0.21, false, null), T);
        i.PonerBateria(new(0.20, false, null), T);
        Assert.True(i.Aviso!.Error);
        i.Callar();
        i.PonerBateria(new(0.19, false, null), T);
        Assert.Null(i.Aviso);
        i.PonerBateria(new(0.19, true, null), T);
        Assert.Equal("Cargando", i.Aviso!.Titulo);
    }

    [Fact]
    public void El_brillo_se_asoma_con_las_teclas_y_no_con_los_monitores()
    {
        var i = new Isla();
        i.PonerBrillos([new("l", "Esta", 0.5, true), new("m", "Monitor", 0.5, false)], true, T);
        i.PonerBrillos([new("l", "Esta", 0.51, true)], false, T);
        Assert.Equal(Que.Nada, i.Que);
        Assert.Equal(2, i.Brillos.Count);
        i.PonerBrillos([new("l", "Esta", 0.6, true)], false, T);
        Assert.Equal(Que.Brillo, i.Que);
        i.Tic(T.AddSeconds(2));
        i.PonerBrillos([new("l", "Esta", 0.6, true), new("m", "Monitor", 0.9, false)], true, T);
        Assert.Equal(Que.Nada, i.Que);
    }

    [Theory, CombinatorialEspecies]
    public void Cada_mascota_vive_una_hora_sin_salirse(Especie especie, int semilla)
    {
        var dormir = false;
        var m = new Mascota(especie, new Random(semilla)) { Ancho = 139, NadieEsta = () => dormir };
        m.Acomodar();
        double minX = 99, maxX = 0, movida = 0;
        for (double t = 0; t < 3600;)
        {
            var dt = m.Pausa > 0.05 ? m.Pausa : 1 / 60.0;
            t += dt;
            if (m.Avanzar(dt)) movida += Math.Min(dt, 1 / 60.0);
            Assert.True(double.IsFinite(m.X) && double.IsFinite(m.Postura.Altura));
            (minX, maxX) = (Math.Min(minX, m.X), Math.Max(maxX, m.X));
        }
        Assert.InRange(minX, 10, 60);
        Assert.InRange(maxX, 79, 129);
        Assert.InRange(movida, 60, 3000); // hace cosas, y también descansa
        dormir = true;
        for (var n = 0; n < 60 * 60 && !m.Dormida; n++) m.Avanzar(Math.Max(m.Pausa, 1 / 60.0));
        Assert.True(m.Dormida);
        m.Visitar(musica: semilla == 1);
        for (var n = 0; n < 60 * 60 && !m.SeFue; n++) m.Avanzar(1 / 60.0);
        Assert.True(m.SeFue);
        Assert.False(m.X is > 0 and < 139);
    }

    sealed class CombinatorialEspecies : Xunit.v3.DataAttribute
    {
        public override ValueTask<IReadOnlyCollection<ITheoryDataRow>> GetData(System.Reflection.MethodInfo m, Xunit.Sdk.DisposalTracker d) =>
            new([.. Enum.GetValues<Especie>().SelectMany(e => new[] { 1, 2 }.Select(s => new TheoryDataRow(e, s)))]);
        public override bool SupportsDiscoveryEnumeration() => true;
    }

    [Fact]
    public void Los_ajustes_se_guardan_y_los_viejos_siguen_sirviendo()
    {
        var a = System.Text.Json.JsonSerializer.Deserialize<Ajustes>("""{"AbrirAlPasar":false,"Pantalla":1}""")!;
        Assert.Equal((false, null, true, 0), (a.AbrirAlPasar, a.Mascota, a.AsomarAvisos, a.Calendarios.Length));
        Environment.SetEnvironmentVariable("ISLOTE_DATOS", Path.Combine(Path.GetTempPath(), "islote-pruebas"));
        new Ajustes { Mascota = Especie.Pinguino, Calendarios = ["https://x/a.ics"] }.Guardar();
        var b = Ajustes.Leer();
        Assert.Equal((Especie.Pinguino, "https://x/a.ics"), (b.Mascota, b.Calendarios.Single()));
    }

    [Fact]
    public void Linux_y_Mac_entienden_bateria_brillo_y_avisos()
    {
        Assert.Equal(new Bateria(0.82, false, new TimeSpan(4, 12, 0)), Mac.DePmset("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t82%; discharging; 4:12 remaining present: true"));
        Assert.True(Mac.DePmset("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true")!.Cargando);
        Assert.Null(Mac.DePmset("Now drawing from 'AC Power'\n"));
        Assert.Equal(0.5, Linux.DeDdcutil("VCP 10 C 50 100\n"));
        Assert.Null(Linux.DeDdcutil("VCP 10 ERR"));
        var c = Directory.CreateTempSubdirectory().FullName;
        void Pila(string n, params (string, string)[] datos) { Directory.CreateDirectory(Path.Combine(c, n)); foreach (var (k, v) in datos) File.WriteAllText(Path.Combine(c, n, k), v + "\n"); }
        Pila("A-raton", ("type", "Battery"), ("scope", "Device"), ("capacity", "10"));
        Assert.Null(Linux.DeCarpeta(c));
        Pila("BAT0", ("type", "Battery"), ("capacity", "60"), ("status", "Discharging"), ("power_now", "10"), ("energy_now", "30"));
        Assert.Equal(new Bateria(0.6, false, TimeSpan.FromHours(3)), Linux.DeCarpeta(c));
        var a = Linux.DeNotify("""{"type":"method_call","member":"Notify","payload":{"type":"susssasa{sv}i","data":["Correo",0,"","Ana","<b>Hola</b> &amp; chau",[],{},-1]}}""", T)!;
        Assert.Equal(("Correo", "Ana", "Hola & chau"), (a.App, a.Titulo, a.Texto));
        Assert.Null(Linux.DeNotify("basura", T));
    }
}
