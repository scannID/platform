# Kode local dev — one command to start Keycloak + backend (+ optional frontends).
# Usage:
#   .\start-dev.ps1              # Keycloak + API (H2)
#   .\start-dev.ps1 -Frontend    # also npm run dev on :5173
#   .\start-dev.ps1 -Admin       # also admin console on :5174
#   .\start-dev.ps1 -All         # everything over HTTP (no cert warning; rent/phone QRs work)
#   .\start-dev.ps1 -All -Https  # HTTPS for gate-scanner camera (self-signed cert warning)

param(
    [switch]$Frontend,
    [switch]$Admin,
    [switch]$All,
    [switch]$Https,
    [switch]$Http,
    [switch]$SkipKeycloak,
    [switch]$SkipBackend,
    [string]$HostIp
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$JavaHome = 'C:\Program Files\Microsoft\jdk-21.0.11.10-hotspot'
$KeycloakBin = Join-Path $Root 'backend\keycloak-26.0.7\bin'
$BackendDir = Join-Path $Root 'backend'
$MavenBin = 'C:\Users\Alsek\tools\apache-maven-3.9.9\bin'
$LauncherDir = Join-Path $Root '.dev\launchers'

if ($HostIp -match '^-') {
    throw "Invalid -HostIp value '$HostIp'. Use -All, -Frontend, or -Admin switches instead."
}

if ($Http -and $Https) {
    throw 'Pass either -Http or -Https, not both.'
}

if ($All) {
    $Frontend = $true
    $Admin = $true
}
# Gate-scanner camera needs HTTPS (-Https). Plain -All stays on HTTP so
# localhost works with no "Your connection is not private" interstitial.

if (-not $HostIp) {
    # Prefer Wi-Fi LAN IP so phone QRs reach this PC on the current network.
    $candidates = @(
        Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
            $_.IPAddress -notlike '127.*' -and
            $_.IPAddress -notlike '169.254.*' -and
            $_.PrefixOrigin -ne 'WellKnown'
        }
    )
    $wifi = $candidates | Where-Object { $_.InterfaceAlias -match 'Wi-?Fi|WLAN' } | Select-Object -First 1
    $HostIp = if ($wifi) { $wifi.IPAddress } else { ($candidates | Select-Object -First 1).IPAddress }
}
if (-not $HostIp) {
    $HostIp = 'localhost'
}

$WebScheme = if ($Https) { 'https' } else { 'http' }
# API stays HTTP locally; Vite proxies /api so phones only need :5173.
# WS stays ws:// (backend is not TLS) — same-origin pages talk to API via the Vite proxy.
$ScanBaseUrl = "${WebScheme}://$HostIp`:5173"
$ApiBaseUrl = "http://$HostIp`:4000/api"
$WsBaseUrl = "ws://$HostIp`:4000"
# Desktop Keycloak stays on localhost; realm bootstrap also adds LAN redirect URIs.
$KeycloakUrl = 'http://localhost:8080'
$DevHttpsFlag = if ($Https) { '1' } else { '0' }

Write-Host "  QR / phone host: $ScanBaseUrl" -ForegroundColor DarkGray
if ($Https) {
    Write-Host '  HTTPS on — gate camera + phone Web Crypto work after accepting the cert once.' -ForegroundColor DarkGray
}

function Read-DotEnvValue([string]$Path, [string]$Key) {
    if (-not (Test-Path $Path)) { return '' }
    $line = Get-Content $Path -ErrorAction SilentlyContinue |
        Where-Object { $_ -match ("^\s*" + [regex]::Escape($Key) + "\s*=") } |
        Select-Object -First 1
    if (-not $line) { return '' }
    return ($line -replace ("^\s*" + [regex]::Escape($Key) + "\s*=\s*"), '').Trim().Trim('"').Trim("'")
}

