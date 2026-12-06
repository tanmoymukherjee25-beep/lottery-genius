# Lottery Genius

Mobile-first, local-first lottery tracking PWA.

## Version 1.0 foundation
- Responsive app shell and installable PWA manifest.
- IndexedDB database initialisation (schema version 1).
- JSON backup export and validated restore.
- Basic offline app-shell caching.

## Not implemented yet
Ticket purchase entry, draw-result entry/OCR, prize matching, alerts, analytics and Google Drive sync are planned for later phases. The foundation does not yet store lottery purchases or ticket numbers.

## Data safety
Data is stored in this browser on this device. Browser site-data clearing can erase it. Export backups regularly and keep a copy somewhere safe. Restore replaces current records after confirmation. Google Drive backup is not enabled.

## Publish
In GitHub, open Settings → Pages → Build and deployment. Choose Deploy from a branch, select main and /(root), then Save. Wait for deployment and use the HTTPS Pages URL.

## Database
Database name: LotteryGenius. Object store: records. Schema version: 1. Increment the version and provide a migration when changing the schema.