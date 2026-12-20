# Usage: .\set-telegram-webhook.ps1 -BotToken "123:ABC" -Secret "random_secret"
param(
  [Parameter(Mandatory = $true)]
  [string]$BotToken,
  [Parameter(Mandatory = $true)]
  [string]$Secret,
  [string]$ApiUrl = "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com"
)

if ($Secret.Length -gt 256 -or $Secret -notmatch '^[A-Za-z0-9_-]+$') {
  throw "Secret must contain 1-256 characters: A-Z, a-z, 0-9, underscore, or hyphen."
}

$webhook = "$ApiUrl/telegram/webhook"
$uri = "https://api.telegram.org/bot$BotToken/setWebhook"
$body = @{
  url = $webhook
  secret_token = $Secret
} | ConvertTo-Json -Compress
$result = Invoke-RestMethod -Method Post -Uri $uri -ContentType "application/json" -Body $body
$result | ConvertTo-Json
if ($result.ok) {
  Write-Host "Webhook set with secret header authentication."
}