function Read-LauncherEnv([string]$Name, [string]$Key) {
    $path = Join-Path $LauncherDir "$Name.ps1"
    if (-not (Test-Path $path)) { return '' }
    $line = Get-Content $path -ErrorAction SilentlyContinue |
        Where-Object { $_ -match ("^\s*\`$env:" + [regex]::Escape($Key) + "\s*=") } |
        Select-Object -First 1
    if (-not $line) { return '' }
    if ($line -match "=\s*'([^']*)'") { return $Matches[1] }
    if ($line -match '=\s*"([^"]*)"') { return $Matches[1] }
    return ($line -replace ("^\s*\`$env:" + [regex]::Escape($Key) + "\s*=\s*"), '').Trim().Trim('"').Trim("'")
}

# Keep .env files in sync so a leftover Vite/.env doesn't bake a dead DHCP lease into QRs.
function Sync-ScanBaseEnv([string]$Path, [hashtable]$Replacements) {
    if (-not (Test-Path $Path)) { return $false }
    $text = Get-Content $Path -Raw
    if ($null -eq $text) { $text = '' }
    $next = $text
    foreach ($key in $Replacements.Keys) {
        $val = $Replacements[$key]
        if ($next -match "(?m)^\s*$([regex]::Escape($key))\s*=") {
            $next = [regex]::Replace($next, "(?m)^\s*$([regex]::Escape($key))\s*=.*$", "$key=$val")
        } else {
            if ($next.Length -gt 0 -and -not $next.EndsWith("`n")) { $next += "`n" }
            $next += "$key=$val`n"
        }
    }
    if ($next -ne $text) {
        Set-Content -Path $Path -Value $next -NoNewline
        Write-Host "  updated $(Split-Path $Path -Leaf) → $ScanBaseUrl" -ForegroundColor DarkGray
        return $true
    }
    return $false
}

$previousScanBase = Read-DotEnvValue (Join-Path $Root '.env') 'VITE_SCAN_BASE_URL'
if (-not $previousScanBase) {
    $previousScanBase = Read-DotEnvValue (Join-Path $Root 'backend\.env') 'SCAN_BASE_URL'
}
$scanHostChanged = $previousScanBase -and ($previousScanBase.TrimEnd('/') -ne $ScanBaseUrl.TrimEnd('/'))

[void](Sync-ScanBaseEnv (Join-Path $Root '.env') @{
    VITE_API_BASE_URL  = $ApiBaseUrl
    VITE_SCAN_BASE_URL = $ScanBaseUrl
    VITE_WS_BASE_URL   = $WsBaseUrl
    VITE_KEYCLOAK_URL  = $KeycloakUrl
    VITE_DEV_HTTPS     = $DevHttpsFlag
})
[void](Sync-ScanBaseEnv (Join-Path $Root 'backend\.env') @{
    SCAN_BASE_URL = $ScanBaseUrl
})

# Stale one-off launchers have historically reintroduced dead DHCP IPs (e.g. .219).
Get-ChildItem -Path $LauncherDir -Filter 'backend-*.ps1' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'backend.ps1' } |
    ForEach-Object {
        Write-Host "  removing stale launcher $($_.Name)" -ForegroundColor Yellow
        Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
    }

$launcherFrontendScan = Read-LauncherEnv 'frontend' 'VITE_SCAN_BASE_URL'
$launcherFrontendHttps = Read-LauncherEnv 'frontend' 'VITE_DEV_HTTPS'
$launcherBackendScan = Read-LauncherEnv 'backend' 'SCAN_BASE_URL'
$frontendEnvStale = (
    ($launcherFrontendScan -and ($launcherFrontendScan.TrimEnd('/') -ne $ScanBaseUrl.TrimEnd('/'))) -or
    ($launcherFrontendHttps -and ($launcherFrontendHttps -ne $DevHttpsFlag))
)
$backendEnvStale = $launcherBackendScan -and ($launcherBackendScan.TrimEnd('/') -ne $ScanBaseUrl.TrimEnd('/'))

# -All always bounce API + SPAs so a prior manual restart cannot leave QR host/scheme drift.
$refreshBackend = $All -or $scanHostChanged -or $backendEnvStale
$refreshFrontend = $All -or $scanHostChanged -or $frontendEnvStale
$refreshAdmin = $All -or $scanHostChanged -or $frontendEnvStale

