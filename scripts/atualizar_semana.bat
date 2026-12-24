@echo off
chcp 65001 >nul
setlocal
for %%I in ("%~dp0..") do set "RAIZ=%%~fI"
set "PY=python"
if exist "%RAIZ%\config_local.bat" call "%RAIZ%\config_local.bat"
set "SCRIPT=%RAIZ%\scripts\extrair_gabarito_e_ler_sudema.py"

echo ========================================================
echo   Atualizacao semanal - Balneabilidade SUDEMA-PB
echo ========================================================
echo.
set /p PDF="Caminho completo do PDF novo (arraste aqui): "
if defined PDF set "PDF=%PDF:"=%"
set /p NUM="Numero do relatorio (ex.: 52/2026): "
set /p CINI="Inicio da coleta (AAAA-MM-DD): "
set /p CFIM="Fim da coleta (AAAA-MM-DD): "
set /p EMIS="Data de emissao (AAAA-MM-DD): "
set /p PROX="Proximo relatorio previsto (AAAA-MM-DD): "
set /p URL="Link oficial do PDF na SUDEMA: "

echo.
echo [1/2] Gerando leitura e relatorio visual de conferencia...
"%PY%" "%SCRIPT%" --ler "%PDF%" --numero "%NUM%" --coleta-inicio "%CINI%" --coleta-fim "%CFIM%" --emissao "%EMIS%" --proximo "%PROX%" --pdf-url "%URL%"
if errorlevel 1 (
  echo.
  echo Ocorreu um erro na leitura do PDF. Nada foi alterado no site.
  pause
  exit /b 1
)

set "ULTIMO="
for /f "delims=" %%F in ('dir /b /a-d /o-d "%RAIZ%\revisao_boletim_*.html" 2^>nul') do (
  set "ULTIMO=%RAIZ%\%%F"
  goto :abrir_relatorio
)
:abrir_relatorio
if defined ULTIMO start "" "%ULTIMO%"

echo.
set /p CONF="Confira o relatorio aberto no navegador. Aplicar no site agora? (S/N): "
if /i not "%CONF%"=="S" (
  echo.
  echo Atualizacao cancelada. Nenhum arquivo do site foi alterado.
  pause
  exit /b 0
)

echo.
echo [2/2] Aplicando atualizacao em docs\dados\pb_sudema.json...
"%PY%" "%SCRIPT%" --ler "%PDF%" --numero "%NUM%" --coleta-inicio "%CINI%" --coleta-fim "%CFIM%" --emissao "%EMIS%" --proximo "%PROX%" --pdf-url "%URL%" --aplicar
if errorlevel 1 (
  echo.
  echo ERRO: a atualizacao foi recusada ou falhou. O arquivo docs\dados\pb_sudema.json NAO foi alterado.
  pause
  exit /b 1
)
echo.
echo Pronto! O arquivo docs\dados\pb_sudema.json foi atualizado com backup no historico.
pause
exit /b 0
