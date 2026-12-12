param()
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    $output = @(& node (Join-Path $PSScriptRoot 'prepare-release.mjs'))
    if ($LASTEXITCODE -ne 0) { throw 'Public release preparation failed.' }
    $output | Write-Output
    $paths = @($output | Where-Object { $_ -is [string] -and $_.StartsWith('RELEASE_DIRECTORY=') })
    if ($paths.Count -ne 1) { throw 'The release preparation did not return one directory.' }
    $releaseRoot = (Resolve-Path -LiteralPath (Join-Path $root 'release')).Path
    $folder = Get-Item -LiteralPath $paths[0].Substring('RELEASE_DIRECTORY='.Length)
    if ($folder.Parent.FullName -ne $releaseRoot -or -not $folder.PSIsContainer -or
        -not $folder.Name.StartsWith('stardust-release-')) {
        throw 'The package directory is not inside the intended release folder.'
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    foreach ($name in @('source', 'pages')) {
        $zip = Join-Path $folder.FullName "stardust-christmas-$name.zip"
        [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $folder.FullName $name), $zip,
            [IO.Compression.CompressionLevel]::Optimal, $false)
        $check = [IO.Compression.ZipFile]::OpenRead($zip)
        try {
            if (-not ($check.Entries | Where-Object FullName -eq 'index.html')) { throw "$zip is missing its index.html." }
            if ($name -eq 'source' -and -not ($check.Entries | Where-Object FullName -eq '.github/workflows/deploy-pages.yml')) {
                throw 'The source ZIP is missing the GitHub Pages workflow.'
            }
        } finally { $check.Dispose() }
        Get-FileHash -LiteralPath $zip -Algorithm SHA256 | Select-Object Path, Hash | Format-List
    }
    Write-Output "Release ready: $($folder.FullName)"
} finally { Pop-Location }
