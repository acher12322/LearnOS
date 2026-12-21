param([switch]$CheckOnly)

# Stage local web downloads only. Validate every archive before copying any APK.
$ErrorActionPreference = 'Stop'
$sdk = Join-Path $env:LOCALAPPDATA 'Android/Sdk/build-tools/35.0.0'
if (-not $env:JAVA_HOME) { throw "Set JAVA_HOME to JDK 17 before running sync-downloads.ps1" }
$folder = Join-Path (Split-Path -Parent $PSScriptRoot) 'public/downloads'
$release = Get-Content -LiteralPath (Join-Path $folder 'android-latest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$manifest = [xml](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'AndroidManifest.xml') -Raw -Encoding UTF8)
$ns = 'http://schemas.android.com/apk/res/android'
$current = $manifest.DocumentElement.GetAttribute('versionName', $ns)
$code = [int]$manifest.DocumentElement.GetAttribute('versionCode', $ns)
$name = "LearnOS-v$current.apk"
if ($release.versionName -ne $current -or $release.versionCode -ne $code -or
    $release.apkUrl -cne "/downloads/$name" -or $release.latestUrl -cne '/downloads/LearnOS.apk') {
    throw 'Update android-latest.json to match AndroidManifest.xml first'
}

function Get-LearnOSSigner([string]$Path) {
    $result = & "$sdk/apksigner.bat" verify --print-certs $Path
    if ($LASTEXITCODE -ne 0) { throw "Invalid APK signature: $Path" }
    $digest = @($result | Select-String -Pattern 'certificate SHA-256 digest: ([0-9a-fA-F]{64})$')
    if ($digest.Count -ne 1) { throw "Unexpected APK signer count: $Path" }
    return $digest[0].Matches[0].Groups[1].Value
}

$archives = Join-Path $PSScriptRoot 'releases'
$signer = Get-LearnOSSigner (Join-Path $archives $name)
$files = @{}
$codes = @{}
foreach ($apk in Get-ChildItem -LiteralPath $archives -Filter 'LearnOS-v*.apk' -File) {
    $info = & "$sdk/aapt2.exe" dump badging $apk.FullName
    if ($LASTEXITCODE -ne 0 -or $info[0] -notmatch "^package: name='cd\.cc\.learnz\.learnos' versionCode='(\d+)' versionName='(\d+\.\d+\.\d+)'") {
        throw "Unexpected package: $($apk.Name)"
    }
    $id = [int]$Matches[1]
    $version = $Matches[2]
    if ($apk.Name -cne "LearnOS-v$version.apk" -or $codes.ContainsKey($id) -or
        ($id -gt $code) -or ($version -eq $current -and $id -ne $code) -or
        (Get-LearnOSSigner $apk.FullName) -ne $signer) {
        throw "Archive does not match its release: $($apk.Name)"
    }
    $codes[$id] = $version
    $files[$apk.Name] = $apk.FullName
}
$files['LearnOS.apk'] = $files[$name]
$size = ((Get-Item -LiteralPath $files[$name]).Length / 1KB).ToString('0.0', [cultureinfo]::InvariantCulture)
if ($release.sizeLabel -ne "$size KB") { throw "Update sizeLabel in android-latest.json to $size KB" }
foreach ($key in $files.Keys) {
    $dest = Join-Path $folder $key
    $hash = (Get-FileHash -LiteralPath $files[$key]).Hash
    if ((Test-Path -LiteralPath $dest) -and (Get-FileHash -LiteralPath $dest).Hash -eq $hash) { continue }
    if ($CheckOnly) { throw "Missing or mismatched download: $key" }
    Copy-Item -LiteralPath $files[$key] -Destination $dest
    if ((Get-FileHash -LiteralPath $dest).Hash -ne $hash) { throw "Copy failed: $key" }
    Write-Output "Updated $key"
}
Write-Output "Validated $($files.Count) local downloads for $current"
