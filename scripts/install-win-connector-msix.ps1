param(
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$PackageName = "com.aura.v3.connector"
$Subject = "CN=AuraV3Dev"
$RootDir = Split-Path -Parent $PSScriptRoot
$MsixPath = Join-Path $RootDir "dist-connector\AuraWindowsConnector.msix"

if ($Uninstall) {
  Get-AppxPackage -Name $PackageName | Remove-AppxPackage
  Write-Host "Uninstalled $PackageName"
  exit 0
}

if (-not (Test-Path $MsixPath)) {
  throw "MSIX not found at $MsixPath. Run 'npm run build:connector' first."
}

$sdkBinRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
$signtool = Get-ChildItem -Path $sdkBinRoot -Filter "signtool.exe" -Recurse -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -like "*\x64\signtool.exe" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1 -ExpandProperty FullName

if (-not $signtool) {
  throw "signtool.exe not found under Windows Kits 10."
}

$cert = Get-ChildItem Cert:\CurrentUser\My |
  Where-Object { $_.Subject -eq $Subject } |
  Select-Object -First 1

if (-not $cert) {
  $cert = New-SelfSignedCertificate `
    -Type Custom `
    -Subject $Subject `
    -KeyUsage DigitalSignature `
    -FriendlyName "Aura V3 Connector Dev Cert" `
    -CertStoreLocation "Cert:\CurrentUser\My" `
    -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
}

$tmpCer = Join-Path $env:TEMP "AuraV3Dev.cer"
Export-Certificate -Cert $cert -FilePath $tmpCer -Force | Out-Null

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
$alreadyTrusted = Get-ChildItem Cert:\LocalMachine\TrustedPeople -ErrorAction SilentlyContinue |
  Where-Object { $_.Thumbprint -eq $cert.Thumbprint }

if ($isAdmin) {
  if (-not $alreadyTrusted) {
    Import-Certificate -FilePath $tmpCer -CertStoreLocation "Cert:\LocalMachine\TrustedPeople" | Out-Null
    Write-Host "Imported certificate into Cert:\LocalMachine\TrustedPeople"
  }
} elseif (-not $alreadyTrusted) {
  Remove-Item $tmpCer -Force -ErrorAction SilentlyContinue
  throw "Sertifikat $($cert.Thumbprint) ($Subject) belum dipercaya di Cert:\LocalMachine\TrustedPeople. Buka PowerShell sebagai Administrator lalu jalankan script ini lagi."
}

Remove-Item $tmpCer -Force -ErrorAction SilentlyContinue

& $signtool sign /fd SHA256 /sha1 $cert.Thumbprint $MsixPath
if ($LASTEXITCODE -ne 0) {
  throw "signtool failed with exit code $LASTEXITCODE"
}

$existing = Get-AppxPackage -Name $PackageName -ErrorAction SilentlyContinue
if ($existing) {
  $existing | Remove-AppxPackage
  Write-Host "Removed existing $PackageName package before reinstall."
}

Add-AppxPackage -Path $MsixPath -ForceApplicationShutdown
Write-Host "Installed $PackageName MSIX package successfully."
