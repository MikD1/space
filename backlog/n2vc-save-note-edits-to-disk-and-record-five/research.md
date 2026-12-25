# Reference points for note history

- In a disposable Space workspace, three single characters separated by pauses produced three commits and three visible history entries. Typing six more characters together added one of each. The editor uses a 750 ms timer. Each save resets the seven-second undo notice.
- Obsidian’s [text editor API](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts#L9530-L9563) delays save requests by two seconds. Its [local recovery plugin](https://obsidian.md/help/plugins/file-recovery) normally keeps snapshots of changed files at least five minutes apart for seven days. [Obsidian Sync](https://obsidian.md/help/sync/version-history) exposes version history for an individual note. The separate [Git plugin](https://publish.obsidian.md/git-doc/Features) offers periodic commits or a delay after editing stops.
- [Google Docs](https://support.google.com/docs/answer/190843?hl=en) exposes intermediate versions inside groups. [Notion](https://www.notion.com/help/duplicate-delete-and-restore-content) records versions during long edits and after inactivity. Grouping alone would leave Space with a Git commit for each brief pause.

The Space example was checked in Chromium. The other products were compared from their documentation.
