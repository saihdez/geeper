using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;

namespace Islote.Vistas;

/// <summary>Colores, dibujos y piezas chicas que se repiten.</summary>
static class Piezas
{
    public static readonly IBrush Fondo = Brush.Parse("#0B0B0C"), Borde = Brush.Parse("#2E2E32"), Claro = Brushes.White, Suave = Brush.Parse("#B4B4BA"),
        Azul = Brush.Parse("#7DB3FF"), Rojo = Brush.Parse("#FF9A90"), Caja = Brush.Parse("#1C1C1F");

    // Dibujos propios, de línea, en un cuadro de 24.
    public const string Nota = "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
        Video = "M3 6h12v12H3zM15 11l6-4v10l-6-4z", Reloj = "M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9v4l3 2M9 2h6",
        Carpeta = "M3 6h6l2 3h10v10H3z", Hojas = "M9 8h11v13H9zM5 16H4V3h11v1", Ajuste = "M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6",
        Chincheta = "M8 3h8M9 3v7l-3 4h12l-3-4V3M12 14v7", Candado = "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4", Equis = "M6 6l12 12M18 6L6 18",
        Atras = "M19 5L8 12l11 7zM5 5v14", Adelante = "M5 5l11 7-11 7zM19 5v14", Tocar = "M7 4l13 8-13 8z", Pausa = "M8 5v14M16 5v14",
        Parlante = "M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6", Mudo = "M4 9h4l5-4v14l-5-4H4zM17 10l4 4M21 10l-4 4",
        Dia = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", Campana = "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4", Equipo = "M3 5h18v11H3zM9 20h6M12 16v4",
        Sol = "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5",
        Carga = "M3 8h15v8H3zM21 11v2", Camara = "M3 7h12v10H3zM15 11l6-3v8l-6-3z",
        Audifonos = "M4 15v-3a8 8 0 0 1 16 0v3M4 14h4v6H6a2 2 0 0 1-2-2zM20 14h-4v6h2a2 2 0 0 0 2-2z", Teclado = "M3 7h18v10H3zM7 11h.1M12 11h.1M17 11h.1M8 14h8",
        Raton = "M12 3a5 5 0 0 1 5 5v8a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5M12 7v3", Control = "M8 7h8a5 5 0 0 1 5 4l1 5a2 2 0 0 1-4 1l-2-2H8l-2 2a2 2 0 0 1-4-1l1-5a5 5 0 0 1 5-4M8 10v3M6.5 11.5h3M16 11.5h.1",
        Ondas = "M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4",
        Antena = "M7 8l10 8-5 4V4l5 4-10 8",
        Listo = "M5 13l4 4L19 7", Alerta = "M12 3l10 18H2zM12 10v5M12 18v.1";

    public static Avalonia.Controls.Shapes.Path Icono(string dibujo, double lado = 16, IBrush? color = null) => new()
    {
        Data = Geometry.Parse(dibujo), Stroke = color ?? Claro, StrokeThickness = 1.6, StrokeJoin = PenLineJoin.Round, StrokeLineCap = PenLineCap.Round,
        Width = lado, Height = lado, Stretch = Stretch.Uniform, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center,
    };

    public static TextBlock Texto(string texto, double tamano = 13, IBrush? color = null, FontWeight peso = FontWeight.Normal) => new()
    {
        Text = texto, FontSize = tamano, Foreground = color ?? Claro, FontWeight = peso, TextTrimming = TextTrimming.CharacterEllipsis, VerticalAlignment = VerticalAlignment.Center,
    };

    public static TextBlock Numeros(string texto, double tamano = 13, IBrush? color = null, FontWeight peso = FontWeight.Normal)
    {
        var t = Texto(texto, tamano, color, peso);
        t.FontFeatures = FontFeatureCollection.Parse("tnum"); // los números no bailan al cambiar
        return t;
    }

    public static Button Boton(object contenido, string nombre, Action alTocar, bool soloIcono = true)
    {
        var b = new Button
        {
            Content = contenido, Background = soloIcono ? Brushes.Transparent : Caja, CornerRadius = new(10), Padding = soloIcono ? new(8) : new(14, 8), MinHeight = 32, MinWidth = 32,
            HorizontalContentAlignment = HorizontalAlignment.Center, VerticalContentAlignment = VerticalAlignment.Center, Cursor = new Cursor(StandardCursorType.Hand),
        };
        AutomationProperties.SetName(b, nombre);
        if (soloIcono) { ToolTip.SetTip(b, nombre); ToolTip.SetPlacement(b, PlacementMode.Bottom); }
        b.Click += (_, _) => alTocar();
        return b;
    }

    public static StackPanel Fila(double espacio, params Control[] hijos) => Pila(Orientation.Horizontal, espacio, hijos);
    public static StackPanel Columna(double espacio, params Control[] hijos) => Pila(Orientation.Vertical, espacio, hijos);
    static StackPanel Pila(Orientation o, double espacio, Control[] hijos)
    {
        var p = new StackPanel { Orientation = o, Spacing = espacio, VerticalAlignment = VerticalAlignment.Center };
        p.Children.AddRange(hijos);
        return p;
    }

    /// <summary>Una fila con anchos como «Auto,*,Auto».</summary>
    public static Grid Rejilla(string columnas, double espacio, params Control[] hijos)
    {
        var g = new Grid { ColumnDefinitions = new(columnas), ColumnSpacing = espacio };
        for (var i = 0; i < hijos.Length; i++) { Grid.SetColumn(hijos[i], i); g.Children.Add(hijos[i]); }
        return g;
    }

    public static ProgressBar Barra(string nombre, double alto = 4)
    {
        var b = new ProgressBar { Maximum = 1, MinWidth = 0, MinHeight = alto, Height = alto, CornerRadius = new(alto / 2), Foreground = Azul, Background = Borde, VerticalAlignment = VerticalAlignment.Center };
        AutomationProperties.SetName(b, nombre);
        return b;
    }

    public static Control Vacio(string dibujo, string titulo, string detalle, Control? boton = null)
    {
        var d = Texto(detalle, 12.5, Suave);
        (d.TextWrapping, d.TextAlignment, d.MaxWidth) = (TextWrapping.Wrap, TextAlignment.Center, 380);
        var t = Texto(titulo, 14, peso: FontWeight.SemiBold);
        t.HorizontalAlignment = HorizontalAlignment.Center;
        var c = Columna(6, Icono(dibujo, 24, Suave), t, d);
        if (boton is not null) { boton.HorizontalAlignment = HorizontalAlignment.Center; boton.Margin = new(0, 4, 0, 0); c.Children.Add(boton); }
        return c;
    }
}
