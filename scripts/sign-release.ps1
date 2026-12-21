param(
  [Parameter(Mandatory = $true)]
  [string]$Thumbprint,
  [string]$TimestampUrl = "http://timestamp.digicert.com"
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$sdkBinRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
$signtool = Get-ChildItem -Path $sdkBinRoot -Filter "signtool.exe" -Recurse -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -like "*\x64\signtool.exe" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1 -ExpandProperty FullName

if (-not $signtool) {
  throw "signtool.exe not found under Windows Kits 10."
}

$targets = @(
  Get-ChildItem -Path (Join-Path $RootDir "release") -Filter "Aura-V3-*.exe" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName
  Join-Path $RootDir "dist-connector\AuraWindowsConnector.msix"
) | Where-Object { $_ -and (Test-Path $_) }

if ($targets.Count -eq 0) {
  throw "No release artifacts found to sign. Run 'npm run dist:win' first."
}

foreach ($file in $targets) {
  Write-Host "Signing $file ..."
  & $signtool sign /fd SHA256 /tr $TimestampUrl /td SHA256 /sha1 $Thumbprint $file
  if ($LASTEXITCODE -ne 0) {
    throw "signtool failed for $file with exit code $LASTEXITCODE"
  }
}

Write-Host "Signed $($targets.Count) release artifact(s) successfully."
