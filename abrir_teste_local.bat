@echo off
chcp 65001 >nul
setlocal
set "DOCS=%~dp0docs"
set "PY=python"
if exist "%~dp0config_local.bat" call "%~dp0config_local.bat"

echo Iniciando servidor local do Mapa de Balneabilidade...
echo Endereco: http://127.0.0.1:8080
echo Nao feche esta janela enquanto estiver testando (Ctrl+C para encerrar).
echo.

start "" /min cmd /c "timeout /t 2 /nobreak >nul && start "" http://127.0.0.1:8080"
cd /d "%DOCS%"
"%PY%" -m http.server 8080 --bind 127.0.0.1
pause
