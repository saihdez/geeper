<!-- Bajado de https://craft.wiki/apps/anicraft/combining-and-cutting-shapes/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Combining and Cutting Shapes

“Boolean” is a computer graphics term that refers to shapes or objects combining with, intersecting, or excluding each other.

AniCraft performs automatic boolean operations based on certain rules.

## Rule #1: Same colours combine.

When two fill shapes with the same colour overlap, they combine to form one shape.

## Rule #2: Different colours subtract.

Deselect the red square by clicking anywhere on the Stage. That triggers the boolean operation.

Then, click and drag the red square away.

When a fill shape with one colour overlaps a fill shape with a different colour, it “takes a bite” out of the other shape.

## Rule #3: Strokes cut fills.

A stroke line will carve, or cut, a fill into separate pieces.

The first two rules hold true with strokes: same-coloured strokes combine, while differently-coloured strokes cut each other.

## Protecting Shapes

Sometimes you want your artwork to be “protected” so that your shapes don’t interfere with each other. There are several different ways to accomplish this:

- Drawing Objects

- Groups

- Symbols

- Layers

Next: [Symbols](https://craft.wiki/apps/anicraft/symbols/)
