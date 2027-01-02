using System.Diagnostics;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Threading;
using Islote.Nucleo;

namespace Islote.Vistas;

/// <summary>Dibuja la mascota sólo mientras se mueve: una que descansa no gasta nada.</summary>
public sealed class VistaMascota : Control
{
    readonly Stopwatch _reloj = new();
    readonly DispatcherTimer _siesta;
    readonly double _escala;
    readonly bool _quieta;

    public Mascota Mascota { get; }
    public Action? AlIrse { get; init; }

    public VistaMascota(Mascota mascota, double escala, bool quieta)
    {
        (Mascota, _escala, _quieta) = (mascota, escala, quieta);
        IsHitTestVisible = false;
        ClipToBounds = true;
        _siesta = new() { Interval = TimeSpan.FromSeconds(1) };
        _siesta.Tick += (_, _) => Seguir();
    }

    protected override void OnAttachedToVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnAttachedToVisualTree(e);
        if (_quieta) Mascota.Congelar(); else Seguir();
    }

    protected override void OnDetachedFromVisualTree(VisualTreeAttachmentEventArgs e) { _siesta.Stop(); _reloj.Reset(); base.OnDetachedFromVisualTree(e); }

    protected override void OnSizeChanged(SizeChangedEventArgs e)
    {
        base.OnSizeChanged(e);
        Mascota.Ancho = e.NewSize.Width / _escala;
        if (!Mascota.DeVisita && !_quieta) Mascota.Acomodar();
    }

    /// <summary>Treinta cuadros por segundo alcanzan para algo tan chico; al ritmo de la pantalla gastaría varias veces más.</summary>
    void Seguir()
    {
        _siesta.Stop();
        if (_quieta || TopLevel.GetTopLevel(this) is not { } arriba) return;
        if (!arriba.IsVisible) { _reloj.Reset(); Dormir(3); return; } // detrás de un juego: ni se mueve ni cuenta el tiempo
        var paso = _reloj.Elapsed.TotalSeconds;
        _reloj.Restart();
        // Lo que durmió cuenta entero; un tropiezo de la PC, no.
        if (Mascota.Avanzar(Mascota.Pausa > 0 ? paso : Math.Min(paso, 0.05))) InvalidateVisual();
        if (Mascota.SeFue) AlIrse?.Invoke(); else Dormir(Math.Max(Mascota.Pausa, 0.033));
    }

    void Dormir(double segundos)
    {
        if (!double.IsFinite(segundos)) return;
        _siesta.Interval = TimeSpan.FromSeconds(Math.Min(segundos, 60));
        _siesta.Start();
    }

    public override void Render(DrawingContext c)
    {
        var lado = Mascota.Lado;
        if (Math.Abs(lado) < 0.12) lado = lado < 0 ? -0.12 : 0.12; // de perfil al girar, nunca invisible
        using (c.PushTransform(Matrix.CreateScale(lado * _escala, -_escala) * Matrix.CreateTranslation(Mascota.X * _escala, Bounds.Height - 2)))
            DibujoMascota.Dibujar(c, Mascota.Especie, Mascota.Postura);
    }
}
