#!/usr/bin/env bash
# Deja en dist/ un programa por sistema, sin nada que instalar aparte. No firma ni publica nada.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
dotnet restore src/Islote -v q
armar() {
  dotnet publish src/Islote -c Release --no-restore -v q -f "$2" -r "$1" --self-contained -o "dist/$1" \
    -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none
}
# El mismo objetivo no se compila dos veces a la vez.
armar win-x64 net10.0-windows10.0.19041.0 & w=$!
{ armar linux-x64 net10.0 && armar osx-arm64 net10.0 && armar osx-x64 net10.0; } & o=$!
wait $w; wait $o
rm -f dist/win-x64/*.pdb
version=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' Directory.Build.props)
for a in arm64 x64; do
  app="dist/osx-$a/Islote.app/Contents"
  mkdir -p "$app/MacOS"
  mv "dist/osx-$a/Islote" "$app/MacOS/"
  sed "s/VERSION/$version/" src/Islote/Recursos/Info.plist > "$app/Info.plist"
  (cd "dist/osx-$a" && python3 -c "import shutil; shutil.make_archive('../Islote-mac-$a', 'zip', '.', 'Islote.app')")
done
ls -lh dist dist/*/
