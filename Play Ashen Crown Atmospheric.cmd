@echo off
setlocal
set "GAME=%~dp0Builds\AshenCrownAtmospheric\AshenCrown.exe"
if not exist "%GAME%" (
  echo Atmospheric Unity build not found.
  echo Open the unity folder in Unity 6000.4.8f1 and choose Ashen Crown ^> Build Windows.
  pause
  exit /b 1
)
start "Ashen Crown Atmospheric" "%GAME%"
