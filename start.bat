@echo off
chcp65001 >nul
title Forcecode — AI Agent Workspace
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js не найден.
  echo  Скачай и установи LTS-версию с https://nodejs.org  и запусти этот файл снова.
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo  Устанавливаю зависимости, первый запуск может занять минуту...
  call npm install
  if errorlevel 1 goto :fail
)

if not exist dist\index.html (
  echo  Собираю приложение...
  call npm run build
  if errorlevel 1 goto :fail
)

echo.
echo  Forcecode запущен: http://localhost:4173
echo  Закрой окно терминала — приложение остановится.
echo.
start "" http://localhost:4173
call npm run preview
pause
exit /b 0

:fail
echo.
echo  Что-то пошло не так — сообщение об ошибке выше.
pause
exit /b 1
