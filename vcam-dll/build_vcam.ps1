$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $dir
$outDll = Join-Path $dir "AerocamVcam.dll"
$resDll = Join-Path $repoRoot "src-tauri\resources\AerocamVcam.dll"
$relDll = Join-Path $repoRoot "release\AerocamVcam.dll"
$cpp = Join-Path $dir "AerocamVcam.cpp"
$def = Join-Path $dir "AerocamVcam.def"

Write-Host "Compiling hardened AerocamVcam.dll..."
& g++ -shared -O2 -fstack-protector-strong -s `
    -static -static-libgcc -static-libstdc++ `
    "-Wl,--kill-at,--dynamicbase,--high-entropy-va,--nxcompat" `
    $cpp $def -o $outDll `
    -lstrmiids -lole32 -loleaut32 -luuid -ladvapi32 -lwinmm

if ($LASTEXITCODE -ne 0) { throw "g++ failed for AerocamVcam.dll" }

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $resDll) | Out-Null
Copy-Item $outDll $resDll -Force

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $relDll) | Out-Null
Copy-Item $outDll $relDll -Force

$sizeKb = [math]::Round((Get-Item $resDll).Length / 1KB, 1)
Write-Host "Built and synced: $resDll & $relDll ($sizeKb KB)"
