$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$outDll = Join-Path $dir "AerocamVcam.dll"
$resDll = Join-Path (Split-Path -Parent $dir) "src-tauri\resources\AerocamVcam.dll"
$cpp = Join-Path $dir "AerocamVcam.cpp"
$def = Join-Path $dir "AerocamVcam.def"

Write-Host "Compiling AerocamVcam.dll..."
& g++ -shared -O2 -static -static-libgcc -static-libstdc++ "-Wl,--kill-at" $cpp $def -o $outDll -lstrmiids -lole32 -loleaut32 -luuid -ladvapi32 -lwinmm

if ($LASTEXITCODE -ne 0) { throw "g++ failed for AerocamVcam.dll" }

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $resDll) | Out-Null
Copy-Item $outDll $resDll -Force
Write-Host "Built and copied: $resDll ($([math]::Round((Get-Item $resDll).Length / 1KB, 1)) KB)"
