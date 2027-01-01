# Working with Codex

Use **Chat** for a conversation you can resume. Use [Search Space](search.md) for a single question or action. Space provides [private tools](../architecture/tools.md) only to the Codex sessions it starts.

## Connect Codex

[Set up the CLI and sign in](../operations/README.md#codex-in-the-vm) in the VM. Open **Chat**, review the access notice and choose **Connect Codex**. If the CLI, sign-in or network is unavailable, you can still work locally.

Codex can read materials across the current workspace, including selected sources under `.space`. There are no per-note or per-folder access controls. Use separate workspaces for material you want to keep apart. Space protects Git internals, recovery records and account credentials.

Codex can delete notes, files and folders without asking you to click **Delete**. Use [Change history](workspace.md#deletion-and-recovery) to undo ordinary deletions. **Cleanup of processed [Incoming](workspace.md#temporary-files-in-incoming) files is permanent.** Codex can do it without another prompt when you ask or a workspace skill calls for it.

## Research a GitHub project

[Set up GitHub in Codex](../operations/README.md#github-through-codex) once on the VM. Every workspace running under that account with the same configuration and token shares read access, including private repositories the token can read. Codex can contact GitHub to discover tools at the start of any assignment. On a lookup, GitHub receives the request and the model receives the results. Only use this connection with trusted workspaces.

Open a project note, [pin it in Chat](#record-a-decision) and try the following request.

> Read the repository linked in this note. Explain what the project does and why. Summarize the main milestones on the default branch by date, from the first commit through today. Link each milestone to a commit and preserve my own notes.

You can also name a repository in the message or ask a question in **Search Space**. **Reading GitHub** indicates a lookup. Check the branch, dates, source links and any coverage gaps in the reply. A large history may take multiple requests. If access fails, check the [connection](../operations/README.md#github-through-codex) outside Chat. Never paste a token into a message.

GitHub stays unchanged. Review the [note edit or undo it](history.md#applying-and-undoing-edits) as usual. Ask again to update the note. Space does not sync repositories. Disconnecting leaves saved notes and conversations in place. Opening a private link still requires access on GitHub.

## Choose a model

Open **Settings** with the gear at the bottom of **Files**. Connect Codex to see the available models. Until you make a choice, each mode follows Codex defaults.

- Set **Chat** for ongoing conversations. For example, choose a higher reasoning level to compare several project plans.
- Set **Search Space** for one-off requests. You can use a faster model here without changing Chat. The overlay always uses this setting.

Choosing a model selects its recommended **Reasoning** level. You can choose a different level from those the model offers. Space saves the pair with the workspace. **Use Codex defaults** clears the setting for that mode. **Refresh models** reloads the catalog.

To change just one conversation, click the button showing the model and reasoning below the message field. Changing either value saves both for this chat. A new chat keeps that choice in its draft until you send the first message. Reopen the conversation from [Chat history](#chat-history) to continue with the same pair.

**Use Chat defaults** clears the conversation's choice. Changes to the Chat default apply to the next message in every conversation without its own choice, including older chats.

Changing the selection leaves work in progress alone. **Retry** uses the current choice for the original conversation or Search Space. If a saved choice becomes unavailable, reconnect to refresh the list or select a replacement before sending or retrying.

## Search the web, analyze files and work with images

Ask “Check the latest Node.js release online and link the official announcement.” Space shows **Searching the web** during a lookup. Codex should link the sources it checked and flag anything it could not verify. Queries may reach external services. Space asks Codex to keep private details out of queries, but cannot filter them before sending. Typing in **Search Space** alone stays local.

Codex can run offline Bash commands, use Code Mode for calculations and inspect selected images. Ask for subagents to check several sources in parallel. They receive a separate task and can read across the workspace. Only the main agent can request edits or control the window.

For a [large collection](knowledge.md#choose-photos-for-a-gallery), Codex can list files in pages, read byte ranges or stream files through a script. Space sets no fixed file count, input size, format list or total byte limit for this access. Codex can inspect an original or a preview made by the script. **Images it views go to the model.** Temporary previews stay outside Git and last only for that attempt.

You can ask for a byte-for-byte copy or [a file built by a script](knowledge.md#combine-scans-into-a-pdf). Offline scripts have read-only access to the workspace and write intermediate files in a private folder for this attempt. Only the main agent can ask Space to [create or replace a file](workspace.md#create-or-replace-a-file) with a selected result.

An installed tool or the model may be unable to interpret a file. Disk space, command time, context and account limits still apply. Ask Codex to report anything it could not process. [Browser previews](workspace.md#read-files), public downloads and generated images have their own limits.

Try “Create a note about the 2021 film Dune with its original poster and links to the sources.” Codex can find the poster and [save a local copy](notes.md#attachments-and-images) in the same request. You can also ask for a PDF, spreadsheet, archive or other file. The file host sees the requested URL and the Space server's IP address. Keep private details out of URLs.

Space accepts direct public HTTPS file links up to 20 MiB per file. A site may block downloads or require a login or redirect. Space asks Codex to keep the source link and explain any missing attachment. The file and note appear as separate changes under the same request.

Space asks Codex to delegate, generate images or change model settings only on explicit request. Parallel work and image generation can consume more of your account allowance.

When your account supports it, ask “Generate a cover for my travel journal.” Space saves a generated image in the workspace root and displays it in the answer. Use **Change history** to undo the upload. The original remains in Git history.

## Context at send time

Each request includes Space’s core instructions, your workspace preferences and a [catalog of your skills](skills.md#what-codex-receives). Codex can read a skill as needed. Tool results also reach the model.

- Space includes the active tab's path, available settings, filters, custom view selection and browser time zone. An Incoming preview adds no path or selection automatically. Name the temporary folder or file you want Codex to use. For a view, try opening Tasks, filtering to a project and asking “Which of these tasks are due tomorrow?”
- Select a passage in a note and open Chat or Search Space. Check the quotation and source, or choose **Remove quotation** before sending. In Chat, expand the note name above your sent message to reread the quotation.
- Type `@` and choose a note by name, folder and preview. Mentions use a short name such as `@Apartment` or a path such as `@Projects/Kyoto` for duplicate names. [Links inside notes](notes.md#internal-note-links) use full workspace paths for wiki links.

## Follow a reply

While Codex works, Chat shows the current status and up to three lines of the latest progress update. Expand the status to read all the updates in order. Collapse it to follow the latest one.

When the answer starts, the updates fold into **Activity**. Space asks Codex to include links to saved work and important limitations in the answer. For example, open a saved travel guide from the answer and expand **Activity** to check which sources Codex looked for. A direct reply can appear without an activity row.

Only messages Codex marks as progress updates can fold. Questions and [change cards](history.md#applying-and-undoing-edits) stay visible. If work stops mid-reply, you can still read the text received so far and review completed changes.

## Record a decision

Open your trip plan and choose **Pin current note** in Chat. Ask “Record our transport decisions in this note and include the reasons.” The pin stays with the conversation as you browse other materials. Click the pinned name to return or **Unpin note** to clear it.

You can also ask to save part of a reply as a note. Name the destination when it matters. A note keeps the conclusions you selected. A [saved view](views.md) shows current results each time you open it. Codex can make edits during the discussion, including changes you did not explicitly request. Review them in the [change card](history.md#applying-and-undoing-edits).

## One-off requests

Enter a request in **Search Space** and select **Ask Codex**. **Connect and ask** connects and sends the request in one step. A short reply appears above the local results. Try “Find my Kyoto plan and open it in another tab.”

A one-off request leaves no conversation in **Chats**. Changes to saved files still appear in a notification and in **Change history**. Reopen **Search Space** to answer a pending question or stop the assignment.

If Space cannot accept your request because a model is unavailable, you can close the overlay, correct the choice in **Settings** and reopen **Search Space** to send the same draft. The unsent text lasts until you edit it or reload the page. If the last accepted one-off request failed, the same browser tab can show **Retry** after a reload. **Dismiss** hides that failure.

## Long-running assignments

Each request starts an assignment. A clarification belongs to that same assignment. Space keeps [unfinished work](workspace.md#inside-the-workspace-folder) in the workspace and records completion in Git so the results survive a restart. You can work in a different conversation while one is busy. Drafts and scroll positions stay with their conversations during the browser session.

- Hiding Chat or closing the browser lets accepted file work continue while the VM and service run. Window commands need the original browser and, for Chat, the original conversation visible.
- The **Chat** and **Search Space** indicators show progress and let you know when Codex is waiting for an answer. When Chat is open, look for the indicator on **Chat history** for work in other conversations.
- **Stop Codex** ends the attempt’s access to the workspace and private script files. Saved changes stay available for review and undo. Already cleared temporary inputs stay deleted.
- After an interruption or service restart, check the results, reconnect and choose **Retry**. Space gives the new attempt the completed operations and their undo states. Incoming progress is local to this workspace copy. Each attempt starts with empty script storage and can rebuild missing results.

## Chat history

Select the title and chevron at the top of Chat to see recent conversations with previews and dates. Unsent new chats appear as **Draft** until you send them or reload the page. The title reads **Chat** until the conversation has a name. Choose a conversation to continue or use the back arrow to return to the current chat. The square with a pencil starts a **New chat** from either screen.

**Search chats** opens [Search Space](search.md) with **Chats** selected. **Copy message link** gives you a link to paste into a note. Opening a search result or message link reveals the original message, including an update inside **Activity**, even after you move the workspace.

Space saves conversations and quotations as Markdown in `.space/chats/` and commits them locally. Anyone with access to a copy of that Git history can read them. Keep secrets out of messages. If you want a preference to apply across conversations, record it in [workspace instructions](skills.md#customize-a-workspace).

[Space overview](README.md) · [Working with sources](knowledge.md) · [Review and undo](history.md)
