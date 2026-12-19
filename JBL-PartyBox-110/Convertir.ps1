# Ejecutar en Windows PowerShell 5.1 con la carpeta de una copia de confianza de CodeWalker.
param([Parameter(Mandatory=$true)][string]$CarpetaCodeWalker)
$ErrorActionPreference = 'Stop'
$dll = (Resolve-Path -LiteralPath (Join-Path $CarpetaCodeWalker 'CodeWalker.Core.dll')).Path
$core = [Reflection.Assembly]::LoadFrom($dll)
$nombre = 'jbl_partybox_110'
$fuentes = Join-Path $PSScriptRoot 'CodeWalker'
$stream = Join-Path $PSScriptRoot "$nombre\stream"
$archivos = @{}
foreach ($tipo in @('Ydr','Ytyp')) {
    $ext = $tipo.ToLowerInvariant()
    $destino = Join-Path $stream "$nombre.$ext"
    if (Test-Path -LiteralPath $destino) { throw "Ya existe $destino. Usa una carpeta nueva." }
    $clase = $core.GetType("CodeWalker.GameFiles.Xml$tipo", $true)
    $doc = New-Object System.Xml.XmlDocument
    $doc.XmlResolver = $null
    $doc.Load((Join-Path $fuentes "$nombre.$ext.xml"))
    $metodo = $clase.GetMethods() | Where-Object {
        $p = $_.GetParameters()
        $_.IsStatic -and $_.Name -eq "Get$tipo" -and $p.Count -ge 1 -and
        $p[0].ParameterType -eq [System.Xml.XmlDocument] -and
        ($p.Count -eq 1 -or ($p.Count -eq 2 -and $p[1].ParameterType -eq [string]))
    } | Sort-Object { $_.GetParameters().Count } -Descending | Select-Object -First 1
    if (!$metodo) { throw "Version no compatible. Usa Import XML en CodeWalker." }
    $argumentos = [object[]]@($doc)
    if ($metodo.GetParameters().Count -eq 2) { $argumentos += ($fuentes + '\') }
    $recurso = $metodo.Invoke($null, $argumentos)
    [byte[]]$datos = $recurso.Save()
    if ($datos.Length -lt 32 -or [Text.Encoding]::ASCII.GetString($datos,0,4) -ne 'RSC7') {
        throw "CodeWalker no produjo un archivo RSC7 para $ext."
    }
    $archivos[$destino] = $datos
}
foreach ($ruta in $archivos.Keys) {
    $f = [IO.File]::Open($ruta, [IO.FileMode]::CreateNew)
    try { $f.Write($archivos[$ruta], 0, $archivos[$ruta].Length) } finally { $f.Dispose() }
}
Write-Output "Archivos generados en $stream. Revisa el modelo en CodeWalker antes de probarlo en FiveM."
