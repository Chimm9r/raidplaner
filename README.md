# Raidforge – For the Horde

Open `index.html` in a modern browser. Raidforge runs locally or under a GitHub Pages subpath. No build or Discord login is required. Fetching sign-ups requires an internet connection.

## Raid-Helper

The two dated 20-man weeks load their sign-ups from the [Raid-Helper event API](https://raid-helper.xyz/documentation/api) the first time you open them. The original lineups remain under **Original plan**. Each pair of raids shares its own bench. A player can sign up for both days but can occupy only one slot per week and raid size.

- Drag a confirmed player from **Available** onto a slot, or tap both. **Auto-fill** uses only eligible players for that day. Unrecognized names appear as guests. Absent, tentative, queued and late players are excluded from automatic selection.
- **Sync** fetches a preview. Review nickname matches, select one spec for duplicate names and check who would leave the lineup before applying. **Change event** accepts a Web View link, a Discord message link, an event ID or exported event JSON. Changing the link does not change the destination date. The **Raid-Helper** button on the original plan also supports importing an event.
- **Assignments** on each raid opens that raid's own tasks, totems, boss assignments and notes. You can select confirmed players before assigning their group. Warnings remain until they have a slot.
- Imported data and changes stay in your browser. The four event IDs are public. Individual read-only links exclude import metadata. Keep full backups private because they include sign-up names and mappings. No Discord credentials are needed and the app never writes to Discord.

## Plan a raid

**All raids** shows both 20-man lineups or all four 10-man lineups. Drag a player to an empty slot to move them, or onto a player to swap both. On a touchscreen, tap a player and then a destination. To remove someone, select them and choose **Move to bench**. Undo reverses both sides of a swap.

The planner checks for absences and duplicate placements in both destination raids. Players keep their roles, classes and raid aliases. Assignments stay with their original raid, and warnings flag missing players. Click a raid header for its detailed view.

1. Switch between **20-man** and **10-man**. Pick a raid time. The 10-man schedule has four lineups with two groups each. Use the pencil to update a time or mark a raid as starting after the main raid.
2. Use **+ → Copy raid** to keep groups, assignments and raid-specific roles. Absences reset. Copies also count as scheduled raids.
3. Under **… → Paste sign-ups**, paste the full attendance list. Use new lines, commas, tabs or semicolons. Players on the list keep their current slots. Everyone else is marked absent for that raid.
4. The **Bench** only shows players who have no group in any raid of the selected size and are available for this raid. A 20-man assignment still permits a 10-man slot. Existing lineups remain intact. Remove a player from all other raids of the same size to make them eligible again.
5. **Auto-fill** previews available replacements. Set the tank and healer targets. The planner prioritizes main roles and spreads shamans across groups. Use **… → Clear all groups** to rebuild a lineup.
6. Drag players onto other slots to swap them. Click or tap a player to change their role, class or availability, or to replace them. Where a raid uses a different character name, the dialog shows the corresponding roster name. Changes in **Roster** update player defaults. Raid overrides take priority.
7. **Assignments** covers trash healing, Soulstones, curses, totems, boss mechanics and raid notes. A warning marks missing players or open assignments. Assignments follow the player. When replacing someone from the bench, the slot dialog offers to transfer their assignments.
8. **Share** copies Discord text or downloads the active raid as JSON. A hosted site also provides read-only links. Anyone with a link can read the lineup, assignments, referenced players and notes. Share a fresh link after changes.

## Save and host

- Data lives in the current browser profile at the current address. Use one tab for planning. There is no live synchronization. Use Ctrl+Z and Ctrl+Y to undo or redo edits in the current session.
- Use the settings button to back up all raids and players before changing devices, clearing site data or importing JSON. Importing replaces the local plan after confirmation.
- This site loads the public guild roster and six original raid lineups from `seed.js`. Names, assignments and raid notes in that file are public. Keep personal contact information and private backups out of the repository.
- Place the files and `assets` directory at the branch root. Under **Settings → Pages → Deploy from a branch**, select the branch and **/(root)**. See [GitHub's publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
- Existing local edits take precedence. Choose **Settings → Load published guild plan** to replace your local plan with the published version. Use **Share** for a read-only snapshot of a locally edited raid.

Inter, Cinzel and Lucide are bundled locally. See [licenses](assets/licenses.txt).
