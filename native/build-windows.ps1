# Rebuild the dedicated-window adapter with the existing .NET Framework on Windows.
$ErrorActionPreference = 'Stop'
$fw=Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
$source=Join-Path $PSScriptRoot 'PrismLensLab.cs'
$target=Join-Path $PSScriptRoot 'PrismLensLab.exe'
& "$fw\csc.exe" /nologo /platform:x64 /codepage:65001 /r:"$fw\WPF\UIAutomationClient.dll" /r:"$fw\WPF\UIAutomationTypes.dll" /r:"$fw\WPF\WindowsBase.dll" /r:System.Drawing.dll /r:Microsoft.CSharp.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Xml.Linq.dll /out:"$target" "$source"
if ($LASTEXITCODE) { throw 'PrismLensLab compile failed' }
Get-FileHash -LiteralPath $target -Algorithm SHA256
