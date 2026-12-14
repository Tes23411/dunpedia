@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where git >nul 2>&1
if errorlevel 1 (
  echo Install Git for Windows or open Laragon Terminal with git on PATH.
  exit /b 1
)
if not exist ".git" (
  git init -b main
  if errorlevel 1 exit /b 1
)
git rev-parse --show-toplevel
if errorlevel 1 exit /b 1
git config user.name >nul 2>&1
if errorlevel 1 (
  echo Configure git user.name first: git config user.name "Your Name"
  exit /b 1
)
git config user.email >nul 2>&1
if errorlevel 1 (
  echo Configure git user.email first: git config user.email "your-github-email@example.com"
  exit /b 1
)
git add .
if errorlevel 1 exit /b 1
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "DUNpedia checkpoint through Step 13F"
  if errorlevel 1 exit /b 1
)
echo Local repository ready.
git remote get-url origin >nul 2>&1
if not errorlevel 1 (
  echo An origin already exists. No remote will be replaced.
  git remote -v
  echo Review git status and git push manually.
  exit /b 0
)
where gh >nul 2>&1
if errorlevel 1 (
  echo GitHub CLI not found. Local repository is ready.
  echo Install GitHub CLI or create an empty private repo at https://github.com/new
  echo Then use git remote add origin YOUR_REPO_URL and git push -u origin main.
  exit /b 0
)
choice /c YN /n /m "Create and push a NEW private GitHub repository named dunpedia? [Y/N] "
if errorlevel 2 exit /b 0
gh auth status >nul 2>&1
if errorlevel 1 (
  gh auth login --hostname github.com --web --git-protocol https
  if errorlevel 1 exit /b 1
)
gh repo create dunpedia --private --source . --remote origin --push
if errorlevel 1 (
  echo Remote creation or push failed. Local repository is intact. Check gh auth status and git remote -v.
  exit /b 1
)
gh repo view --json nameWithOwner,url,isPrivate
exit /b 0
