# Army spawner publishing

Run the Army spawner release workflow on main for every release. The equivalent command from a clean main checkout with push access is
`python3 tools/army-release/release.py publish COMMIT DIRECTORY SHA256`.
Use Linux with Python 3.10+ and liblua5.4-0. No map rebuild is required.
Stage the four independently UTF-8 decodable army-spawner-1.txt through army-spawner-4.txt files in an immutable payload commit under lobo-infinity-portal/public/assets/maps/DIRECTORY. Supply its 40-character commit, folder name and the lowercase SHA-256 calculated from the original combined JSON before transport. Keep each part below 8 MB. Increase the embedded ten-digit revision beyond the active revision, including any recovery release. Never edit release.json directly or skip the gate.

The publisher validates the public bytes, calculates byte and UTF-16 lengths, compiles the embedded Lua without running it, and exercises the production launcher for both seats. Before switching it stages the previous payload with a higher revision and verifies it. A failed public postflight restores that payload under its reserved revision. Inspect the workflow log on failure. Concurrent main pushes, permission errors or an unavailable GitHub service can interrupt recovery. If needed verify the pinned recovery.json and promote its contents only after confirming the failed release is still current. Existing launchers poll on click and will retry the active manifest. They cannot independently roll back a player-specific outage.

Direct manifest pushes bypass preflight. The push workflow audits them after publication when Actions runs. Keep the launcher fixture identical to production. To exercise the offline fault tests run `python3 tools/army-release/simulate.py DIRECTORY` with the live manifest as release.json and downloaded part1 through part4 in DIRECTORY.
