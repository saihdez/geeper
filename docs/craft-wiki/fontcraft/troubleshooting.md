<!-- Bajado de https://craft.wiki/apps/fontcraft/troubleshooting/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Troubleshooting

## The catalog loads, but a sample or install doesn’t

The **Browse** list and its filters work offline. Preview samples for fonts you haven’t installed may need the online preview service, and installation needs network access.

- Check **Settings → Online → Show font previews** if samples are missing. Turn it off to stop requests for online previews.

- Check **Settings → Online → Allow font downloads** if **Install** is unavailable. Downloads are allowed by default, but full catalog fonts are not downloaded at startup. Both settings belong to the suite’s shared font store, so changing them can affect other Craft apps.

- The default preview service is `https://fonts.artcraft.build`. If you use a custom service, check the address under **Settings → Online → Advanced**. FontCraft checks downloaded font files against the catalog’s expected size and SHA-256 digest.

## An activated font isn’t listed in another app

Check that the font is active and that its source folder is connected. A disconnected folder keeps pending activations waiting; reconnect it before trying again. Restart the other app if it doesn’t refresh its font list.

On Linux, sandboxed apps such as Flatpak and Snap may not see the activation links. On macOS, a logout ends the current activation; reopen FontCraft to restore it. Windows may prevent moving or renaming the source file until you deactivate the font.

FontCraft refuses damaged fonts and asks before activating a font that would replace a system font. Don’t override that warning unless you mean to make the replacement.

## A color font looks different or is missing

FontCraft previews COLR, sbix, and CBDT color glyphs. It does not draw SVG color glyphs, so it shows the outline glyphs instead when available. Bitmap-only families with no outlines may not appear. Check the family’s **Info** tab for the font tables FontCraft detected.

[Report a FontCraft issue](https://github.com/storytold/fontcraft/issues).
