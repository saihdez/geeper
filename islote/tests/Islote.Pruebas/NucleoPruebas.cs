using Islote.Nucleo;
using Xunit;

namespace Islote.Pruebas;

public class NucleoPruebas
{
    static readonly DateTime T = new(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);
    static Trabajo Tr(string id, string estado, string tipo = "clip.crear", string? video = null) => new(id, tipo, "Clip", estado, 0.43, video, video is null ? null : "Mi video");
    static Musica Cancion(string titulo, bool sonando = true) => new("Spotify", titulo, "Alguien", sonando, 10, 200, T);

    [Fact]
    public void El_resorte_llega_y_conserva_la_velocidad_al_interrumpirlo()
    {
        var r = new Resorte(0);
        r.Ir(100, 0.36, 0.8);
        for (var i = 0; i < 6; i++) r.Avanzar(1 / 60.0);
        var antes = r.Valor;
        Assert.InRange(antes, 1, 99);
        r.Ir(0, 0.3, 0.94);
        r.Avanzar(1 / 60.0);
        Assert.True(r.Valor > antes, "seguía creciendo: no puede frenar en seco");
        for (var i = 0; i < 120; i++) r.Avanzar(1 / 60.0);
        Assert.Equal(0, r.Valor);
        r.Ir(100, 0.36, 0.8);
        r.Avanzar(30);
        Assert.InRange(r.Valor, -50, 150);
    }

    [Fact]
    public void Se_abre_si_el_puntero_se_queda_y_no_si_pasa()
    {
        var i = new Intencion();
        for (var n = 0; n < 20; n++) Assert.False(i.QuiereAbrir(n * 10, 15, n * 0.05));
        i.Olvidar();
        Assert.False(i.QuiereAbrir(50, 15, 10));
        Assert.False(i.QuiereAbrir(51, 15, 10.2));
        Assert.True(i.QuiereAbrir(51, 15, 10.3));
        i.Olvidar();
        Assert.False(i.QuiereAbrir(50, 0, 20));
        Assert.True(i.QuiereAbrir(60, 1, 20.11));
    }

    [Fact]
    public void El_temporizador_pausa_suma_y_avisa_una_vez()
    {
        var r = new Temporizador();
        r.Empezar(TimeSpan.FromMinutes(25), T);
        r.PausarOSeguir(T.AddMinutes(5));
        Assert.Equal(TimeSpan.FromMinutes(20), r.Falta(T.AddHours(3)));
        r.PausarOSeguir(T.AddHours(3));
        r.Sumar(TimeSpan.FromMinutes(5), T.AddHours(3));
        Assert.False(r.Termino(T.AddHours(3).AddMinutes(24)));
        Assert.True(r.Termino(T.AddHours(3).AddMinutes(25)));
        Assert.False(r.Termino(T.AddHours(4)));
        Assert.False(r.Puesto);
        Assert.Equal("1:01:05", Temporizador.Reloj(3665));
        Assert.Equal("0:09", Temporizador.Reloj(8.2));
    }

    [Fact]
    public void Los_copiados_no_se_repiten_y_vencen_menos_los_fijos()
    {
        var c = new Copiados();
        c.Sumar("uno", T);
        c.Sumar("dos", T.AddMinutes(1));
        c.Sumar("uno", T.AddMinutes(2));
        Assert.Equal(["uno", "dos"], c.Lista.Select(x => x.Texto));
        Assert.False(c.Sumar("  ", T));
        c.Fijar(c.Lista[1]);
        Assert.Equal("dos", c.Lista[0].Texto);
        c.Vencer(T.AddHours(25));
        Assert.Equal(["dos"], c.Lista.Select(x => x.Texto));
        for (var i = 0; i < 80; i++) c.Sumar($"n{i}", T.AddDays(2).AddSeconds(i));
        Assert.Equal(Copiados.Tope + 1, c.Lista.Count);
        Assert.Contains(c.Lista, x => x.Texto == "dos");
    }

    [Fact]
    public void La_bandeja_no_repite_y_dice_cuantos_no_entraron()
    {
        var b = new Bandeja();
        Assert.Equal(0, b.Dejar(["/a", "/a", "/b"]));
        Assert.Equal(2, b.Rutas.Count);
        Assert.Equal(2, b.Dejar(Enumerable.Range(0, 30).Select(i => $"/x{i}")));
    }

