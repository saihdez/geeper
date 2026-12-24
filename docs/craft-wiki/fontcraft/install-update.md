<!-- Bajado de https://craft.wiki/apps/fontcraft/install-update/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Install and update

## If you only need the font catalog

You can preview and install catalog fonts into the same shared font store from the **Fonts** tab in the [desktop ArtCraft Launcher](https://github.com/storytold/craft-launcher/releases/latest). For managing your own folders and activating local fonts in the operating system, build the standalone FontCraft app below.

## Build from source

No stable release or Developer Build is published on [GitHub Releases](https://github.com/storytold/fontcraft/releases) yet. Use the official [FontCraft repository](https://github.com/storytold/fontcraft) and a Git checkout to try the current app.

You need Git and the Rust toolchain. See [the workspace manifest](https://github.com/storytold/fontcraft/blob/main/Cargo.toml) for the current minimum Rust version. On Linux you may also need development packages for the window system and fonts; [FontCraft’s CI configuration](https://github.com/storytold/fontcraft/blob/main/.github/workflows/ci.yml) lists the packages used on Ubuntu.

```
git clone https://github.com/storytold/fontcraft.git
cd fontcraft
cargo run --locked --release -p fontcraft
```

The first build needs network access for dependencies. The optional `CRAFT_FONTS_DIR` and `CRAFT_I18N_DIR` build inputs embed interface fonts and translations; see [the build notes](https://github.com/storytold/fontcraft#building). The build works without them; missing translations display in English.

To update a clean source checkout, pull the current branch and build it again:

```
git pull --ff-only
cargo run --locked --release -p fontcraft
```

To print the version from a source checkout, run `cargo run --locked --release -p fontcraft -- --version`.
