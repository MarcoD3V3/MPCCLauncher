# Script de PowerShell para build sin problemas de firma
# Configurar variables de entorno para deshabilitar completamente la firma
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
$env:WIN_CSC_LINK = ""
$env:SKIP_NOTARIZATION = "true"
$env:ELECTRON_BUILDER_ALLOW_UNRESOLVED_SIGN = "true"

# Limpiar TODA la cache de electron-builder
Write-Host "Limpiando cache de electron-builder..."
if (Test-Path "$env:LOCALAPPDATA\electron-builder\Cache") {
    Remove-Item -Recurse -Force "$env:LOCALAPPDATA\electron-builder\Cache" -ErrorAction SilentlyContinue
    Write-Host "Cache completamente limpiada"
}

# Crear directorio winCodeSign vacío para evitar descarga
$winCodeSignDir = "$env:LOCALAPPDATA\electron-builder\Cache\winCodeSign"
if (-not (Test-Path $winCodeSignDir)) {
    New-Item -ItemType Directory -Path $winCodeSignDir -Force | Out-Null
    Write-Host "Directorio winCodeSign creado (vacío) para evitar descarga"
}

# Ejecutar build con configuración que evita firma
Write-Host "Ejecutando build sin firma de código..."
Write-Host "NOTA: Si aparece error de enlaces simbólicos, ejecuta PowerShell como Administrador"
npx electron-builder --win --config.win.sign=null

