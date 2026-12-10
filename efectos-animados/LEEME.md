# Efectos animados en pixel art

24 hojas de cuadros (WebP sin pérdida, 15 por segundo) exportadas de [PixelFX](https://github.com/patch-gg/pixelfx),
licencia MIT (`LICENSE`: Patch y Hugo Duprez). El commit exacto y el SHA-256 de cada hoja están en `catalogo.json`.

Se regeneran con `COMMIT=<commit> node scripts/exportar-efectos-animados.mjs <clon de pixelfx> efectos-animados`
(Node y ffmpeg, sin tarjeta; dos corridas dan los mismos bytes). Para quitar el peso se redondean el color y la
transparencia. No se copió la tipografía de PixelFX, que tiene otra licencia.
