# LLH private announcements

Use a direct message with Lobo’s Little Helper from Lobo's verified account. Send `!announce` for help. The worker checks the latest 30 DM messages every 15 seconds. It accepts unedited owner commands under five minutes old. A draft must be followed by a separate confirmation within ten minutes.

```
!announce 855561217280442441 862064552232353842
Your announcement here
```

Those IDs are IGL General and Other Announcement. Other text or announcement channels work by numeric ID or full Discord channel URL. Use dm:USER_ID for a personal message. Attach up to 10 PNG, JPEG, GIF, WebP or PDF files (maximum 10 MB per file) to the draft. PDF files retain their safe original filename. Split longer announcements into separate drafts. Check destinations, timing, attachments and the original text before confirming. Use the code from LLH's preview with !send CODE. All default sends suppress notifications and block mentions.

For scheduled delivery add at=2027-01-11T09:00:00-05:00 to the first line. Keep the original DM available and unchanged until delivery. Use !status CODE or !cancel CODE. Missed schedules over 15 minutes late stop for review. An identical confirmed announcement is blocked for an hour. On failure, inspect the receipt and the actual destinations before creating a new draft for missing recipients only.

Only when specifically authorized, add ping=everyone or ping=here to the first line, include exactly that mention once in the body, and confirm with !ping CODE. For a single user or role use ping=user:ID or ping=role:ID with the matching Discord mention. Never use ping mode for DMs. The bot needs channel access and the applicable message, history, file attachment, link and mention permissions.

The single production worker pins the owner by the immutable author ID of the verified IGL post on first startup. Its Railway volume stores the pin, job metadata, receipts and exclusive send markers in /data/llh-announcements. Draft content and files stay in Discord until fetched for delivery. Do not remove that directory or start concurrent workers. Restarting does not replay an interrupted delivery. Run node scripts/announcements-check.mjs for isolated tests.