    [Fact]
    public void Geeper_cuenta_cada_tanda_una_vez_y_los_fallos_enseguida()
    {
        Assert.Empty(Geeper.QueTermino([Tr("v", "corriendo", "voz", "v1")], [Tr("v", "hecho", "voz", "v1"), Tr("r", "pendiente", "render", "v1")]));
        Assert.Equal(["v"], Geeper.QueTermino([Tr("v", "corriendo", "voz", "v1")], [Tr("r", "corriendo", "render", "v2")]).Select(t => t.Id));
        Assert.Equal(["b"], Geeper.QueTermino([Tr("a", "corriendo"), Tr("b", "corriendo")], []).Select(t => t.Id));
        Assert.Equal(["a"], Geeper.QueTermino([Tr("a", "corriendo"), Tr("b", "pendiente")], [Tr("a", "fallido"), Tr("b", "corriendo")]).Select(t => t.Id));
        Assert.Empty(Geeper.QueTermino([Tr("a", "corriendo")], [Tr("a", "cancelado")]));
        Assert.Empty(Geeper.QueTermino([Tr("a", "corriendo")], [Tr("a", "pausado")]));
    }

    [Fact]
    public void Geeper_se_lee_aunque_falten_datos()
    {
        var t = Assert.Single(Geeper.Leer("""{"trabajos":[{"id":"a","tipo":"x","nombre":"Voz","estado":"corriendo","progreso":0.5,"proyecto":{"id":"p 1","nombre":"Café"}}]}"""));
        Assert.Equal(("Café", "/proyectos/p%201", 0.5), (t.Proyecto, t.Ruta, t.Progreso));
        Assert.Equal("/trabajos", Assert.Single(Geeper.Leer("""{"trabajos":[{"id":"a","proyecto":null}]}""")).Ruta);
        Assert.Empty(Geeper.Leer("[]"));
    }

    [Fact]
    public void Muestra_lo_mas_importante()
    {
        var i = new Isla();
        Assert.Equal(Que.Nada, i.Que);
        i.Bandeja.Dejar(["/a"]);
        Assert.Equal(Que.Archivos, i.Que);
        i.PonerMusica(Cancion("Una"), T);
        Assert.Equal(Que.Musica, i.Que);
        i.Reloj.Empezar(TimeSpan.FromMinutes(5), T);
        Assert.Equal(Que.Reloj, i.Que);
        i.PonerTrabajos([Tr("a", "corriendo")], T);
        Assert.Equal(Que.Trabajo, i.Que);
        i.PonerVolumen(new(0.5, false), T);
        Assert.Equal(Que.Trabajo, i.Que);
        i.PonerVolumen(new(0.6, false), T);
        Assert.Equal(Que.Volumen, i.Que);
        i.Tic(T.AddSeconds(2));
        Assert.Equal(Que.Trabajo, i.Que);
        i.CambiarPrivado();
        Assert.Equal(Que.Privado, i.Que);
    }

    [Fact]
    public void Se_asoma_y_se_guarda_sola_pero_no_en_privado_ni_abierta()
    {
        var i = new Isla();
        i.PonerTrabajos([Tr("a", "corriendo", video: "v1")], T);
        i.PonerTrabajos([], T);
        Assert.Equal((Modo.Asomo, "Mi video", "/proyectos/v1"), (i.Modo, i.Aviso!.Detalle, i.Aviso.Enlace));
        i.Tic(T.AddSeconds(6));
        Assert.Equal(Modo.Compacta, i.Modo);
        i.CambiarPrivado();
        i.Asomar(new("x", "y"), T);
        Assert.Null(i.Aviso);
        i.CambiarPrivado();
        i.Abrir();
        i.Asomar(new("x", "y"), T);
        Assert.Null(i.Aviso);
    }

    [Fact]
    public void Si_Geeper_se_cierra_no_dice_que_termino()
    {
        var i = new Isla();
        i.PonerTrabajos([Tr("a", "corriendo")], T);
        i.PonerTrabajos(null, T);
        Assert.Null(i.Aviso);
        Assert.False(i.GeeperAbierto);
    }

    [Fact]
    public void Abre_en_lo_oportuno_salvo_que_la_persona_haya_elegido()
    {
        var i = new Isla();
        i.PonerTrabajos([Tr("a", "corriendo")], T);
        i.Abrir();
        Assert.Equal(Pestana.Geeper, i.Pestana);
        i.Abrir(Pestana.Copiados);
        i.Abrir();
        Assert.Equal(Pestana.Copiados, i.Pestana);
        i.Cerrar();
        i.Abrir();
        Assert.Equal(Pestana.Geeper, i.Pestana);
    }

    [Fact]
    public void Apagar_los_copiados_los_borra()
    {
        var i = new Isla();
        i.Copiados.Sumar("secreto", T);
        i.PonerAjustes(new Ajustes { GuardarCopiados = false });
        Assert.Empty(i.Copiados.Lista);
    }
}
