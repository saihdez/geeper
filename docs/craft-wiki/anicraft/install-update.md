<!-- Bajado de https://craft.wiki/apps/anicraft/install-update/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Install and update

## With ArtCraft Launcher

[ArtCraft Launcher](https://github.com/storytold/craft-launcher) manages installation, updates, and launching for the complete Craft App Suite, including AniCraft. It selects the ideal native build for your CPU architecture and notifies you of new releases.

Download it from its [latest release](https://github.com/storytold/craft-launcher/releases/latest) and click **Install** on AniCraft.

## Standalone downloads

Pre-built binaries are published on the [AniCraft releases page](https://github.com/storytold/AniCraft/releases). In the file names below, `<ver>` represents the release version number.

### Windows

| Your PC | Installer | Portable |
| --- | --- | --- |
| 64-bit Intel / AMD | `anicraft-<ver>-windows-x64.msi` | `anicraft-<ver>-windows-x64-portable.zip` |
| ARM64 (e.g. Snapdragon) | `anicraft-<ver>-windows-arm64.msi` | `anicraft-<ver>-windows-arm64-portable.zip` |

The `.msi` package installs AniCraft into `Program Files` and creates Start menu shortcuts. The portable `.zip` requires no installation: unpack it and run `anicraft.exe`.

### macOS

Download `anicraft-<ver>-macos-universal.dmg`, open it, and drag **AniCraft** into your Applications folder. Universal builds run natively on both Apple silicon and Intel Macs.

### Linux

| Package Format | Package File | Notes |
| --- | --- | --- |
| AppImage | `anicraft-<ver>-linux-x86_64.AppImage` | Make executable with `chmod +x <file>` and run |
| Flatpak | `anicraft-<ver>-linux-x86_64.flatpak` | Install with `flatpak install --user <file>` |
| Debian / Ubuntu | `anicraft-<ver>-linux-x86_64.deb` | Install with `sudo apt install ./<file>` |
| Fedora | `anicraft-<ver>-linux-x86_64.rpm` | Install with `sudo dnf install <file>` |
| openSUSE | `anicraft-<ver>-linux-x86_64.rpm` | Install with `sudo zypper install ./<file>` |
| Arch Linux | `anicraft-<ver>-linux-x86_64.pkg.tar.zst` | Install with `sudo pacman -U <file>` |
| Tarball | `anicraft-<ver>-linux-x86_64.tar.gz` | Extract and run |

ARM64 builds (`aarch64`) and RISC-V builds (`riscv64`) are also available for Linux.

### FreeBSD

FreeBSD 15.1 or later is required. FreeBSD 14.x is not supported.

Download `anicraft-<ver>-freebsd-x86_64.tar.gz` (or `freebsd-aarch64`), extract the archive, and run `anicraft`.

### In a browser

A web browser (WebAssembly) build of AniCraft is planned on the project roadmap (Milestone 8) and is currently in development. Pre-built web packages will be available once the web build is published.

## Update

AniCraft stores your preferences, custom shortcuts, and documents outside the application directory (under your user profile’s standard configuration path), so updating keeps your settings and files intact:

- **ArtCraft Launcher**: Notifies you of new versions and updates AniCraft automatically.

- **Windows installer**: Run the new `.msi` installer; it updates the application in place.

- **Windows portable & tarball**: Download the new archive and extract the updated files to your existing folder.

- **macOS**: Drag the updated `AniCraft.app` from the new `.dmg` into your Applications folder and confirm replacing the old version.

- **Linux packages**: Install the newer `.deb`, `.rpm`, or `.pkg.tar.zst` package through your package manager.

- **AppImage**: Download the latest `.AppImage`, make it executable (`chmod +x`), and replace the earlier file.

## Build from source

To compile AniCraft locally from source, install **Rust 1.95 or newer** (`rustup update`). Both the `main` development branch and the `v0.3.0` release declare `rust-version = "1.95"` in `Cargo.toml`.

```
git clone https://github.com/storytold/anicraft.git
cd anicraft
cargo run --release --locked
```

This clones the `main` development branch. To build a tagged release instead, check out its tag before running Cargo (for example, `git checkout v0.3.0`, which also requires Rust 1.95 or newer).

On Linux, install the desktop and ALSA development packages before building (for example, `libxkbcommon-dev`, `libwayland-dev`, `libx11-dev`, `libxrandr-dev`, `libxi-dev`, `libgl1-mesa-dev`, `libgtk-3-dev`, `libasound2-dev`, and `pkg-config` on Debian or Ubuntu; `alsa-lib-devel` on Fedora; `alsa-lib` on Arch Linux and FreeBSD for audio). To build without sound output, run `cargo run --release --locked --no-default-features --features gpu-stage`. See AniCraft’s [development guide](https://github.com/storytold/anicraft/blob/main/docs/development.md) for optional font bundling (`CRAFT_FONTS_DIR`) and test options.
