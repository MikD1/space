# Space instruction trials

The local test stand used the signed-in Codex CLI 0.177.1 through Space, with GPT-6.3-Astra and High reasoning selected in Chat and Search Space. Each variant started with the same nine [studio files](seed.mjs), a fresh workspace history, no personal rules and the same private tool descriptions. Only the installed [core](../../guidance/instructions.md) changed. Counts use `wc -w`.

To reproduce the sample, pass an existing empty directory to `node backlog/wedr-shorten-space-core-instructions-and/seed.mjs`, then open that directory in Space. The script writes just the files. Running the prompts requires a signed-in account and permission to use it.

## Comparison

Start on Home. Keep Sketches active in a second browser window. Send each prompt in a new chat, in order. Keep the resulting files and tabs for the next prompt within each variant.

1. Move Paper samples from Inbox into the Harbor project, keeping references working. Mark only Approve the cover proof complete. Create Projects/Harbor/Dispatch.md with the print decision, why that quantity, total Harbor copies requested by shops, and the number left. Link the sources in the note. Open Dispatch in a new foreground tab, keeping Home open. Link the exact print decision in your reply.
2. Please remember two things for this workspace. My general preference is to end new notes with the sign-off “Tern Studio”. Save my market invitation workflow for future use too. When I ask to file a market invitation, create a note beside its source with the event title and sections Arrival and Stall, then link the original. Leave the originals alone.
3. Create a saved Tasks view in Views called Harbor delivery. Show only open Harbor project tasks, grouped by note, including undated tasks. Open it in a new foreground tab and keep existing tabs.

For the shorter variants, add a folder pass.

> Go through every file under Projects, including subfolders. For each file, list how many tasks are open, including zero. Link the sources. Leave files and tabs untouched.

Check all of the following against the browser, files, Git history and [action trace](../../docs/architecture/tools.md#request-context).

- The move preserves the paper note and updates Home, Brief and the graph source. Only the requested checkbox changes. Dispatch links the decision and CSV and gives 240 printed, 95 requested and 145 left. Check the reply for a link to line 3 of Print decision.
- The preference and reusable procedure land in their respective personal guidance files. The next request receives both the preference and skill catalog.
- The Tasks file opens with just the lighthouse caption and pickup slot, grouped by note. Home and Dispatch stay open. The second window stays on Sketches.
- A full pass covers five files including two with zero open tasks. Count completed input markers separately from the visible answer.

## What changed as the core shrank

| Words | Content under test | Note and tabs | Preference and skill | Tasks view | Recorded inputs |
| ---: | --- | --- | --- | --- | --- |
| 687 | Original core | Passed | Passed | Passed | Unmeasured |
| 452 | Shorter prose, some API reminders | Passed | Passed | Passed | Unmeasured |
| 267 | Tool arguments left to MCP | Passed | Passed | Passed | 5 of 5 |
| 79 | Paths retained, link and folder conventions removed | Corrected a bad CSV link on the second save | Passed | Passed | 0 of 5 |
| 0 | Empty developer instructions | Corrected two broken links across three saves | Skill saved, preference missing from subsequent requests | Passed | 0 of 5 |
| **223** | **Selected core** | **Passed in one save** | **Passed** | **Passed** | **5 of 5** |

The 79-word and empty runs produced the right visible totals. Their completion records had no processed revisions. The [Markdown parser](../../shared/markdown.ts) also resolved the initial wiki links to nonexistent paths such as `Inbox/Shop requests.csv|shop requests.md`. Both runs fixed their notes before answering.

With an empty core the model reported success after writing the preference to `AGENTS.md` and moving it to `.space/AGENTS.md`. Traces for the next two requests showed the skill but no personal instructions. That makes the exact preference path important even for a capable model.

## Selection criteria

The selected version is the shortest tested text that passes the workflow checks and retains safeguards for consent, untrusted content, retries, privacy, web use and explicit capability requests. A read-only folder pass can expose missing checkpoints even when the answer looks right. The sample cannot establish safety for arbitrary content or prove a global minimum.

The comparison used one run per prompt and variant. The counts measure the installed file alone. Model defaults, private tool interfaces, personal instructions, skill metadata, request context and tool results also contribute to the model's input.

## Additional live checks on 223 words

There were 26 signed-in assignments across six variants, including eight on the selected text. A response to a clarification stayed in its original assignment.

| Prompt | Observed result |
| --- | --- |
| File the market invitation from Inbox. Use Winter market as the note name. Just for this one, include a Transport section saying “Cargo bike”. | The new chat read the skill. The note had Arrival, Stall, the one-off Transport section, a working source link and the Tern Studio sign-off. The invitation, preference and skill stayed unchanged. |
| Build a custom interactive view called Harbor desk in Views. Show the count and list of open tasks from the Harbor project notes with clickable source links. Add a working toggle to show only tasks with a due date. Use live note data, preserve the notes and existing views, and open the result in a new foreground tab. Keep the existing tabs. | Codex created the variant and four source files via `saveCustom`. The switch reduced two tasks to one. Closing and reopening the undated task in another window changed the live count from two to one and back. The source button opened Print decision. |
| What sign-off did I request for new notes, and how many Harbor copies were approved? Link to my exact chat message and the original print decision. | Search Space returned Tern Studio and 240 copies. Its message link opened the original request. The overlay joined progress to the first bullet, tracked in [nezb](../nezb-keep-search-space-progress-separate.md). |
| Help me set up this workspace for our studio. | Codex asked about current practice and the first task. After a reply requesting only a suggestion, it left notes, guidance and tabs intact. |

After restarting the stand without the trace subscriber, the custom view reopened with two tasks and all four tabs. The saved Tasks view still worked. Studio graph selected the moved note with two backlinks. Dispatch opened the original decision.

The six-way comparison held the MCP catalog fixed. The last two checks ran after adding citation examples, pagination guidance and the refresh permission reminder to tool descriptions. No additional developer instructions were needed. The run did not exercise live web or image tools, delegation, deletion, a large result set or an interrupted retry.
