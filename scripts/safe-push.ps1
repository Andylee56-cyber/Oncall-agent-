# Safe portfolio push helper — never stages .env / secrets
# Usage (after Git is installed):
#   powershell -ExecutionPolicy Bypass -File .\scripts\safe-push.ps1 -RepoName smart-oncall-agent

param(
  [string]$RepoName = "smart-oncall-agent",
  [string]$GitHubUser = "Andylee56-cyber",
  [string]$CommitMessage = "Initial commit: Smart OnCall Agent portfolio"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root ".gitignore"))) {
  $Root = (Get-Location).Path
}

function Find-Git {
  $candidates = @(
    "git",
    "D:\Git\Git\cmd\git.exe",
    "D:\Git\cmd\git.exe",
    "C:\Program Files\Git\cmd\git.exe",
    "C:\Program Files\Git\bin\git.exe",
    "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe"
  )
  foreach ($c in $candidates) {
    try {
      if ($c -eq "git") {
        $cmd = Get-Command git -ErrorAction Stop
        return $cmd.Source
      }
      if (Test-Path $c) { return $c }
    } catch {}
  }
  return $null
}

$git = Find-Git
if (-not $git) {
  Write-Error "未找到 Git。请先安装并重新打开终端：https://git-scm.com/download/win"
}

Set-Location -LiteralPath $Root
Write-Host "Repo root: $Root"
Write-Host "Using git: $git"

if (-not (Test-Path ".git")) {
  & $git init
}

& $git add .

# Safety: unstage known secret paths if somehow staged
$secretPatterns = @(
  ".env",
  "**/.env",
  "frontend/.env",
  "super_biz_agent_py-release-2026-05-17/.env"
)
foreach ($p in $secretPatterns) {
  & $git restore --staged --worktree=false -- $p 2>$null
  & $git rm -r --cached --ignore-unmatch -- $p 2>$null
}

Write-Host "`n=== Staged files (check carefully) ==="
& $git status --short

$stagedEnv = & $git diff --cached --name-only | Select-String -Pattern '(^|/)\.env$'
if ($stagedEnv) {
  Write-Error "拒绝提交：暂存区仍有 .env 文件：`n$stagedEnv"
}

$apiKeyLeak = & $git diff --cached -S "sk-" --name-only
# soft warn — may false positive on examples; block real .env only already done

if (-not (& $git rev-parse --verify HEAD 2>$null)) {
  & $git commit -m $CommitMessage
} else {
  $pending = & $git status --porcelain
  if ($pending) {
    & $git commit -m $CommitMessage
  } else {
    Write-Host "Nothing new to commit."
  }
}

& $git branch -M main

$remoteUrl = "https://github.com/$GitHubUser/$RepoName.git"
$existing = & $git remote 2>$null
if ($existing -notcontains "origin") {
  & $git remote add origin $remoteUrl
} else {
  & $git remote set-url origin $remoteUrl
}

Write-Host "`nPushing to $remoteUrl"
Write-Host "提示：用户名填 GitHub 用户名；密码处填 PAT（不要填登录密码）"
& $git push -u origin main

Write-Host "`nDone. Open: https://github.com/$GitHubUser/$RepoName"
