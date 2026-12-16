<!-- Bajado de https://craft.wiki/apps/loopcraft/install-update/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Install and update

> **Developer Builds only for now:** LoopCraft has not cut a stable release yet. Signed nightly **Developer Builds** are published on [GitHub Releases](https://github.com/storytold/loopcraft/releases) and available through ArtCraft Launcher.

## With ArtCraft Launcher

[ArtCraft Launcher](https://github.com/storytold/craft-launcher) installs, updates and opens every app in the Craft App Suite, including LoopCraft Developer Builds. It picks the right package for your operating system and processor and notifies you when a new build is ready.

Download it from its [latest release](https://github.com/storytold/craft-launcher/releases/latest), switch to **Developer Builds** (nightlies), and press **Install** on LoopCraft’s card.

## By hand

All builds are listed on LoopCraft’s [GitHub Releases](https://github.com/storytold/loopcraft/releases) page. In the file names below, `<ver>` is the nightly version tag. `SHA256SUMS.txt` lists a SHA-256 checksum for every file.

Linux and FreeBSD packages include the command-line tool (`loopcraft-cli`, or `loopcraft-nightly-cli` in nightly `.deb`, `.rpm` and Arch packages). For Windows and macOS Developer Builds, build `loopcraft-cli` from source if you need the headless CLI or MCP server before full releases publish standalone CLI archives.

### Windows

Download `loopcraft-<ver>-windows-x86_64-nightly.zip`, unpack it and run `loopcraft.exe`.

### macOS

Download `loopcraft-<ver>-macos-aarch64-nightly.zip` (Apple silicon), unzip it and move **LoopCraft Nightly** to **Applications**.

### Linux

| Format | File | Notes |
| --- | --- | --- |
| AppImage | `loopcraft-<ver>-linux-x86_64.AppImage` | Runs on most distributions; no install needed |
| Flatpak | `loopcraft-<ver>-linux-x86_64.flatpak` | Install with `flatpak install --user <file>` |
| Debian, Ubuntu | `loopcraft-<ver>-linux-x86_64.deb` | Install with `sudo apt install ./<file>` |
| Fedora, RHEL, openSUSE | `loopcraft-<ver>-linux-x86_64.rpm` | Fedora/RHEL: `sudo dnf install ./<file>`; openSUSE: `sudo zypper install ./<file>` |
| Arch Linux | `loopcraft-<ver>-linux-x86_64.pkg.tar.zst` | Install with `sudo pacman -U <file>` |
| Tarball | `loopcraft-<ver>-linux-x86_64-nightly.tar.gz` | Unpack anywhere |

ARM64 builds (`aarch64` in place of `x86_64`) are also published for AppImage, Flatpak, `.deb`, `.rpm` and Arch Linux.

### FreeBSD

FreeBSD 15.1 or later is required. FreeBSD 14.x is not supported.

Download `loopcraft-<ver>-freebsd-x86_64.pkg` (install with `sudo pkg add ./<file>`) or `loopcraft-<ver>-freebsd-x86_64.tar.gz` (and `freebsd-aarch64` variants for ARM64).

## Build from source

LoopCraft builds with Rust 1.95 or newer. On Linux, also install the ALSA development package (`libasound2-dev` on Debian and Ubuntu):

```
git clone https://github.com/storytold/loopcraft.git
cd loopcraft
cargo run --release --locked -p loopcraft -- --demo
```

To build the headless CLI and MCP server as well:

```
cargo build --release --locked -p loopcraft-cli
```

Cargo writes the executable to `target/release/loopcraft-cli` (`target\release\loopcraft-cli.exe` on Windows). Run it by that path, copy it into a folder on your `PATH`, or install it onto Cargo’s `PATH` (`~/.cargo/bin`) with:

```
cargo install --locked --path apps/loopcraft-cli
```

To include full non-Latin script support (Japanese, Chinese, Korean, Arabic, Hebrew, Thai and more), clone [craft-fonts](https://github.com/storytold/craft-fonts) and set `CRAFT_FONTS_DIR` to its absolute path when building. Published desktop builds already include these fonts.

## Update

LoopCraft does not check for updates itself.

- **ArtCraft Launcher**: notifies you when a new build is out and updates LoopCraft in place.

- **`.deb`, `.rpm`, Arch package, FreeBSD `.pkg`**: install the newer package over the existing one.

- **Flatpak**: download the newer `.flatpak` bundle and reinstall it with `flatpak install --user <file>` (or run `flatpak update` if installed from a configured remote).

- **AppImage, tarball, macOS or Windows nightly zip**: download the new build and replace the old one.

## Uninstall

- **Windows**: delete the unpacked portable zip folder (or uninstall from **Settings › Apps** if installed via an installer).

- **macOS**: move **LoopCraft Nightly** (or **LoopCraft**) from **Applications** to the Trash.

- **Linux**: remove the package with your package manager, run `flatpak uninstall ai.storyteller.loopcraft.nightly` (or `ai.storyteller.loopcraft` for stable builds) for the Flatpak, or delete the AppImage or unpacked tarball.

- **FreeBSD**: run `sudo pkg delete loopcraft` (or delete the unpacked tarball).

Your `.loopproj` projects and saved audio files are not removed when you uninstall. Files saved inside an unpacked portable folder (such as the Windows nightly zip or a Linux/FreeBSD tarball) are deleted with that folder, so move them out before you delete it.
