# Reads and writes the mailbox of the Outlook application of this computer (classic Outlook, by COM). Plain ASCII, for
# Windows PowerShell 5.1. Three actions: read, sendToMe (the only one that sends, to the address of the settings), draftReply.
param([string]$Action, [string]$Data, [string]$Out)
$ErrorActionPreference = 'Stop'

function Get-Property($mail, [string]$tag) {
  try { return [string]$mail.PropertyAccessor.GetProperty("http://schemas.microsoft.com/mapi/proptag/$tag") } catch { return '' }
}

function Get-Address($mail) {
  if ($mail.SenderEmailType -eq 'EX' -and $null -ne $mail.Sender) {
    $user = $mail.Sender.GetExchangeUser()
    if ($null -ne $user) { return [string]$user.PrimarySmtpAddress }
  }
  return [string]$mail.SenderEmailAddress
}

# Internal: the server knows the sender (an address of the organisation, not a text anybody can write in a message),
# and it did not mark the message as anonymous.
function Test-Internal($mail) {
  if ($mail.SenderEmailType -ne 'EX') { return $false }
  $headers = Get-Property $mail '0x007D001F'
  if ($headers -match '(?im)^X-MS-Exchange-Organization-AuthAs:\s*(\S+)') { return $Matches[1] -eq 'Internal' }
  return $true
}

function ConvertTo-Message($mail, [string]$place, [string]$address, [bool]$internal) {
  $id = Get-Property $mail '0x1035001F'
  if ($id -eq '') { $id = [string]$mail.EntryID }
  return [ordered]@{
    id = $id; entryId = [string]$mail.EntryID; place = $place; fromName = [string]$mail.SenderName; fromAddress = $address
    internal = $internal; subject = [string]$mail.Subject; receivedAt = $mail.ReceivedTime.ToUniversalTime().ToString('o'); body = [string]$mail.Body
  }
}

function Find-Folder($inbox, [string]$name) {
  foreach ($parent in @($inbox, $inbox.Parent)) {
    foreach ($folder in $parent.Folders) { if ($folder.Name -eq $name) { return $folder } }
  }
  return $null
}

$request = [System.IO.File]::ReadAllText($Data, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$outlook = New-Object -ComObject Outlook.Application
$session = $outlook.GetNamespace('MAPI')
$result = [ordered]@{ ok = $true }

if ($Action -eq 'read') {
  $messages = New-Object System.Collections.ArrayList
  $inbox = $session.GetDefaultFolder(6)
  $since = ([datetime]$request.since).ToLocalTime()
  $items = $inbox.Items
  $items.Sort('[ReceivedTime]', $true)
  foreach ($mail in $items) {
    if ($mail.Class -ne 43) { continue }
    if ($mail.ReceivedTime -lt $since) { break }
    if ($mail.Subject -notmatch $request.subjects) { continue }
    # Only the messages of the PO leave the inbox: the others are not read further.
    $address = Get-Address $mail
    if ($address -ne $request.me) { continue }
    [void]$messages.Add((ConvertTo-Message $mail 'inbox' $address (Test-Internal $mail)))
  }
  if ($request.requests -ne '') {
    $folder = Find-Folder $inbox $request.requests
    if ($null -eq $folder) { throw "there is no folder named '$($request.requests)' in the inbox or beside it" }
    foreach ($mail in $folder.Items) {
      if ($mail.Class -ne 43) { continue }
      [void]$messages.Add((ConvertTo-Message $mail 'requests' (Get-Address $mail) (Test-Internal $mail)))
    }
  }
  $result.messages = @($messages)
} elseif ($Action -eq 'sendToMe') {
  $mail = $outlook.CreateItem(0)
  $mail.To = $request.me
  $mail.Subject = $request.subject
  $mail.HTMLBody = $request.html
  $mail.Send()
} elseif ($Action -eq 'draftReply') {
  $reply = $session.GetItemFromID($request.entryId).Reply()
  $reply.HTMLBody = $request.html + $reply.HTMLBody
  $reply.Save()
} else { throw "unknown action: $Action" }

[System.IO.File]::WriteAllText($Out, (ConvertTo-Json -InputObject $result -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
