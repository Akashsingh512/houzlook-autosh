# One-click setup for Postify (the auto-poster). Safe to run again at any time.
# Run it by double-clicking Setup.bat, or:  powershell -ExecutionPolicy Bypass -File setup.ps1
param(
    [switch]$NoStart,            # do not open the dashboard at the end
    [ValidateSet("ask", "yes", "no")][string]$Autostart = "ask",   # start the dashboard when Windows starts
    [string]$Repo = "Akashsingh512/houzlook-autosh"                # the GitHub repo that does the publishing
)
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "   OK  $t" -ForegroundColor Green }
function Warn($t) { Write-Host "   !!  $t" -ForegroundColor Yellow }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function PythonWorks { try { $v = & python --version 2>&1; return ($LASTEXITCODE -eq 0 -and "$v" -match "Python 3") } catch { return $false } }

# ---------------------------------------------------------------- 1. tools
Step "1/6  Checking Python, Git and the GitHub CLI"
$need = @(
    @{ Name = "python"; Id = "Python.Python.3.12"; Test = { PythonWorks } },
    @{ Name = "git";    Id = "Git.Git";            Test = { Have "git" } },
    @{ Name = "gh";     Id = "GitHub.cli";         Test = { Have "gh" } }
)
foreach ($t in $need) {
    if (& $t.Test) { Ok "$($t.Name) found"; continue }
    if (-not (Have "winget")) { Warn "$($t.Name) is missing and winget is not available. Install it by hand, then run Setup again."; exit 1 }
    Write-Host "   Installing $($t.Name) ..."
    winget install --id $t.Id -e --silent --accept-source-agreements --accept-package-agreements | Out-Null
    RefreshPath
    if (-not (& $t.Test)) { Warn "$($t.Name) was installed but is not visible yet. Close this window and run Setup again."; exit 1 }
    Ok "$($t.Name) installed"
}

# ---------------------------------------------------------------- 2. python packages
Step "2/6  Installing Python packages"
& python -m pip install --quiet --disable-pip-version-check -r requirements.txt
if ($LASTEXITCODE -eq 0) { Ok "requests, tzdata, pillow" } else { Warn "pip failed. Check your internet connection and run Setup again."; exit 1 }

# ---------------------------------------------------------------- 3. GitHub sign-in
Step "3/6  Signing in to GitHub"
& gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host "   A browser window will open. Sign in with the GitHub account that has access to $Repo."
    & gh auth login --hostname github.com --git-protocol https --web
    & gh auth setup-git *> $null
}
& gh auth status *> $null
if ($LASTEXITCODE -eq 0) { Ok ("signed in as " + (& gh api user -q .login)) } else { Warn "GitHub sign-in did not finish. Run Setup again."; exit 1 }

# ---------------------------------------------------------------- 4. connect this folder to the repo
Step "4/6  Connecting this folder to $Repo"
if (-not (Test-Path ".git")) {
    & git init -b main *> $null
    & git remote add origin "https://github.com/$Repo.git" *> $null
    & git fetch origin *> $null
    if ($LASTEXITCODE -ne 0) { Warn "Could not reach $Repo. Ask the repo owner to add your GitHub account as a collaborator (repo, Settings, Collaborators), accept the invite, then run Setup again."; exit 1 }
    & git reset origin/main *> $null            # keeps your files, adopts the repo history
    & git branch --set-upstream-to=origin/main main *> $null
    Ok "connected (fresh folder)"
} else {
    $remote = (& git remote get-url origin 2>$null)
    if ($remote) { Ok "already connected to $remote" } else { & git remote add origin "https://github.com/$Repo.git"; Ok "remote added" }
}
& git pull --rebase --autostash -q origin main *> $null
# make config.json point at the same repo
& python -c "import json,pathlib;p=pathlib.Path('config.json');c=json.loads(p.read_text(encoding='utf-8')) if p.exists() else {};c['repo']='$Repo';p.write_text(json.dumps(c,indent=2),encoding='utf-8')"
Ok "settings point to $Repo"

# ---------------------------------------------------------------- 5. folders
Step "5/6  Preparing folders"
foreach ($d in "Inbox", "queue", "posted", "failed") { New-Item -ItemType Directory -Force $d | Out-Null }
Ok "Inbox (drop files here), queue, posted, failed"

# ---------------------------------------------------------------- 6. start with Windows + launch
Step "6/6  Finishing"
$auto = $Autostart
if ($auto -eq "ask") {
    $a = Read-Host "   Start the dashboard automatically when Windows starts? (needed for the Inbox folder after a restart) [Y/n]"
    $auto = if ($a -match "^(n|N)") { "no" } else { "yes" }
}
if ($auto -eq "yes") { & python -c "import app; app.autostart_set(True)" ; Ok "will start with Windows" } else { Ok "autostart skipped (you can turn it on later in Settings)" }

$secrets = (& gh secret list -R $Repo 2>$null) -join " "
$missing = @("META_ACCESS_TOKEN", "IG_USER_ID", "FB_PAGE_ID") | Where-Object { $secrets -notmatch $_ }
if ($missing) { Warn ("Not saved yet in GitHub: " + ($missing -join ", ") + ". Open Settings in the dashboard (or the Setup guide) to add them.") }
else { Ok "Meta credentials are already saved in GitHub" }

Write-Host "`nSetup complete." -ForegroundColor Green
if (-not $NoStart) {
    $up = $false; try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:8765/api/github; $up = $true } catch {}
    if ($up) { Start-Process "http://127.0.0.1:8765"; Write-Host "The dashboard was already running. Opened it in your browser." }
    else { Write-Host "Starting the dashboard (http://127.0.0.1:8765) ..."; & python app.py }
}
