# AYAT Windows Desktop Build & Verification Script (Run on Windows 10/11)
# Builds the React Studio bundle + PyInstaller AYAT.exe and computes SHA-256 release hash.

param([switch]$CreateDesktopShortcuts)

$ErrorActionPreference = "Stop"

function Get-AyatPython {
    $venvPython = "ayat_runtime\.venv\Scripts\python.exe"
    if (Test-Path $venvPython) { return (Resolve-Path $venvPython).Path }
    if (Get-Command py -ErrorAction SilentlyContinue) { return "py" }
    return "python"
}

Write-Host "==> 1/5 Building AYAT Studio frontend bundle..."
npm run build

Write-Host "==> 2/5 Creating Python 3.11+ virtual environment..."
$pythonCmd = Get-AyatPython
if (-not (Test-Path "ayat_runtime\.venv")) {
    if ($pythonCmd -eq "py") {
        py -3 -m venv ayat_runtime\.venv
    } else {
        & $pythonCmd -m venv ayat_runtime\.venv
    }
}
& "ayat_runtime\.venv\Scripts\pip.exe" install --upgrade pip
& "ayat_runtime\.venv\Scripts\pip.exe" install -r ayat_runtime\requirements.txt

Write-Host "==> 3/5 Running Python AYAT runtime verification tests..."
$env:PYTHONPATH = "ayat_runtime"
& "ayat_runtime\.venv\Scripts\python.exe" -m unittest discover -s ayat_runtime\tests -v

Write-Host "==> 4/5 Packaging Windows AYAT.exe via PyInstaller..."
& "ayat_runtime\.venv\Scripts\pyinstaller.exe" --noconfirm --distpath dist --workpath build\pyinstaller ayat_runtime\packaging\ayat.spec

Write-Host "==> 5/5 Generating SHA-256 release checksum..."
$exePath = "dist\AYAT_Desktop\AYAT.exe"
if (Test-Path $exePath) {
    (Get-Location).Path | Out-File -Encoding utf8 "dist\AYAT_Desktop\ayat_studio_root.txt"
    $hash = (Get-FileHash -Algorithm SHA256 $exePath).Hash
    "$hash  AYAT.exe" | Out-File -Encoding utf8 "dist\AYAT_Desktop\AYAT.exe.sha256"
    Write-Host "Build complete: $exePath (SHA-256: $hash)"
} else {
    throw "Expected executable not found at $exePath"
}

if ($CreateDesktopShortcuts) {
    $target = (Resolve-Path $exePath).Path
    $desktop = [Environment]::GetFolderPath("DesktopDirectory")
    $shortcutHost = New-Object -ComObject WScript.Shell
    foreach ($mode in @("Chat", "Talk")) {
        $link = Join-Path $desktop "AYAT $mode.lnk"
        if (Test-Path $link) { continue }
        $shortcut = $shortcutHost.CreateShortcut($link)
        $shortcut.TargetPath = $target
        $shortcut.Arguments = "--mode=" + $mode.ToLowerInvariant()
        $shortcut.WorkingDirectory = Split-Path -Parent $target
        $shortcut.IconLocation = "$target,0"
        $shortcut.Save()
        Write-Host "Created $link"
    }
}
