$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'MotorbikeRentalBot'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$secureToken = Read-Host 'Paste the token from Telegram BotFather' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
  if ($token -notmatch '^\d+:[A-Za-z0-9_-]{20,}$') { throw 'That does not look like a Telegram bot token.' }
  [IO.File]::WriteAllText((Join-Path $folder 'telegram-token.txt'), $token + [Environment]::NewLine)
  Write-Host 'Telegram token saved for the local bridge. It was not added to the project folder.'
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $token = $null
}
