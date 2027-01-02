<!-- Bajado de https://craft.wiki/apps/stencilcraft/install-update/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Install and update

> **Developer Builds only for now:** StencilCraft has not cut a stable release yet. Signed nightly **Developer Builds** are published on [GitHub Releases](https://github.com/storytold/stencilcraft/releases) and available through ArtCraft Launcher.

## With ArtCraft Launcher

[ArtCraft Launcher](https://github.com/storytold/craft-launcher) installs, updates and opens every app in the Craft App Suite, including StencilCraft Developer Builds. It picks the right package for your operating system and processor and notifies you when a new build is ready.

Download it from its [latest release](https://github.com/storytold/craft-launcher/releases/latest), switch to **Developer Builds** (nightlies), and press **Install** on StencilCraft’s card.

## By hand

All builds are listed on StencilCraft’s [GitHub Releases](https://github.com/storytold/stencilcraft/releases) page. In the file names below, `<ver>` is the release or nightly version tag. `SHA256SUMS.txt` lists a SHA-256 checksum for every file.

Desktop packages include the command-line tool, `stencilcraft-cli`, alongside the app. On macOS, `stencilcraft-cli` is a separate download.

### Windows

| Your PC | Installer | Portable |
| --- | --- | --- |
| Most PCs (64-bit Intel or AMD) | `stencilcraft-<ver>-windows-x64.msi` | `stencilcraft-<ver>-windows-x64-portable.zip` |
| ARM PCs, such as Snapdragon | `stencilcraft-<ver>-windows-arm64.msi` | `stencilcraft-<ver>-windows-arm64-portable.zip` |
| 32-bit Windows | `stencilcraft-<ver>-windows-x86.msi` | `stencilcraft-<ver>-windows-x86-portable.zip` |

The `.msi` installer installs StencilCraft and adds it to the Start menu. The portable `.zip` needs no installation: unpack it and run `stencilcraft.exe`.

### macOS

Download `stencilcraft-<ver>-macos-universal.dmg`, open it, and drag **StencilCraft** to **Applications**. It runs natively on Apple silicon and Intel Macs.

The command-line tool is `stencilcraft-cli-<ver>-macos-universal.zip`.

### Linux

| Format | File | Notes |
| --- | --- | --- |
| AppImage | `stencilcraft-<ver>-linux-x86_64.AppImage` | Runs on most distributions; no install needed |
| Flatpak | `stencilcraft-<ver>-linux-x86_64.flatpak` | Install with `flatpak install --user <file>` |
| Debian, Ubuntu | `stencilcraft-<ver>-linux-x86_64.deb` | Install with `sudo apt install ./<file>` |
| Fedora, RHEL, openSUSE | `stencilcraft-<ver>-linux-x86_64.rpm` | Install with `sudo dnf install ./<file>` |
| Arch Linux | `stencilcraft-<ver>-linux-x86_64.pkg.tar.zst` | Install with `sudo pacman -U <file>` |
| Tarball | `stencilcraft-<ver>-linux-x86_64.tar.gz` | Unpack anywhere |

ARM64 builds (`aarch64` in place of `x86_64`) are also published, along with RISC-V (`riscv64`) packages.

### FreeBSD

FreeBSD 15.1 or later is required. FreeBSD 14.x is not supported.

Download `stencilcraft-<ver>-freebsd-x86_64.tar.gz` (or `freebsd-aarch64` for ARM64) and unpack it.

## Build from source

StencilCraft builds with Rust 1.95 or newer:

```
git clone https://github.com/storytold/stencilcraft.git
cd stencilcraft
cargo run --release --locked -p stencilcraft
```

To build the headless CLI as well:

```
cargo build --release --locked -p stencilcraft-cli
```

## Update

StencilCraft does not check for updates itself.

- **ArtCraft Launcher**: notifies you when a new build is out and updates StencilCraft in place.

- **Installer, DMG, `.deb`, `.rpm`, Arch package**: install the newer package over the existing one.

- **AppImage, Flatpak, tarball, portable zip**: download the new build and replace the old one.

## Uninstall

- **Windows**: open **Settings › Apps**, find StencilCraft and choose **Uninstall**. For the portable zip, delete its folder.

- **macOS**: move **StencilCraft** from **Applications** to the Trash.

- **Linux**: remove the package with your package manager, run `flatpak uninstall ai.storyteller.stencilcraft` for the Flatpak, or delete the AppImage or unpacked tarball.

Your `.stencilcraft` documents are not removed.
