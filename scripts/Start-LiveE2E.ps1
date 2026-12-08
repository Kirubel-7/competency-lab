[CmdletBinding()]
param(
    [string]$DefaultModel,
    [switch]$PrepareOnly
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$appRoot = Join-Path $repo '.next/live-e2e-app'
$stateRoot = Join-Path $repo 'data/live-e2e'
$storageRoot = Join-Path $stateRoot 'siwc'
$url = 'http://127.0.0.1:3160'
$next = Join-Path $repo 'node_modules/next/dist/bin/next'
$sdk = Join-Path $repo '.siwc-devkit/packages/local/dist/index.js'

function Assert-NotRedirected($Path) {
    $item = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
    if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "The live test path must stay local to the workspace: $Path"
    }
}

function Set-StagedValue($File, $Original, $Replacement) {
    $path = Join-Path $appRoot $File
    $content = [IO.File]::ReadAllText($path)
    $first = $content.IndexOf($Original, [StringComparison]::Ordinal)
    if ($first -lt 0 -or $content.IndexOf($Original, $first + $Original.Length, [StringComparison]::Ordinal) -ge 0) {
        throw "Could not apply the isolated runtime setting in $File. The main application was not started."
    }
    [IO.File]::WriteAllText($path, $content.Replace($Original, $Replacement))
}

if (!(Test-Path -LiteralPath $next -PathType Leaf) -or !(Test-Path -LiteralPath $sdk -PathType Leaf)) {
    throw 'The existing Next.js dependencies and built SIWC DevKit are required.'
}
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 3160)
try {
    $listener.Start()
} catch {
    throw "Port 3160 is in use. Stop the existing live-test server before preparing another copy."
} finally {
    $listener.Stop()
}

foreach ($path in @(
    (Join-Path $repo '.next'), (Join-Path $repo 'data'), $appRoot, $stateRoot, $storageRoot,
    (Join-Path $stateRoot 'competency.db'), (Join-Path $stateRoot 'competency.db-shm'),
    (Join-Path $stateRoot 'competency.db-wal'), (Join-Path $stateRoot 'ai-settings.json')
)) {
    Assert-NotRedirected $path
}
New-Item -ItemType Directory -Path $appRoot, $stateRoot, $storageRoot -Force | Out-Null

# Copy only the application inputs. Main data, environment files and credentials stay out of this copy.
foreach ($file in @('src', 'public', 'package.json', 'tsconfig.json', 'next.config.ts', 'next-env.d.ts', 'AGENTS.md')) {
    Assert-NotRedirected (Join-Path $appRoot $file)
    Copy-Item -LiteralPath (Join-Path $repo $file) -Destination $appRoot -Recurse -Force
}
$repoLiteral = ConvertTo-Json -InputObject $repo -Compress
$dataLiteral = ConvertTo-Json -InputObject $stateRoot -Compress
$dbLiteral = ConvertTo-Json -InputObject (Join-Path $stateRoot 'competency.db') -Compress
$storageLiteral = ConvertTo-Json -InputObject $storageRoot -Compress
$sdkLiteral = ConvertTo-Json -InputObject $sdk -Compress
Set-StagedValue 'next.config.ts' 'turbopack: {' ("turbopack: {`n    root: " + $repoLiteral + ',')
Set-StagedValue 'src/lib/db/index.ts' '"data/competency.db"' $dbLiteral
Set-StagedValue 'src/lib/ai/settings.ts' 'join(process.cwd(), "data")' $dataLiteral
Set-StagedValue 'src/lib/ai/siwc.ts' 'join(process.cwd(), ".siwc-devkit", "packages", "local", "dist", "index.js")' $sdkLiteral
Set-StagedValue 'src/lib/ai/siwc.ts' 'appName: "Competency Lab",' ('appName: "Competency Lab (Live Test)",' + "`n    storageDir: " + $storageLiteral + ',')

Push-Location -LiteralPath $appRoot
try {
    $initializer = Join-Path $PSScriptRoot 'prepare-live-e2e.mjs'
    if ($DefaultModel) { & node $initializer $DefaultModel } else { & node $initializer }
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the isolated live-test database.' }
    if (!$PrepareOnly) {
        Write-Host "Live test: $url (Ctrl+C stops this server)"
        & node $next dev --hostname 127.0.0.1 --port 3160
    }
} finally {
    Pop-Location
}
