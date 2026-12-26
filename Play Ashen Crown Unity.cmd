@echo off
setlocal
set "GAME=%~dp0Builds\AshenCrownUnity\AshenCrown.exe"
if exist "%~dp0Builds\AshenCrownCinematic\AshenCrown.exe" set "GAME=%~dp0Builds\AshenCrownCinematic\AshenCrown.exe"
if exist "%~dp0Builds\AshenCrownAtmospheric\AshenCrown.exe" set "GAME=%~dp0Builds\AshenCrownAtmospheric\AshenCrown.exe"
if not exist "%GAME%" (
  echo Unity build not found.
  echo Open the unity folder in Unity 6000.4.8f1 and choose Ashen Crown ^> Build Windows.
  pause
  exit /b 1
)
start "Ashen Crown" "%GAME%"
