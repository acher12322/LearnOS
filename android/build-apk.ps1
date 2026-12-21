$ErrorActionPreference = "Stop"

$androidDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifest = [xml](Get-Content -LiteralPath (Join-Path $androidDir 'AndroidManifest.xml') -Raw -Encoding UTF8)
$androidNs = 'http://schemas.android.com/apk/res/android'
$versionName = $manifest.DocumentElement.GetAttribute('versionName', $androidNs)
$versionCode = $manifest.DocumentElement.GetAttribute('versionCode', $androidNs)
if ($versionName -notmatch '^\d+\.\d+\.\d+$' -or $versionCode -notmatch '^[1-9]\d*$') { throw 'Invalid Android manifest version' }
$jdkHome = $env:JAVA_HOME
$sdkRoot = "$env:LOCALAPPDATA\Android\Sdk"
$buildTools = Join-Path $sdkRoot "build-tools\35.0.0"
$androidJar = Join-Path $sdkRoot "platforms\android-35\android.jar"

if (-not (Test-Path "$jdkHome\bin\javac.exe")) { throw "Missing JDK 17 at $jdkHome" }
if (-not (Test-Path $androidJar)) { throw "Missing android-35 platform at $androidJar" }
if (-not (Test-Path "$buildTools\aapt2.exe")) { throw "Missing build-tools 35.0.0 at $buildTools" }

$env:JAVA_HOME = $jdkHome
$env:PATH = "$jdkHome\bin;$buildTools;" + $env:PATH

$buildDir = Join-Path $androidDir "build"
$genDir = Join-Path $buildDir "gen"
$objDir = Join-Path $buildDir "obj"
$resFlatDir = Join-Path $buildDir "res-flat"
$dexDir = Join-Path $buildDir "dex"
$releaseDir = Join-Path $androidDir "releases"

if (Test-Path -LiteralPath $buildDir) {
    $target = Get-Item -LiteralPath $buildDir
    if ($target.FullName -ne (Join-Path (Resolve-Path -LiteralPath $androidDir).Path 'build') -or
        ($target.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-ChildItem -LiteralPath $buildDir -Recurse -Attributes ReparsePoint)) {
        throw 'Cannot safely clean Android build directory'
    }
    Remove-Item -LiteralPath $target.FullName -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $genDir, $objDir, $resFlatDir, $dexDir, $releaseDir | Out-Null

# 1. Compile Android resources with aapt2
Write-Host "[1/6] Compiling Android resources..."
$resFiles = Get-ChildItem (Join-Path $androidDir "res") -Recurse -File
foreach ($f in $resFiles) {
    & "$buildTools\aapt2.exe" compile $f.FullName -o $resFlatDir
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# 2. Link resources & generate R.java + base APK
Write-Host "[2/6] Linking resources & manifest..."
$unalignedApk = Join-Path $buildDir "LearnOS-unaligned.apk"
$flatList = (Get-ChildItem $resFlatDir -File | ForEach-Object { $_.FullName })
& "$buildTools\aapt2.exe" link `
    -o $unalignedApk `
    -I $androidJar `
    --manifest (Join-Path $androidDir "AndroidManifest.xml") `
    --java $genDir `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code $versionCode `
    --version-name $versionName `
    --auto-add-overlay `
    @flatList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 3. Compile Java sources (targeting Java 11 bytecode for d8)
Write-Host "[3/6] Compiling native Java classes..."
$javaFiles = @(
    Get-ChildItem (Join-Path $androidDir "src") -Recurse -Filter "*.java"
    Get-ChildItem $genDir -Recurse -Filter "*.java"
) | ForEach-Object { $_.FullName }

& "$jdkHome\bin\javac.exe" `
    --release 11 `
    -encoding UTF-8 `
    -classpath $androidJar `
    -d $objDir `
    @javaFiles
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 4. Convert JVM bytecode -> Android Dalvik DEX with d8
Write-Host "[4/6] Dexing with d8..."
$classFiles = Get-ChildItem $objDir -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& "$buildTools\d8.bat" `
    --release `
    --min-api 24 `
    --lib $androidJar `
    --output $dexDir `
    @classFiles
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 5. Add classes.dex into APK & zipalign
Write-Host "[5/6] Packaging & zipaligning APK..."
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    $existing = $zip.GetEntry("classes.dex")
    if ($existing) { $existing.Delete() }
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip,
        (Join-Path $dexDir "classes.dex"),
        "classes.dex",
        [System.IO.Compression.CompressionLevel]::NoCompression
    ) | Out-Null
} finally {
    $zip.Dispose()
}

$alignedApk = Join-Path $buildDir "LearnOS-aligned.apk"
& "$buildTools\zipalign.exe" -f -p 4 $unalignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 6. Create persistent local signing keystore (if missing) & sign APK (v1 + v2 + v3)
Write-Host "[6/6] Signing & verifying LearnOS-v$versionName.apk..."
$keystorePath = Join-Path $androidDir "learnos-release.jks"
if (-not $env:LEARNOS_KEYSTORE_PASSWORD) { throw "Set LEARNOS_KEYSTORE_PASSWORD for your own keystore." }
$ksAlias = "learnos-local"

if (-not (Test-Path $keystorePath)) {
    & "$jdkHome\bin\keytool.exe" -genkeypair `
        -v `
        -keystore $keystorePath `
        -alias $ksAlias `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -storepass:env LEARNOS_KEYSTORE_PASSWORD `
        -keypass:env LEARNOS_KEYSTORE_PASSWORD `
        -dname "CN=Local Developer, O=LearnOS"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$finalApk = Join-Path $releaseDir "LearnOS-v$versionName.apk"
& "$buildTools\apksigner.bat" sign `
    --ks $keystorePath `
    --ks-key-alias $ksAlias `
    --ks-pass env:LEARNOS_KEYSTORE_PASSWORD `
    --key-pass env:LEARNOS_KEYSTORE_PASSWORD `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --out $finalApk `
    $alignedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& "$buildTools\apksigner.bat" verify --verbose --min-sdk-version 21 $finalApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$sizeKb = [Math]::Round((Get-Item $finalApk).Length / 1KB, 1)
Write-Host ""
Write-Host "SUCCESS! Built & signed APK: $finalApk ($sizeKb KB)"
