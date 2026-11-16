param([int]$WaitSeconds = 120)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$config = Get-Content -LiteralPath (Join-Path $root 'config/project.defaults.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$hostName = if ($env:TMS_LOCAL_HOST) { $env:TMS_LOCAL_HOST } else { $config.local.loopbackHost }
$apiPort = if ($env:TMS_API_PORT) { [int]$env:TMS_API_PORT } else { [int]$config.local.apiPort }
$frontPort = if ($env:TMS_FRONTEND_PORT) { [int]$env:TMS_FRONTEND_PORT } else { [int]$config.local.frontendPort }
$api = "http://${hostName}:${apiPort}"
$front = "http://${hostName}:${frontPort}"
$mutex = New-Object System.Threading.Mutex($false, 'Local\TMS-Recovery')
$stage = 'initialization'
$ownsMutex = $false
try {
  if (-not $mutex.WaitOne(0)) { throw 'Another TMS recovery is already running.' }
  $ownsMutex = $true
  function Get-Json($url) {
    try { Invoke-RestMethod -Uri $url -TimeoutSec 5 } catch { $null }
  }
  function Invoke-Native([scriptblock]$command) {
    # Windows PowerShell 5.1 turns native stderr into a terminating error under Stop; callers check $LASTEXITCODE.
    $ErrorActionPreference = 'Continue'
    & $command 2>$null
  }
  function Wait-For($name, [scriptblock]$check) {
    $end = (Get-Date).AddSeconds($WaitSeconds)
    do {
      if (& $check) { Write-Host "OK: $name"; return }
      Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $end)
    throw "Timeout waiting for $name ($WaitSeconds seconds)."
  }
  function Port-Free([int]$port) {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
    return $listeners.Count -eq 0
  }
  function Start-Local($name, $url, [int]$port, $batch, [scriptblock]$check) {
    if (& $check) { Write-Host "OK: $name already running"; return }
    if (-not (Port-Free $port)) { throw "$name is unhealthy and port $port is occupied. No process was stopped." }
    Write-Host "Starting $name using $batch"
    $previous = $env:TMS_SKIP_PORT_CLEANUP
    try {
      $env:TMS_SKIP_PORT_CLEANUP = '1'
      Start-Process -FilePath $env:ComSpec -ArgumentList '/c', ('"' + (Join-Path $root $batch) + '"') -WorkingDirectory $root -WindowStyle Hidden | Out-Null
    } finally { $env:TMS_SKIP_PORT_CLEANUP = $previous }
    Wait-For $name $check
  }
  if ($WaitSeconds -lt 1) { throw 'WaitSeconds must be positive.' }
  $stage = 'Oracle VM'
  $vbox = Join-Path ${env:ProgramFiles} 'Oracle/VirtualBox/VBoxManage.exe'
  if (-not (Test-Path -LiteralPath $vbox)) { throw 'VirtualBox VBoxManage.exe not found.' }
  $vmId = 'a87bd87f-4d94-4879-a965-afd4e22508f9'
  $info = Invoke-Native { & $vbox showvminfo $vmId --machinereadable }
  if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the configured Oracle VM.' }
  $stateLine = @($info | Where-Object { $_ -match '^VMState=' }) | Select-Object -First 1
  if ($stateLine -notmatch '^VMState="([^"]+)"') { throw 'Cannot determine Oracle VM state.' }
  $vmState = $Matches[1]
  if ($vmState -in @('poweroff','saved','aborted')) {
    Write-Host "Starting Oracle VM ($vmState)"
    Invoke-Native { & $vbox startvm $vmId --type headless } | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Oracle VM failed to start.' }
  } elseif ($vmState -ne 'running') { throw "Oracle VM is in state $vmState; manual inspection required." }
  else { Write-Host 'OK: Oracle VM already running' }

  $stage = 'API'
  Start-Local 'API' "$api/health" $apiPort 'serv.bat' { $x = Get-Json "$api/health"; $null -ne $x -and $x.status -eq 'ok' }
  $stage = 'frontend'
  Start-Local 'frontend' $front $frontPort 'front.bat' {
    try { $page = Invoke-WebRequest -Uri $front -UseBasicParsing -TimeoutSec 5; $page.StatusCode -eq 200 -and $page.Content -match '<title>WMS Admin</title>' } catch { $false }
  }

  $stage = 'Docker engine'
  $docker = Get-Command docker -ErrorAction SilentlyContinue
  if (-not $docker) { throw 'Docker CLI not found.' }
  Invoke-Native { & docker info --format '{{.ServerVersion}}' } | Out-Null
  if ($LASTEXITCODE -ne 0) {
    $desktop = Join-Path ${env:ProgramFiles} 'Docker/Docker/Docker Desktop.exe'
    if (-not (Test-Path -LiteralPath $desktop)) { throw 'Docker is unavailable and Docker Desktop was not found.' }
    if (-not (Get-Process 'Docker Desktop' -ErrorAction SilentlyContinue)) {
      Write-Host 'Starting Docker Desktop'
      Start-Process -FilePath $desktop -WindowStyle Hidden | Out-Null
    }
    Wait-For 'Docker engine' { Invoke-Native { & docker info --format '{{.ServerVersion}}' } | Out-Null; $LASTEXITCODE -eq 0 }
  } else { Write-Host 'OK: Docker engine' }
  # sns-road-33977-local is the national graph behind OSRM_FALLBACK_URL in serv.bat; the primary graph does not cover long SNS routes.
  foreach ($container in @('tms2-osrm','sns-road-33977-local','tms2-valhalla')) {
    $stage = $container
    $running = Invoke-Native { & docker inspect --format '{{.State.Running}}' $container }
    if ($LASTEXITCODE -ne 0) { throw "Container $container not found. Restore it using the project compose file." }
    if ($running -ne 'true') {
      Write-Host "Starting existing container $container"
      Invoke-Native { & docker start $container } | Out-Host
      if ($LASTEXITCODE -ne 0) { throw "Cannot start $container." }
    } else { Write-Host "OK: $container already running" }
  }
  foreach ($osrm in @('http://127.0.0.1:5000','http://127.0.0.1:5017')) {
    $stage = "OSRM route $osrm"
    Wait-For "OSRM route $osrm" { $x = Get-Json "$osrm/route/v1/driving/60.5975,56.8389;60.6122,56.8519?overview=false"; $null -ne $x -and $x.code -eq 'Ok' }
  }
  $stage = 'Valhalla'
  Wait-For 'Valhalla' { $null -ne (Get-Json 'http://127.0.0.1:8002/status') }
  # Checked last: this is only a wait, so a slow database start does not delay starting the frontend and Docker.
  $stage = 'Oracle database'
  Wait-For 'Oracle database via API' { $x = Get-Json "$api/db/ping"; $null -ne $x -and $x.user_name -eq 'RABAEV' -and $x.service_name -eq 'orcl' }
  Write-Host "TMS is available: $front"
} catch {
  if ($ownsMutex) {
    try {
      $logDir = Join-Path $root 'runtime/tms-recovery'
      New-Item -ItemType Directory -Force -Path $logDir | Out-Null
      $message = $_.Exception.Message -replace '[\r\n]+', ' '
      Add-Content -LiteralPath (Join-Path $logDir 'errors.log') -Encoding UTF8 -Value "$(Get-Date -Format o) [$stage] $message"
    } catch { Write-Warning 'Could not write recovery error log.' }
  }
  Write-Error "TMS recovery failed: $($_.Exception.Message)" -ErrorAction Continue
  exit 1
} finally {
  try { $mutex.ReleaseMutex() } catch {}
  $mutex.Dispose()
}
