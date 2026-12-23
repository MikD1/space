# Working with Codex

Use **Chat** for a conversation you can resume. Use [Search Space](search.md) for a single question or action. Space provides [private tools](../architecture/tools.md) only to the Codex sessions it starts.

## Connect Codex

[Set up the CLI and sign in](../operations/README.md#codex-in-the-vm) in the VM. Open **Chat**, review the access notice and choose **Connect Codex**. The model receives your request, relevant context, [instructions and skills](skills.md) and tool results. If the CLI, sign-in or network is unavailable, you can still work locally.

Codex can read materials across the current workspace, including selected sources under `.space`. There are no per-note or per-folder access controls. Use separate workspaces for material you want to keep apart. Space protects Git internals, recovery records and account credentials.

## Search the web, analyze files and work with images

Ask “Check the latest Node.js release online and link the official announcement.” Space shows **Searching the web** during a lookup. Follow the source in the answer to check it. Queries may reach external services. Avoid including private details. Typing in **Search Space** alone stays local.

Codex can run offline Bash commands, use Code Mode for calculations and inspect selected images. Images it views go to the model. Ask for subagents to check several sources in parallel. They can read across the workspace. Only the main agent can request edits. Parallel work and image generation can consume more of your account allowance.

When your account supports it, ask “Generate a cover for my travel journal.” Space saves a generated image in the workspace root and displays it in the answer. Use **Change history** to undo the upload. Deleting the file requires confirmation. The original remains in Git history.

## Context at send time

- Space includes the active tab's path, available settings, filters, custom view selection and browser time zone. Ask “Which of these books would suit a trip to Kyoto?” with the shelf filtered to unread books.
- Select a passage in a note and open Chat or Search Space. Check the quotation and source, or choose **Remove quotation** before sending. In Chat, expand the note name above your sent message to reread the quotation.
- Type `@` and choose a note by name, folder and preview. Mentions use a short name such as `@Apartment` or a path such as `@Projects/Kyoto` for duplicate names. [Links inside notes](notes.md#internal-note-links) use full workspace paths for wiki links.

## Follow a reply

While Codex works, Chat shows the current status and up to three lines of the latest progress update. Expand the status to read all the updates in order. Collapse it to follow the latest one.

When the answer starts, the updates fold into **Activity**. The answer appears in full below it. Expand **Activity** to see how Codex approached the request. For example, open a saved travel guide from the answer and expand the updates to check which sources Codex looked for. A direct reply can appear without an activity row.

Only messages Codex marks as progress updates can fold. Questions, confirmation requests and [change cards](history.md#applying-and-undoing-edits) stay visible. If work stops mid-reply, you can still read the text received so far and review completed changes.

## Record a decision

Open your trip plan and choose **Pin current note** in Chat. Ask “Record our transport decisions in this note and include the reasons.” The pin stays with the conversation as you browse other materials. Click the pinned name to return or **Unpin note** to clear it.

You can also ask to save part of a reply as a note. Name the destination when it matters. A note keeps the conclusions you selected. A [saved view](views.md) shows current results each time you open it. Codex can make edits during the discussion, including changes you did not explicitly request. Review them in the [change card](history.md#applying-and-undoing-edits).

## One-off requests

Enter a request in **Search Space** and select **Ask Codex**. **Connect and ask** connects and sends the request in one step. A short reply appears above the local results. Try “Find my Kyoto plan and open it in another tab.”

A one-off request leaves no conversation in **Chats**. Changes still appear in a notification and in **Change history**. Reopen **Search Space** to answer a pending question, review a deletion or stop the assignment.

## Long-running assignments

Each request starts an assignment. A clarification belongs to that same assignment. Space keeps [unfinished work](workspace.md#inside-the-workspace-folder) in the workspace and records completion in Git so the results survive a restart. You can work in a different conversation while one is busy. Drafts and scroll positions stay with their conversations during the browser session.

- Hiding Chat or closing the browser lets accepted file work continue while the VM and service run. Window commands need the original browser and, for Chat, the original conversation visible.
- The **Chat** and **Search Space** indicators show progress or a need for input. A question or deletion waits for you. Only you can confirm deletion.
- **Stop Codex** stops further work. Completed changes stay available for review and undo. After an interruption or service restart, check the results, reconnect and choose **Retry**. Space gives the new attempt the completed operations and their undo states.

## Chat history

Open **Chat history** to see conversation titles, previews and dates when available. Choose a conversation to continue or **Search chats** to find a passage. **Copy message link** gives you a link to paste into a note. Opening a search result or message link reveals the original message, including an update inside **Activity**, even after you move the workspace.

Space saves conversations and quotations as Markdown in `.space/chats/` and commits them locally. Anyone with access to a copy of that Git history can read them. Keep secrets out of messages. If you want a preference to apply across conversations, record it in [workspace instructions](skills.md#customize-a-workspace).

[Space overview](README.md) · [Working with sources](knowledge.md) · [Review and undo](history.md)
