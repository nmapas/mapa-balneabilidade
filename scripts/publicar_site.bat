@echo off
chcp 65001 >nul
setlocal
for %%I in ("%~dp0..") do set "RAIZ=%%~fI"
cd /d "%RAIZ%"

echo ========================================================
echo   Publicar atualizacao do site no GitHub
echo ========================================================
echo.
git add -A
if errorlevel 1 goto :erro
git diff --cached --quiet
if not errorlevel 1 goto :enviar
echo Arquivos que mudaram:
git diff --cached --name-status
echo.
set "CONF="
set /p CONF="Publicar estas mudancas na internet agora? (S/N): "
if /i not "%CONF%"=="S" (
  git reset -q
  echo Cancelado. Nada foi publicado.
  pause
  exit /b 0
)
git commit -m "Atualiza dados do site"
if errorlevel 1 goto :erro

:enviar
git push
if errorlevel 1 goto :erro
echo.
echo Pronto! O site e atualizado em alguns minutos.
pause
exit /b 0

:erro
echo.
echo ERRO: a publicacao falhou. O site continua como estava.
pause
exit /b 1
