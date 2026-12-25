# Space toolbar and file navigation

Keep the top row easy to scan when Files, a note and Chat are open together. Help people see where the note they are reading lives in the workspace.

[Interactive sketch](mockup.html) · [Workspace preview](preview.png) · [Folder navigation example](files.png) · [New tab](new-tab.png)

## Create a note or folder

Use three small, neutral buttons at the top of **Files**. The first two create items at the workspace root. The third controls the folder tree. Keep the workspace name and **Settings** at the bottom.

- Select the pen to start a **New note** or the folder with a plus to start a **New folder**. Each opens the name field in one click. The tooltip names the action and its destination.
- The selected folder does not change the destination. Use the existing actions on a folder row to create items inside that folder.

## Navigate the folder tree

Use the paired chevrons to **Collapse all** when any visible folder is open. When all folders are closed, the same button offers **Expand all**. Both actions include nested folders. The icon and tooltip show the next action. Disable the button when there are no folders.

When a note becomes active, **Files** opens its parent folders, scrolls the note into view if needed and highlights its row. This works when following a link, opening a search result or switching tabs. Leave other branches as the user arranged them. Keep keyboard focus in the document when navigating from there.

This behavior is always on. A manual collapse leaves the open note in place and the branch closed until the user expands it or navigates to a note inside it. If **Files** is hidden during navigation, leave it hidden and show the new location when the user opens the panel.

For example, collapse all folders while reading **Kyoto**. Follow the **Rail passes** link. Space opens **Travel** and **Transport** and highlights **Rail passes**. **Back** reveals **Kyoto** again.

## Open a tab

When **Files** sits beside the document, the first tab starts at the [panel divider](joint.png). The divider and the left edge of the tab form a single line, including after resizing the panel.

The only permanent **+** in the top row follows the tabs. Each click opens and selects a blank **New tab**, even in an empty workspace. It shows the same start page as closing the last tab, with the workspace name and two actions.

- **New note** starts a note at the workspace root. After naming it, write in the same tab.
- **Open note** brings up the existing picker. Choose a note to read in this tab. The action is disabled when there are no notes to open.

Cancel either action to stay on the start page. The first document replaces the start page in that tab. Other tabs keep their contents. Closing the last tab leaves the start page visible with no tabs open.

## Open the overlay

Keep the magnifying glass button at the right of the tabs. It opens **Search Space**, as do `Ctrl+K` and `Cmd+K`. Keep the shortcut in the tooltip and preserve the status indicator for one-off requests.

Open the workspace-wide **Change history** command only through the overlay, from **All** or **Commands**. Keep **Note history** in the menu of each note.

## Switch conversations

Select the conversation title and its chevron to see recent chats. When there is no title, use **Chat** with the same chevron. **Search chats** opens the shared overlay with **Chats** selected. The back arrow returns to the current conversation.

Use the square-and-pencil button to start a **New chat** from a conversation or the list. Keep the control for hiding Chat.
