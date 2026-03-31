param(
    [int]$Port = 8765
)

$projectRoot = Split-Path -Parent $PSScriptRoot
$uiRoot = Join-Path $projectRoot "ui"

if (-not (Test-Path $uiRoot)) {
    Write-Error "UI folder not found: $uiRoot"
    exit 1
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()

Write-Host "Serving CNC Drawer UI at http://localhost:$Port/draw.html"
Write-Host "Press Ctrl+C to stop."
Start-Process "http://localhost:$Port/draw.html"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $requestPath = $context.Request.Url.AbsolutePath.TrimStart('/')
        if ([string]::IsNullOrWhiteSpace($requestPath)) {
            $requestPath = "draw.html"
        }

        $filePath = Join-Path $uiRoot $requestPath
        if (-not (Test-Path $filePath)) {
            $context.Response.StatusCode = 404
            $context.Response.Close()
            continue
        }

        $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
        switch ($extension) {
            ".html" { $context.Response.ContentType = "text/html; charset=utf-8" }
            ".css" { $context.Response.ContentType = "text/css; charset=utf-8" }
            ".js" { $context.Response.ContentType = "application/javascript; charset=utf-8" }
            default { $context.Response.ContentType = "application/octet-stream" }
        }

        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $context.Response.ContentLength64 = $bytes.Length
        $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        $context.Response.Close()
    }
}
finally {
    if ($null -ne $listener) {
        try {
            if ($listener.IsListening) {
                $listener.Stop()
            }
        }
        catch [System.ObjectDisposedException] {
        }

        try {
            $listener.Close()
        }
        catch [System.ObjectDisposedException] {
        }
    }
}
