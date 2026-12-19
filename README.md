# Raidforge – For the Horde

Open the private guild invitation to edit the shared plan. No Discord login is required. Everyone with the editor link can change all raids. Keep the link private. Copy it under **Settings → Copy editor link**.

**Share → Copy read-only link** sends a snapshot of one raid without an editor key. Anyone with that snapshot can read the included roster, assignments and notes. Share a fresh snapshot after changes.

## Shared planning

GitHub Pages serves the app. A Cloudflare Worker checks access and stores the encrypted plan in a SQLite-backed Durable Object. The editor checks for changes every six seconds while visible and idle. Your selected week stays private to your tab. Wait for **Synced** before closing. If another planner saved first, download your pending changes if needed, reload and reapply them. The app clears undo history after receiving another planner's changes.

Use **Settings → Back up all raids and roster** before replacing the plan. **Download previous local plan** recovers data from the old version in the same browser. **Import JSON** replaces the shared plan for everyone after confirmation. Keep backups private.

## Raid-Helper

Use **+** and paste a Web View link or event ID. Check the date, Berlin time and size before creating the raid. The week runs Wednesday through Tuesday. Each raid size has its own bench per week. Duplicate links open the existing raid.

- Drag a confirmed player from **Available** onto a slot, or tap both. **Auto-fill** uses only eligible players for that day. Unrecognized names appear as guests. Absent, tentative, queued and late players are excluded from automatic selection.
- In **Sync**, use **Add to roster** next to an unknown sign-up or guest. Check the character name, class, main spec and role before choosing **Apply sign-ups**. The player stays on the roster across raids. The original Raid-Helper name helps match future sign-ups. To cancel an addition, choose **Skip** or select an existing player.
- **Sync** fetches a preview. Review nickname matches, select one spec for duplicate names and check who would leave the lineup before applying. **Change event** accepts a Web View link, a Discord message link, an event ID or exported event JSON. Changing the link does not change the destination date. The **Raid-Helper** button on the original plan also supports importing an event.
- **Assignments** on each raid opens that raid's own tasks, totems, boss assignments and notes. You can select confirmed players before assigning their group. Warnings remain until they have a slot.
- The planner reads the public Raid-Helper event API. It never writes to Discord.

## Lineups and specs

- In **Roster**, edit a player and choose or type a **Main spec** and **Off spec** with their roles. Two damage specs can both use DPS. Open a slot in the single-raid view to switch the spec for just that raid.
- **Auto-fill** suggests the most recent matching weekday and size, with **Original plan** as a fallback. Choose another template or start fresh. A full template supplies the initial role targets. Current sign-ups, explicit roles and existing placements take priority. Returning players keep their seats where possible. Off specs cover role gaps. The preview can hold returning players for another raid. Assignments are separate.
- Drag or tap to move and swap players. Choose **Bench** to remove a player. The original plan has two 20-man and four 10-man groups of raids. Older lineups are preserved.

## Hosting

Keep the existing custom domain and HTTPS. Only publish the encrypted seed, static app and public worker source. Never commit invitation links, unencrypted guild files, credentials or backups. Earlier commits contained public guild data. The authenticated Worker endpoint is configured in `sync.js`. File previews are local only.

Inter, Cinzel and Lucide are bundled locally. See [licenses](assets/licenses.txt).
