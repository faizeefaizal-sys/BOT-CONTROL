# AI TRADE Control Center - Windows setup (PowerShell). Creates the Expo project and copies the app source in.
# Needs Node.js 20 LTS or newer (nodejs.org). Easiest: double-click setup-windows.bat.
param(
  [string]$SupabaseUrl = "",
  [string]$SupabaseAnonKey = "",
  [string]$PackageId = "",
  [string]$AppName = "AI TRADE Control Center"
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here

function Need($cmd, $hint) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "Missing: $cmd. $hint" -ForegroundColor Red; exit 1 }
}
Need "node" "Install Node.js LTS from https://nodejs.org, then open a new window and run this again."
Need "npx"  "Install Node.js LTS from https://nodejs.org, then open a new window and run this again."
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 20) { Write-Host "Node.js $((node -v)) is too old. Install Node.js 20 LTS or newer." -ForegroundColor Red; exit 1 }

if (Test-Path "$here\botcontrol") {
  Write-Host "The botcontrol folder already exists. Delete it first if you want a fresh project." -ForegroundColor Yellow; exit 1
}

if (-not $SupabaseUrl)     { $SupabaseUrl     = Read-Host "Supabase Project URL (https://xxxx.supabase.co)" }
if (-not $SupabaseAnonKey) { $SupabaseAnonKey = Read-Host "Supabase anon public key" }
if (-not $PackageId)       { $PackageId       = Read-Host "Android package id (Enter = com.yourname.botcontrol)" }
if (-not $PackageId)       { $PackageId       = "com.yourname.botcontrol" }
$SupabaseUrl = $SupabaseUrl.Trim().TrimEnd('/')
$SupabaseAnonKey = $SupabaseAnonKey.Trim()

function Run($exe, $argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { Write-Host "Failed: $exe $($argList -join ' ')" -ForegroundColor Red; exit 1 }
}

Write-Host "`n1/4 Creating the Expo project (a few minutes)..." -ForegroundColor Cyan
Run "npx" @("--yes", "create-expo-app@latest", "botcontrol", "--template", "blank-typescript", "--yes")
Set-Location "$here\botcontrol"

Write-Host "`n2/4 Installing libraries..." -ForegroundColor Cyan
Run "npx" @("expo", "install", "@supabase/supabase-js", "@react-native-async-storage/async-storage", "react-native-url-polyfill", "react-native-safe-area-context", "expo-linear-gradient", "react-native-svg", "expo-haptics", "@expo/vector-icons")

Write-Host "`n3/4 Copying the AI TRADE Control Center source..." -ForegroundColor Cyan
Copy-Item "$here\app\App.tsx" ".\App.tsx" -Force
Copy-Item "$here\app\src" ".\src" -Recurse -Force
Copy-Item "$here\app\eas.json" ".\eas.json" -Force
if ($SupabaseUrl -and $SupabaseAnonKey) {
  $cfg = "// Written by setup.ps1.`nexport const SUPABASE_URL = '$SupabaseUrl';`nexport const SUPABASE_ANON_KEY = '$SupabaseAnonKey';`n"
  [IO.File]::WriteAllText("$here\botcontrol\src\config.ts", $cfg)   # UTF-8 without BOM
  Write-Host "Wrote src\config.ts"
} else {
  Write-Host "No URL/key given: edit botcontrol\src\config.ts before building." -ForegroundColor Yellow
}

Write-Host "`n4/4 Setting app name and package id..." -ForegroundColor Cyan
$env:APP_NAME = $AppName
$env:PACKAGE_ID = $PackageId
Run "node" @("$here\tools\patch-app-json.js")

Write-Host "`nDone." -ForegroundColor Green
Write-Host "Next, in this window:"
Write-Host "  cd `"$here\botcontrol`""
Write-Host "  npx eas-cli login"
Write-Host "  npx eas-cli build -p android --profile preview"
Write-Host "EAS builds the APK in the cloud and prints a download link (open it on your phone or laptop)."
