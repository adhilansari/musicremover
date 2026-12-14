; PureStem Desktop Windows Installer (Inno Setup 6)
; Compiles dist/PureStem-Portable into dist/PureStem-Setup-win64.exe

#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

#ifndef SourceDir
  #define SourceDir "..\dist\PureStem-Portable"
#endif

#ifndef OutputDir
  #define OutputDir "..\dist"
#endif

[Setup]
AppId={{8F6C4B2A-3D9E-4F1A-9E2B-7C5D1E4A9F01}
AppName=PureStem
AppVersion={#MyAppVersion}
AppVerName=PureStem {#MyAppVersion}
AppPublisher=PureStem
AppPublisherURL=https://purestem.vercel.app/
AppSupportURL=https://github.com/adhilansari/musicremover/releases
AppUpdatesURL=https://github.com/adhilansari/musicremover/releases
DefaultDirName={localappdata}\Programs\PureStem
DefaultGroupName=PureStem
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DisableProgramGroupPage=yes
DisableWelcomePage=no
OutputDir={#OutputDir}
OutputBaseFilename=PureStem-Setup-win64
SetupIconFile={#SourceDir}\PureStem.ico
UninstallDisplayIcon={app}\PureStem.exe
UninstallDisplayName=PureStem — Instrument-Free Voice Player
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
AppMutex=Local\PureStemSingleInstanceMutex
CloseApplications=yes
CloseApplicationsFilter=*.exe
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "tmp_jobs\*,Create Desktop Shortcut.bat,PureStem.bat"

[Icons]
Name: "{autoprograms}\PureStem"; Filename: "{app}\PureStem.exe"; IconFilename: "{app}\PureStem.ico"; Comment: "PureStem — Instrument-Free Voice Player"
Name: "{autoprograms}\Uninstall PureStem"; Filename: "{uninstallexe}"
Name: "{autodesktop}\PureStem"; Filename: "{app}\PureStem.exe"; IconFilename: "{app}\PureStem.ico"; Tasks: desktopicon; Comment: "PureStem — Instrument-Free Voice Player"

[Run]
Filename: "{app}\PureStem.exe"; Description: "{cm:LaunchProgram,PureStem}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\PureStem\tmp_jobs"
Type: filesandordirs; Name: "{localappdata}\PureStem\logs"
Type: filesandordirs; Name: "{localappdata}\PureStem\AppProfile"
