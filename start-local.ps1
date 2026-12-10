Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    & python "scripts\start_local.py" @args
} finally {
    Pop-Location
}
