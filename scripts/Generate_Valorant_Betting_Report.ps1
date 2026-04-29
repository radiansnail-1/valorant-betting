param(
    [string]$Date = (Get-Date -Format "yyyy-MM-dd"),
    [double]$Bankroll = 100,
    [switch]$SyncNotion
)

$syncFlag = if ($SyncNotion.IsPresent) { "true" } else { "false" }

Write-Host "Generating Valorant paper-trading report for $Date with bankroll $$Bankroll"
bun run src/cli/index.ts daily --date $Date --bankroll $Bankroll --sync-notion $syncFlag
