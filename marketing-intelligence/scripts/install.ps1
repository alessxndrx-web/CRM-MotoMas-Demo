$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'local.mjs') up
exit $LASTEXITCODE
