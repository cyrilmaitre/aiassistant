---
name: project-rules
description: The rules of this project - what the PO decides, how to start and try the result, ports and folders never to touch, how changes are merged. Load it at the start of every session.
---

# Rules of the project

This file is yours: the installer creates it once and never changes it. Fill it in; delete what does not apply.

## What only the PO decides
- (for example: behaviour visible to the users, money, data deletion, a new dependency)

## Starting and trying the result
- (commands, address, test account; where the real result is seen)

## Never touch
- (ports, folders, databases, environments that belong to somebody else)

## Merge
- (nothing here: the setting `merge` of `aiassistant.json` applies. Say it if changes go through pull requests, and who approves)

## Sensitive information
- (what must never be written in the lots, commits, logs and prompts)
