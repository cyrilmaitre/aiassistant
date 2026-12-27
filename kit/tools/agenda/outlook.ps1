# Reads the calendar of the Outlook application of this computer (classic Outlook, by COM). Plain ASCII, for Windows
# PowerShell 5.1. Two actions, and both only read: own (the appointments of the PO), busy (for each address, only free,
# busy or away: never a subject, a place or a reason).
param([string]$Action, [string]$Data, [string]$Out)
$ErrorActionPreference = 'Stop'

function ConvertTo-Day([string]$text) { return [datetime]::ParseExact($text, 'yyyy-MM-dd', [System.Globalization.CultureInfo]::InvariantCulture) }

$request = [System.IO.File]::ReadAllText($Data, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$outlook = New-Object -ComObject Outlook.Application
$session = $outlook.GetNamespace('MAPI')
$result = [ordered]@{ ok = $true }

if ($Action -eq 'own') {
  $from = ConvertTo-Day $request.from
  $until = (ConvertTo-Day $request.to).AddDays(1)
  $items = $session.GetDefaultFolder(9).Items
  # This order matters: sort, then recurrences, then the filter, which is written with the date format of the computer.
  $items.Sort('[Start]')
  $items.IncludeRecurrences = $true
  $found = $items.Restrict("[Start] < '" + $until.ToString('g') + "' AND [End] > '" + $from.ToString('g') + "'")
  $list = New-Object System.Collections.ArrayList
  foreach ($item in $found) {
    if ($item.Start -ge $until) { break }
    if ($item.End -le $from) { continue }
    $private = ($item.Sensitivity -eq 2) -or ($item.Sensitivity -eq 3)
    $subject = ''; $place = ''
    if (-not $private) { $subject = [string]$item.Subject; $place = [string]$item.Location }
    [void]$list.Add([ordered]@{
      start = $item.Start.ToString('yyyy-MM-ddTHH:mm', [System.Globalization.CultureInfo]::InvariantCulture)
      end = $item.End.ToString('yyyy-MM-ddTHH:mm', [System.Globalization.CultureInfo]::InvariantCulture)
      allDay = [bool]$item.AllDayEvent; busy = [int]$item.BusyStatus; private = $private; subject = $subject; place = $place
    })
  }
  $result.appointments = @($list)
} elseif ($Action -eq 'busy') {
  $list = New-Object System.Collections.ArrayList
  foreach ($address in @($request.addresses)) {
    $entry = [ordered]@{ address = [string]$address; error = ''; parts = @() }
    try {
      $recipient = $session.CreateRecipient([string]$address)
      if (-not $recipient.Resolve()) { throw 'unknown address' }
      # One digit per period, from midnight: 0 free, 1 tentative, 2 busy, 3 out of office, 4 working elsewhere.
      $parts = New-Object System.Collections.ArrayList
      foreach ($start in @($request.starts)) { [void]$parts.Add([string]$recipient.FreeBusy((ConvertTo-Day $start), [int]$request.minutes, $true)) }
      $entry.parts = @($parts)
    } catch { $entry.error = [string]$_.Exception.Message }
    [void]$list.Add($entry)
  }
  $result.people = @($list)
} else { throw "unknown action: $Action" }

[System.IO.File]::WriteAllText($Out, (ConvertTo-Json -InputObject $result -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
