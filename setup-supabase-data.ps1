$ErrorActionPreference = "Stop"
$nodeDir = "C:\Users\USER\.gemini\antigravity\scratch\node"
if (Test-Path "$nodeDir\node.exe") {
  $env:Path = "$nodeDir;" + $env:Path
}

$serverDir = "C:\Users\USER\.gemini\antigravity\scratch\mewar-notes-portal\server"
Set-Location $serverDir

Write-Host "1/2 Seeding departments, starter notes, and 4,383 students via Supabase API..." -ForegroundColor Magenta
& node.exe src/scripts/seedViaApi.js

Write-Host "2/2 Running one-time Chief Admin bootstrap (ASHOKKUMARGADIYA301126)..." -ForegroundColor Magenta
& node.exe src/scripts/bootstrapChiefAdmin.js

Write-Host "Supabase setup complete!" -ForegroundColor Green
