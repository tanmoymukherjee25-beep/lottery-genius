# Lottery Genius

Mobile-first, local-first lottery tracking PWA.

## Version 1.1 — Ticket purchase module
- Dear Lottery (Nagaland): weekday-specific 1 PM and 8 PM draw labels.
- Sikkim Lottery: 6 PM draw.
- Ticket quantities: 5, 20, 25, 30, 50, 100, 200.
- Group 1 (A–E), Group 2 (G, H, J, K, L), Group 3 (all supported alphabets). Group 3 is enforced for 20, 30, 50, 100 and 200 ticket purchases.
- Manual entry validates two-digit prefix, alphabet and five-digit main number for every ticket.
- ₹7 per ticket; purchase and all individual ticket rows are saved in one IndexedDB transaction.
- Duplicate ticket numbers within a purchase are rejected.
- Existing JSON backup/restore retained.

## Not implemented yet
Ticket scanning/OCR, draw-result entry/OCR, prize matching, winning alerts, analytics and Google Drive sync are not implemented yet.

## Data safety
Data is stored in this browser on this device. Browser site-data clearing can erase it. Export backups regularly and keep a copy somewhere safe. Restore replaces current records after confirmation. Google Drive backup is not enabled.

## Database
Database name: LotteryGenius. Object store: records. Schema version: 1. Purchase and ticket records are stored as separate records.