# AZ Reborn leaderboards by patch

A browser extension for Chrome and Edge. It gives [azreborn.com/leaderboards](https://azreborn.com/leaderboards) the look of the in-game window and adds a **Patch** filter, a **Top 16** tab and a **Board of Shame**.

![The leaderboard page filtered to patch 0.8.30](screenshot.png)

## Install

1. Download the zip from the [latest release](../../releases/latest) and unzip it somewhere you will keep it.
2. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the unzipped `azreborn-patch-leaderboard` folder.

Then open [azreborn.com/leaderboards](https://azreborn.com/leaderboards). A button above the board switches to the site's own view and back. The extension's icon opens the same board in a tab of its own.

## Update

The page tells you when a new version is out. Your saved runs stay.

1. Download the new zip and unzip it over the old folder.
2. Open the leaderboards and click **Finish update**. The reload arrow on the extensions page does the same.

You can also unzip it to a new folder and pick that one with **Load unpacked**. The extension has a fixed ID, so the browser treats it as the same extension and keeps the runs.

**Don't click Remove on the extensions page to update.** That deletes the saved runs.

## Backup

The links **Save backup** and **Load backup** are under the board. Use them before you remove the extension, or to take your runs to another browser or computer. Loading a backup adds its runs to the ones you have and keeps the better run of each player. The file holds the saved runs of the public boards, and not your hero's name or your filters.

## What it does

- The five tabs of the in-game window: Runs, Endless, Torghast, Rating and Event, with the same filters.
- Patch filter on Runs, Endless and Torghast. New patches appear in the list by themselves.
- Remembers runs. For every board you open, it saves each player's best run per class and patch, so a record stays on its patch board after the player beats it on a newer patch.
- **Top 16** tab: the 16 maps that make up a player's solo rating, with points, time, place and build. Click a player on the Rating tab to open it, or type a name. See [comparing players](#comparing-players).
- **Board of Shame** (button at the top): the same boards, filled only with cheated runs. See [how it picks them](#how-the-board-of-shame-picks-runs).
- **Mythic scan** (switch at the bottom, **Update all** at the top): while a leaderboard page is open, it reads the solo Mythic boards one by one, so their runs are saved and removals are noticed without opening each map. It reads one board a second and each board again after 10 minutes, and it pauses for an hour when the site refuses. A board you open yourself gets its own 10 minutes and is skipped until then. **Update all** reads all 48 within a few seconds, also when the scan is switched off, and is ready again a minute later.
- Hover a run for its full build and the patch it was made on. Hold Shift to see every talent. Click it to open the player's armory, or on the Rating tab, their top 16.
- Refreshes every minute while the page is open.
- Type your hero's name at the bottom to mark your own runs. If you rank below the top 50, your place shows under the list on the Rating tab and on solo, all-time Runs boards. Other boards don't publish it.

## Comparing players

Add up to four players on the Top 16 tab. The first one is compared with the others; click another name to put it first.

- Each run shows its tier (N, H1 to H5, M), time, points and place on that map. A red time is a loss.
- Grey runs are outside that player's 16, so they don't count.
- A green number is what matching that run would add to the first player's rating.
- Under the list stands the fewest maps the first player has to match to pass each rival.

The numbers come from the public armory and refresh every minute. They cover solo, all-time runs. The site doesn't publish map scores for groups, and it gives places only up to 100.

## What a patch board can and can't show

The site publishes the top 50 of each board and keeps only each player's best run. A patch board is built from the all-time board, the weekly board and the runs your browser saved earlier. So:

- Saving starts when you install the extension, and only covers boards you open and the ones the Mythic scan reads (solo, all classes, all time). A run that was beaten before that can't be brought back.
- A better run on the same patch and class replaces the saved one.
- Saved runs that the site no longer lists carry a `*` before the patch.
- Runs on the Board of Shame, and old names of renamed players, are left out.
- Picking a class shows more, because each class has its own top 50. With all classes, each player is listed once, as on the site.
- Rating and Event have no patch filter. A rating adds up runs from many patches, and event marks carry no patch.

## How the Board of Shame picks runs

The site doesn't publish which runs it takes down, so the extension notices them. A saved run counts as cheated when:

- it is gone from the site although it is better than the last run listed there,
- its player has no equal or better run on that board, and the run isn't listed under a new name,
- and a check at least ten minutes later still misses it.

If the site lists the run again, it leaves the Board of Shame. When most of a board disappears at once, that counts as a reset and nobody is listed.

The board starts empty and only covers boards that you opened or the Mythic scan read before a run was removed. A deleted account looks the same as a removed run, so a listing is a strong hint and not proof.

## Privacy

The extension reads public boards from azreborn.com and spell and item icons from wow.zamimg.com. It asks for the board you are looking at and, while the Mythic scan is on, for the solo Mythic boards in turn. The site's terms don't allow collecting its data in bulk, so the scan is limited to these 48 boards and can be switched off. The extension has no account, tracking or server of its own. Your filters and the saved runs stay in your browser, and removing the extension deletes them. Once a day it asks GitHub for the newest version of this extension; it sends none of your runs or settings. If you type a player's name or open their top 16, the extension looks up that player's public armory record on azreborn.com.

## Credits

Unofficial fan tool. Not made or endorsed by the Azeroth Survivors Reborn team or Blizzard Entertainment. World of Warcraft and Warcraft are trademarks of Blizzard Entertainment, Inc. The Carme font is under the SIL Open Font License (`extension/carme-OFL.txt`). The Discord mark comes from Simple Icons.