if ($scanHostChanged) {
    Write-Host "  scan host changed: $previousScanBase → $ScanBaseUrl (will refresh listeners)" -ForegroundColor Yellow
} elseif ($All) {
    Write-Host '  -All: forcing API + SPA refresh so QR URLs match this Wi-Fi lease' -ForegroundColor Yellow
} elseif ($frontendEnvStale -or $backendEnvStale) {
    Write-Host '  launcher env stale vs current Wi-Fi — refreshing mismatched services' -ForegroundColor Yellow
}

function Test-PortListening([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Stop-PortListeners([int]$Port, [string]$Label) {
    $pids = @(
        Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique
    ) | Where-Object { $_ -and $_ -gt 0 }
    if (-not $pids.Count) { return $false }
    Write-Host "  restarting $Label on :$Port (PID $($pids -join ', '))..." -ForegroundColor Yellow
    foreach ($procId in $pids) {
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline -and (Test-PortListening $Port)) {
        Start-Sleep -Milliseconds 400
    }
    return $true
}

function Wait-HttpReady {
    param(
        [string]$Url,
        [string]$Label,
        [int]$TimeoutSec = 180
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        try {
            # Dev HTTPS uses a self-signed cert — skip validation for readiness only.
            if ($Url -match '^https://') {
                try {
                    add-type @"
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class KodeDevCert { public static void Trust() {
  ServicePointManager.ServerCertificateValidationCallback = delegate { return true; };
}}
"@
                    [KodeDevCert]::Trust()
                } catch { }
            }
            $null = Invoke-WebRequest -Uri $Url -TimeoutSec 5 -UseBasicParsing
            Write-Host "  OK $Label" -ForegroundColor Green
            return $true
        } catch {
            if ($_.Exception.Response) {
                Write-Host "  OK $Label (HTTP $([int]$_.Exception.Response.StatusCode))" -ForegroundColor Green
                return $true
            }
        }
        Write-Host "  waiting for $Label..."
        Start-Sleep -Seconds 3
    }
    Write-Host "  TIMEOUT waiting for $Label" -ForegroundColor Red
    return $false
}

function Start-DevWindow {
    param(
        [string]$Name,
        [string]$Title,
        [string]$WorkingDirectory,
        [string[]]$Lines
    )

    New-Item -ItemType Directory -Force -Path $LauncherDir | Out-Null
    $launcher = Join-Path $LauncherDir "$Name.ps1"
    $body = @(
        "`$Host.UI.RawUI.WindowTitle = '$Title'"
        "Set-Location -LiteralPath '$WorkingDirectory'"
    ) + $Lines
    Set-Content -Path $launcher -Value ($body -join "`n") -Encoding UTF8

    Start-Process powershell -ArgumentList @(
        '-NoExit',
        '-ExecutionPolicy', 'Bypass',
        '-File', $launcher
    )
}

Write-Host ''
Write-Host 'Starting Kode dev stack...' -ForegroundColor Cyan
Write-Host ''

if (-not (Test-Path $JavaHome)) {
    throw "JAVA_HOME not found: $JavaHome"
}

$env:JAVA_HOME = $JavaHome
$env:Path = "$JavaHome\bin;$MavenBin;$env:Path"

if (-not $SkipKeycloak) {
    if (Test-PortListening 8080) {
        Write-Host 'Keycloak already listening on :8080' -ForegroundColor Yellow
    } else {
        if (-not (Test-Path (Join-Path $KeycloakBin 'kc.bat'))) {
            throw "Keycloak not found: $KeycloakBin\kc.bat"
        }
        Write-Host 'Starting Keycloak on :8080...'
        Start-DevWindow -Name 'keycloak' -Title 'Kode Keycloak' -WorkingDirectory $KeycloakBin -Lines @(
            "`$env:JAVA_HOME = '$JavaHome'"
            "`$env:Path = `"`$env:JAVA_HOME\bin;`$env:Path`""
            "`$env:KC_BOOTSTRAP_ADMIN_USERNAME = 'admin'"
            "`$env:KC_BOOTSTRAP_ADMIN_PASSWORD = 'admin'"
            "`$env:KEYCLOAK_ADMIN = 'admin'"
            "`$env:KEYCLOAK_ADMIN_PASSWORD = 'admin'"
            '.\kc.bat start-dev --http-port=8080'
        )
        Wait-HttpReady -Url 'http://localhost:8080' -Label 'Keycloak :8080' | Out-Null
    }

    $realmSetup = Join-Path $Root 'backend\setup-scanny-realm.ps1'
    if (Test-Path $realmSetup) {
        Write-Host 'Bootstrapping scanny realm (clients + local users)...'
        & $realmSetup
    }

    # Email component: SMTP sink (:1025) + Keycloak realm SMTP / scanny email theme
    # Needed for Admin Accounts + property Staff invite links (executeActionsEmail).
    $emailEnsure = Join-Path $Root 'backend\scripts\ensure-dev-email.ps1'
    if (Test-Path $emailEnsure) {
        Write-Host 'Ensuring email component (SMTP sink + Keycloak mail)...'
        & $emailEnsure
    }
}

if (-not $SkipBackend) {
    if ($refreshBackend -and (Test-PortListening 4000)) {
        # Backend embeds SCAN_BASE_URL into qrCodeUrl — restart so phone links match this DHCP lease.
        [void](Stop-PortListeners 4000 'backend')
    } elseif (Test-PortListening 4000) {
        Write-Host 'Backend already listening on :4000' -ForegroundColor Yellow
    }
    if (-not (Test-PortListening 4000)) {
        Write-Host 'Starting backend API on :4000 (profile: h2)...'
        $dotenv = Join-Path $Root '.env'
        function Get-DotEnvValue([string]$Key) {
            $fromEnv = [Environment]::GetEnvironmentVariable($Key)
            if ($fromEnv) { return $fromEnv }
            if (-not (Test-Path $dotenv)) { return '' }
            $line = Get-Content $dotenv | Where-Object { $_ -match ("^\s*" + [regex]::Escape($Key) + "\s*=") } | Select-Object -First 1
            if (-not $line) { return '' }
            return ($line -replace ("^\s*" + [regex]::Escape($Key) + "\s*=\s*"), '').Trim().Trim('"').Trim("'")
        }
        $pexelsKey = Get-DotEnvValue 'PEXELS_API_KEY'
        $waEnabled = Get-DotEnvValue 'WHATSAPP_ENABLED'
        if (-not $waEnabled) { $waEnabled = 'false' }
        $waUrl = Get-DotEnvValue 'WHATSAPP_API_URL'
        $waToken = Get-DotEnvValue 'WHATSAPP_API_TOKEN'
        $waFrom = Get-DotEnvValue 'WHATSAPP_FROM_NUMBER'
        Start-DevWindow -Name 'backend' -Title 'Kode Backend' -WorkingDirectory $BackendDir -Lines @(
            "`$env:JAVA_HOME = '$JavaHome'"
            "`$env:Path = `"`$env:JAVA_HOME\bin;$MavenBin;`$env:Path`""
            "`$env:SCAN_BASE_URL = '$ScanBaseUrl'"
            "`$env:PEXELS_API_KEY = '$pexelsKey'"
            "`$env:WHATSAPP_ENABLED = '$waEnabled'"
            "`$env:WHATSAPP_API_URL = '$waUrl'"
            "`$env:WHATSAPP_API_TOKEN = '$waToken'"
            "`$env:WHATSAPP_FROM_NUMBER = '$waFrom'"
            '.\mvnw.cmd -q -DskipTests spring-boot:run "-Dspring-boot.run.profiles=h2"'
        )
        Wait-HttpReady -Url 'http://localhost:4000/health' -Label 'API :4000/health' -TimeoutSec 240 | Out-Null
    }
}

if ($Frontend) {
    if ($refreshFrontend -and (Test-PortListening 5173)) {
        # Vite bakes VITE_SCAN_BASE_URL / HTTPS at boot — must match phone QR scheme+host.
        [void](Stop-PortListeners 5173 'frontend')
    } elseif (Test-PortListening 5173) {
        Write-Host 'Frontend already listening on :5173' -ForegroundColor Yellow
    }
    if (-not (Test-PortListening 5173)) {
        Write-Host "Starting merchant app on :5173 ($WebScheme)..."
        Start-DevWindow -Name 'frontend' -Title 'Kode Frontend' -WorkingDirectory $Root -Lines @(
            "`$env:VITE_DEV_HTTPS = '$DevHttpsFlag'"
            "`$env:VITE_API_BASE_URL = '$ApiBaseUrl'"
            "`$env:VITE_SCAN_BASE_URL = '$ScanBaseUrl'"
            "`$env:VITE_WS_BASE_URL = '$WsBaseUrl'"
            "`$env:VITE_KEYCLOAK_URL = '$KeycloakUrl'"
            'npm run dev -- --host 0.0.0.0 --port 5173'
        )
        Wait-HttpReady -Url "$ScanBaseUrl/" -Label "Merchant :5173 ($WebScheme)" -TimeoutSec 90 | Out-Null
    }
}

if ($Admin) {
    if ($refreshAdmin -and (Test-PortListening 5174)) {
        [void](Stop-PortListeners 5174 'admin')
    } elseif (Test-PortListening 5174) {
        Write-Host 'Admin console already listening on :5174' -ForegroundColor Yellow
    }
    if (-not (Test-PortListening 5174)) {
        Write-Host "Starting admin console on :5174 ($WebScheme)..."
        Start-DevWindow -Name 'admin' -Title 'Kode Admin' -WorkingDirectory $Root -Lines @(
            "`$env:VITE_DEV_HTTPS = '$DevHttpsFlag'"
            "`$env:VITE_API_BASE_URL = '$ApiBaseUrl'"
            "`$env:VITE_WS_BASE_URL = '$WsBaseUrl'"
            "`$env:VITE_KEYCLOAK_URL = '$KeycloakUrl'"
            "`$env:VITE_KEYCLOAK_REALM = 'scanny'"
            "`$env:VITE_KEYCLOAK_CLIENT_ID = 'scanny-admin'"
            'npm run dev:admin -- --host 0.0.0.0 --port 5174'
        )
    }
}

Write-Host ''
Write-Host 'Ready:' -ForegroundColor Green
Write-Host '  API:        http://localhost:4000/health'
Write-Host '  Keycloak:   http://localhost:8080/admin  (admin / admin)'
Write-Host "  Merchant:   ${WebScheme}://localhost:5173"
Write-Host "  Admin UI:   ${WebScheme}://localhost:5174"
Write-Host "  Phone URL:  $ScanBaseUrl"
Write-Host ''
Write-Host 'Scan tip: open the dashboard on the Phone URL (or localhost), then re-show/print QRs so they encode this host.' -ForegroundColor DarkGray
if ($Https) {
    Write-Host ''
    Write-Host 'HTTPS uses a self-signed certificate: on the phone tap Advanced -> Proceed once.' -ForegroundColor Yellow
    Write-Host 'That secure context is what lets the gate scanner open the camera.' -ForegroundColor Yellow
}
Write-Host ''
Write-Host 'Local logins:'
Write-Host '  Merchant app  (:5173): samantha@scanny.local / Samantha@2026!'
Write-Host '  Merchant app  (:5173): lolo@scanny.local / Lolo@2026!'
Write-Host '  Merchant app  (:5173): pentagon@scanny.local / Pentagon@2026!'
Write-Host '  Merchant app  (:5173): testuser / password'
Write-Host '  Admin console (:5174): adminuser / Admin@2026!'
Write-Host ''
Write-Host 'Each service runs in its own PowerShell window. Close those windows to stop.'
Write-Host 'Or run: kode -Stop   /   .\stop-dev.ps1'
Write-Host ''
