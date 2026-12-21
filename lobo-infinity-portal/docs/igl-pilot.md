# IGL Satellite 2027 pilot

Disabled by default. Use an isolated test volume and mock Discord delivery. Run node scripts/igl-private-check.mjs. The Vercel route uses the existing Portal session and internal worker credential. Run a single Railway writer.

Place a reviewed JSON export named igl-2027.json in the Railway volume. Replace it atomically. The Portal reads it when opening Standings or My match. It does not contact CorvuSphere. The existing December 21 snapshot remains the fallback. The file below illustrates one open pairing using fictional Discord IDs. Supply all official standings in source order, and only current playable matches. Exclude byes and use a new ID on re-pairing. Set IGL_ENABLED=true only in a pilot environment with verified identity mapping. Keep IGL_NOTIFY off until delivery is authorized. It controls opponent DMs. 

```json
{"event":"61fd4ac6-654d-45d5-b66d-2a1d6655df21","updated":"2027-01-11T00:00:00Z","standings":[{"player":"A","rank":null,"games":0,"tp":0,"op":0,"vp":0},{"player":"B","rank":null,"games":0,"tp":0,"op":0,"vp":0}],"matches":[{"id":"example1","round":1,"open":true,"deadline":"2027-01-21T00:00:00Z","sides":[{"player":"A","discord":"12345678901234567"},{"player":"B","discord":"12345678901234568"}]}]}
```

Reports reside in igl-2027-private on the volume. No list is returned by the API, copied to analytics or released automatically. No round, date or match unlocks publication. Keep this directory outside all general exports. Final release requires an explicit event closure and a separate reviewed process. Scores are provisional and require organizer validation. There is no official writeback, list legality check, dispute workflow or automatic upstream import in this pilot.
