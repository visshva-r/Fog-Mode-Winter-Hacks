# Usage: .\set-telegram-webhook.ps1 -BotToken "123:ABC" [-Secret "optional"]
param(
  [Parameter(Mandatory = $true)]
  [string]$BotToken,
  [string]$Secret = "",
  [string]$ApiUrl = "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com"
)

$webhook = "$ApiUrl/telegram/webhook"
if ($Secret) {
  $webhook += "?secret=$Secret"
}

$uri = "https://api.telegram.org/bot$BotToken/setWebhook?url=$([uri]::EscapeDataString($webhook))"
$result = Invoke-RestMethod -Uri $uri
$result | ConvertTo-Json
if ($result.ok) {
  Write-Host "Webhook set. Message your bot /start to receive your chat id."
}