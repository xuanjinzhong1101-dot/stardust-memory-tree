param(
    [switch]$NoBrowser,
    [ValidateRange(1024, 65535)]
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$url = "http://127.0.0.1:$Port/"
$marker = '<meta name="local-tree" content="video-reference-v1">'

function Test-TreePage {
    $response = $null
    $reader = $null
    try {
        $request = [Net.HttpWebRequest]::Create($url)
        $request.Proxy = $null
        $request.Timeout = 1200
        $request.ReadWriteTimeout = 1200
        $response = $request.GetResponse()
        $reader = [IO.StreamReader]::new($response.GetResponseStream())
        $content = $reader.ReadToEnd()
        return $response.StatusCode -eq 200 -and $content.Contains($marker)
    } catch {
        return $false
    } finally {
        if ($reader) { $reader.Dispose() }
        if ($response) { $response.Dispose() }
    }
}

function Find-Python {
    $runtimeCommand = Get-Command Get-AppxPackage -ErrorAction SilentlyContinue
    if ($runtimeCommand) {
        $runtimes = @(Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime.*' -ErrorAction SilentlyContinue |
            Sort-Object Version -Descending)
        foreach ($runtime in $runtimes) {
            $candidate = Join-Path $runtime.InstallLocation 'dependencies\python\python.exe'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
        }
    }
    $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($launcher) { return $launcher.Source }
    $python = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($python -and $python.Source -notlike '*\Microsoft\WindowsApps\*') { return $python.Source }
    throw 'Python 3 was not found. Open Codex to restore its workspace runtime, then run this launcher again.'
}

try {
    $entry = Join-Path $root 'index.html'
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
        throw "The tree page is missing from $root."
    }
    if (-not (Test-TreePage)) {
        # Keep the same origin so the browser can still see the existing album.
        $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
        try { $probe.Start() }
        catch { throw "Port $Port is used by another application. Close that application and run this launcher again. No album data was changed." }
        finally { $probe.Stop() }

        $pythonPath = Find-Python
        $cache = Join-Path $root '.local-server'
        [void][IO.Directory]::CreateDirectory($cache)
        $stdout = Join-Path $cache "server-$Port.stdout.log"
        $stderr = Join-Path $cache "server-$Port.stderr.log"
        $arguments = @('-u', '-m', 'http.server', [string]$Port, '--bind', '127.0.0.1')
        $server = Start-Process -FilePath $pythonPath -ArgumentList $arguments `
            -WorkingDirectory $root -WindowStyle Hidden `
            -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
        $ready = $false
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            if (Test-TreePage) { $ready = $true; break }
            if ($server.HasExited) { break }
            Start-Sleep -Milliseconds 200
        }
        if (-not $ready) {
            throw "The local server did not become ready. See $stderr. Run the launcher again after correcting the error."
        }
        Write-Output "Started local tree in the background (PID $($server.Id))."
    } else {
        Write-Output 'The local tree is already running.'
    }
    Write-Output "Ready: $url"
    Write-Output 'Closing this launcher does not stop the tree. After restarting Windows, run the launcher again.'
    if (-not $NoBrowser) {
        Start-Process -FilePath $url -WindowStyle Hidden
    }
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
