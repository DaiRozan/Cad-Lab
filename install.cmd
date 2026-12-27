@echo off
title Cad-Lab 2026 Installer
echo.
echo === Cad-Lab 2026 Installer (Windows CMD) ===
echo Launching PowerShell bootstrapper...
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Niss54/Cad-Lab/main/install.ps1 | iex"
pause
