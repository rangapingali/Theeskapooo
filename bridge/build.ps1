$ErrorActionPreference='Stop'
$net=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$metadata=Join-Path $env:SystemRoot 'System32\WinMetadata'
$refs=@('Windows.Data','Windows.Storage','Windows.Foundation','Windows.Graphics') | ForEach-Object { '/r:'+(Join-Path $metadata "$_.winmd") }
$facades=@('System.Runtime','System.Runtime.InteropServices.WindowsRuntime','System.IO') | ForEach-Object { '/r:'+(Join-Path $net "$_.dll") }
$out=Join-Path $PSScriptRoot 'build'
New-Item -ItemType Directory -Force -Path $out | Out-Null
& (Join-Path $net 'csc.exe') /nologo /target:exe /platform:x64 /optimize+ /r:System.Management.dll /r:System.Security.dll /r:System.Web.Extensions.dll /r:System.Drawing.dll "/r:$net\System.Runtime.WindowsRuntime.dll" @refs @facades "/out:$out\ShopBridge.exe" "$PSScriptRoot\ShopBridge.cs"
if ($LASTEXITCODE -ne 0){throw 'Bridge compilation failed.'}
