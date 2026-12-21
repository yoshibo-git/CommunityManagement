using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates

param([ipaddress]$Address = '192.168.1.22')
$ErrorActionPreference = 'Stop'
$directory = Join-Path $PSScriptRoot '../node_modules/.cache/cm-lan'
if (Test-Path $directory) { throw 'Thu muc chung chi da ton tai. Khong ghi de.' }

$issuer = [RSACng]::new(3072)
$server = [RSACng]::new(2048)
try {
    $start = [DateTimeOffset]::UtcNow.AddMinutes(-5)
    $end = $start.AddDays(90)
    $hash = [HashAlgorithmName]::SHA256
    $padding = [RSASignaturePadding]::Pkcs1
    $ca = [CertificateRequest]::new('CN=CM UTE Local Development', $issuer, $hash, $padding)
    $ca.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($true, $true, 0, $true))
    $ca.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::KeyCertSign, $true))
    $root = $ca.CreateSelfSigned($start, $end)
    $request = [CertificateRequest]::new("CN=$Address", $server, $hash, $padding)
    $names = [SubjectAlternativeNameBuilder]::new()
    $names.AddIPAddress($Address)
    $names.AddIPAddress([ipaddress]::Loopback)
    $names.AddDnsName('localhost')
    $request.CertificateExtensions.Add($names.Build())
    $request.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false, $false, 0, $true))
    $usage = [OidCollection]::new()
    [void]$usage.Add([Oid]::new('1.3.6.1.5.5.7.3.1'))
    $request.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($usage, $false))
    $leaf = $request.Create($root, $start, $end, [guid]::NewGuid().ToByteArray())

    $folder = New-Item -ItemType Directory -Path $directory
    $acl = Get-Acl $folder.FullName
    $acl.SetAccessRuleProtection($true, $false)
    $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    Set-Acl -LiteralPath $folder.FullName -AclObject $acl
    # Keep only the public CA certificate. Never persist the signing key.
    [IO.File]::WriteAllBytes((Join-Path $directory 'CM-UTE-LAN.cer'), $root.RawData)
    $key = $server.Key.Export([CngKeyBlobFormat]::Pkcs8PrivateBlob)
    $format = [Base64FormattingOptions]::InsertLineBreaks
    @('-----BEGIN PRIVATE KEY-----',[Convert]::ToBase64String($key,$format),'-----END PRIVATE KEY-----') |
        Set-Content (Join-Path $directory 'server.key') -Encoding ASCII
    @('-----BEGIN CERTIFICATE-----',[Convert]::ToBase64String($leaf.RawData,$format),'-----END CERTIFICATE-----') |
        Set-Content (Join-Path $directory 'server.pem') -Encoding ASCII
} finally {
    if ($leaf) { $leaf.Dispose() }
    if ($root) { $root.Dispose() }
    $server.Dispose()
    $issuer.Dispose()
}
