# Space visual audit

[Task gjaa](../gjaa-align-space-with-the-v1-visual-reference.md) · [Prototype](../../docs/product/mockup.html) · [How to repeat the comparison](#how-to-repeat-the-comparison)

## Verification after the fixes

The desktop checkmark stays visible after the pointer leaves the task. Chromium drew both Latin and Cyrillic glyphs with bundled Inter. The two example tabs and their close buttons fit together on a 390 px phone.

| Audit items | Verified in Space | V1 details retained |
| --- | --- | --- |
| 1–2 | The anchored 254 px picker has a blue 36 × 32 submit button. Mouse, keyboard and emulated touch worked in notes and Tasks. | Cancel and Escape dismiss the dialog. |
| 3–10 | The nested label begins at x = 76. The Files footer is 51 px high. The path emphasizes the current title. Focus outlines and divider hover use the reference colors. | History and the `.space` switch stay available. The plus opens the local note picker. |
| 11–15 | Inline name controls, icon menus and both 406 px dialogs use the new spacing and actions. | All 40 icons remain available. Long destination lists start collapsed. The delete dialog identifies the full path and references. Save view retains the actual defaults. |
| 16–22 | Notes use 34, 23 and 21 px headings, 38 px checklist rows and 24 px date chips. “Choose a faucet” occupies 62.75 px in Tasks. Postponing it shows a 390 px undo bar. | Grouping, direct date editing, saved filters and recovery remain available. |
| 23–26 | Search starts at y = 108 on desktop. The query field is 36 px high. The two suggestion lists use 60.5 px rows for the example notes. | Long paths can wrap. The source of a quotation includes the folder for duplicate names. Search keeps the matching text visible in long messages. |
| 27–32 | Chat is 427 px wide at 1280 px. The composer has a 30 px Send button. The expanded change card shows counts and paths. Change history uses an 894 px column with day labels. | Connection disclosure, message links, assignment state, accurate paths, version comparison and undo remain available. Dates require recorded activity. |
| 33–37 | On a [short desktop](short-fixed.png) content starts at y = 106. On a [tablet](tablet-fixed.png) the document beside Chat is 580 px wide. Phone Chat fills the window and Search starts at 5% of its height. | Keyboard focus stays inside a floating panel and returns to the document on dismissal. |

## Original findings

The measurements below describe the original build and the prototype in CSS pixels at 1280 × 900 unless marked otherwise. Expand a comparison to see the original, updated build and reference. Open an image for full size.

## Calendar

| Area | Space | Prototype |
| --- | --- | --- |
| 1. Apply date | The checkmark button disappears when the pointer leaves the task. Its opacity stays at 0 even when hovered or focused. | A white checkmark on a blue 36 × 32 button remains visible beside the date. |
| 2. Picker | Centered 250 px modal, 14 px plain options, no selected day treatment. | 254 px popover beside the date, 13 px labels, 35 px rows, icons, calendar dates and a tinted current choice. |

To reproduce, click **Today** in a note or the Tasks list and move the pointer into the picker. In [editor.css](../../client/editor.css), the hover rule for `.task-line:not(:hover,:focus-within) .calendar :is(.empty-date,.square)` reaches the nested submit button in [DateControls](../../client/editor.tsx). The button remained visible with touch emulation. Limit the idle styling to the intended row controls. Preserve Cancel and keyboard dismissal.

<details>
<summary>Compare screenshots · Date picker in a note</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Date picker in a note in Space](date-app.png)](date-app.png) | [![Date picker in a note in the updated app](date-fixed.png)](date-fixed.png) | [![Date picker in a note in the prototype](date-ref.png)](date-ref.png) |

</details>

## Typography, Files and navigation

| Area | Space | Prototype |
| --- | --- | --- |
| 3. UI typeface | Chromium rendered Liberation Sans, including its bold face. [The theme](../../sdk/theme.css) names Inter but the bundle ships no font. | Embedded variable Inter at weights 100–900 for Latin and Cyrillic. The same Kyoto paragraph wraps one word earlier. |
| 4. Files header and footer | Gray title without a glyph. Root note uses a document with a plus. Footer height 59. | Blue folder beside a darker `#343947` title. Plain plus for a note. Footer height 51. |
| 5. Tree indentation | 14 px labels, 10 px side padding, 14 px per level, no guide. First nested label starts at x = 58. | 13 px labels, 7 px side padding, stepped indentation and a `#dfe3eb` guide. First nested label starts at x = 76. |
| 6. File states | Inactive file glyphs inherit `#3e4656`. Selected note uses weight 400 and `#405bcc`. | Muted `#7a8497` glyphs. Selected note uses weight 540 and `#354fad`, with a blue glyph. Both use `#e7edff` behind the selection. |
| 7. Icon sizes and shapes | Most Lucide glyphs are 17 px. Tasks uses a list, Chat an empty bubble, and panel controls include arrows. | Tree, tab and Chat glyphs are 16 px. Search and panel controls are 18 px. Tasks uses a checked box, Chat a lined bubble. |
| 8. Tabs | With two tabs, 212 px maximum width, 12 px left inset and 8 px gap before close. Inactive label weight 500. No trailing plus. | 184 px maximum, 14 px inset, 10 px gap and weight 520. Plus follows the last tab. |
| 9. Path and arrows | One gray path including `.md`, weight 400. Arrow buttons 30 px, disabled color `#969eb0`. | Muted folder, spaced separator and dark current title at weight 510. Buttons 28 px, disabled color `#b7bec9`. |
| 10. Interaction states | Default focus outline sits 2 px inside controls. Panel divider uses a translucent 7 px strip on hover. | Default outline sits 3 px outside with local exceptions. The 1 px divider turns `#657fdb` with a 1 px outline. |

The arrow glyphs (17 px), mode glyph (18 px), default stroke (1.75), desktop toolbar (54 px), navigation row (40 px) and tree row (33 px) already agree. Keep the v1 History shortcut and access to `.space`. Review the trailing plus as a placement difference. Adding a new tab workflow would be a separate product decision.

<details>
<summary>Compare screenshots · Trip to Kyoto in reading mode</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Trip to Kyoto in reading mode in Space](note-app.png)](note-app.png) | [![Trip to Kyoto in reading mode in the updated app](note-fixed.png)](note-fixed.png) | [![Trip to Kyoto in reading mode in the prototype](note-ref.png)](note-ref.png) |

</details>

## Files and dialogs

| Area | Space | Prototype |
| --- | --- | --- |
| 11. New note field | Inset text input with a blue focus outline. | File icon, field, check and cancel in a single rounded control with a light focus ring. |
| 12. Note menu | 13 px text, 30 px rows, radius 9. Mostly bare labels. Move opens another list. | 14 px text, 39 px rows, radius 12. Leading glyphs, shortcut hints, inline destinations and a divided danger action. |
| 13. Folder icon picker | Six columns of 17 px glyphs with Use default at the top. | Five columns of 19 px glyphs, a folder title, a selected state and a separate default row below. Keep the larger v1 icon set. |
| 14. Save view | Width 400, radius 12, 19 px heading with 28 px top margin. Plain summary below the fields and text-only Save. | Width 406, radius 15, 21 px heading and 22 px top inset. Tinted summary above fields, close icon and filled blue action. |
| 15. Delete note | Width 540, radius 12, 17 px generic heading, bullet list and red text button. | Width 406, radius 15, 20 px heading naming the target, file icons in a shaded list, white text on `#bc3d35`. |

See [Files](../../client/files.tsx), [window styles](../../client/style.css), [task styles](../../client/tasks.css) and the [deletion preview](../../client/assignment.tsx). Show keyboard hints only for supported actions. Retain the full deletion impact and explicit confirmation.

<details>
<summary>Compare screenshots · Actions for Measurements</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Actions for Measurements in Space](menu-app.png)](menu-app.png) | [![Actions for Measurements in the updated app](menu-fixed.png)](menu-fixed.png) | [![Actions for Measurements in the prototype](menu-ref.png)](menu-ref.png) |

</details>

<details>
<summary>Compare screenshots · Folder icon picker</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Folder icon picker in Space](icons-app.png)](icons-app.png) | [![Folder icon picker in the updated app](icons-fixed.png)](icons-fixed.png) | [![Folder icon picker in the prototype](icons-ref.png)](icons-ref.png) |

</details>

<details>
<summary>Compare screenshots · Save view</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Save view in Space](save-app.png)](save-app.png) | [![Save view in the updated app](save-fixed.png)](save-fixed.png) | [![Save view in the prototype](save-ref.png)](save-ref.png) |

</details>

<details>
<summary>Compare screenshots · Delete Apartment</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Delete Apartment in Space](delete-app.png)](delete-app.png) | [![Delete Apartment in the updated app](delete-fixed.png)](delete-fixed.png) | [![Delete Apartment in the prototype](delete-ref.png)](delete-ref.png) |

</details>

## Notes and Tasks

| Area | Space | Prototype |
| --- | --- | --- |
| 16. Reading hierarchy | H1/H2/H3 sizes 32/22/20. Gaps below H1 and H3 are 14 and 10. | Sizes 34/23/21. Both gaps are 9. H1 and H3 weights already match at 690 and 660. |
| 17. Note checklist | 33.6 px rows, 10 px text gap, `#464c59` text. Hover leaves the row transparent. Date chips are 25 px high. | 38 px rows, 12 px gap, `#20232c` text and `#f7f8fb` hover. Date chips are 24 px high. |
| 18. Checkboxes | Native 17 px checkboxes in both notes and Tasks. | 18 px custom boxes, radius 5, `#939ba9` edge and `#6075cc` checked fill with a white tick. |
| 19. Tasks header | “Tasks” at 32 px with Save view alongside. Four native selects below. | “Today” at 34 px doubles as the period selector. Count badge, date at right, compact source and status controls below. Save view sits in navigation. Keep grouping available. |
| 20. Group titles | 19 px, weight 660, folder suffix, no horizontal rule. | 15 px, weight 610, muted `#555e70` and a thin rule continuing to the right. |
| 21. Task rows | 35.6 px for “Choose a faucet”. Section follows inline in 13 px gray. A Today chip repeats on each row. Postpone uses a clock and appears on hover or focus. | 62.75 px with a 12.5 px section on a second line. Today shows a persistent calendar-arrow action at right. Row hover fills with `#eff2f8`. |
| 22. Undo notification | White, content-sized, 14 px path label and blue action, 20 px from the bottom. | Dark `#262e40`, 390 px wide, 13 px white result and `#c3d3ff` action, 18 px from the bottom. |

The regular reading paragraph already matches at 16 px, 1.6 line height and `#464c59`. Both desktop columns use a 940 px maximum, 28 px top inset and 7% sides. Retain due-date editing and all [v1 filters](../../docs/product/README.md#built-in-tasks-view) when aligning [Tasks](../../client/tasks.tsx).

<details>
<summary>Compare screenshots · Today in Projects</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Today in Projects in Space](tasks-app.png)](tasks-app.png) | [![Today in Projects in the updated app](tasks-fixed.png)](tasks-fixed.png) | [![Today in Projects in the prototype](tasks-ref.png)](tasks-ref.png) |

</details>

<details>
<summary>Compare screenshots · Postpone Choose a faucet</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Postpone Choose a faucet in Space](undo-app.png)](undo-app.png) | [![Postpone Choose a faucet in the updated app](undo-fixed.png)](undo-fixed.png) | [![Postpone Choose a faucet in the prototype](undo-ref.png)](undo-ref.png) |

</details>

## Search and suggestions

| Area | Space | Prototype |
| --- | --- | --- |
| 23. Search panel | 648 px wide, top 96, radius 15, 2 px backdrop blur. Query height 29. | 646 px wide, top 108, radius 16, 1.5 px blur. Query height 36. |
| 24. Results | Active filter `#405bcc` on `#edf1ff`. Unselected icons inherit dark ink. Yellow `#ffe5a0` marks appear in excerpts. | Active filter `#3553c0` on `#e9eeff`. Muted `#788399` icons and `#ffeaab` matches in titles and excerpts. |
| 25. Suggestions | Compact rows for link completion (about 19 px) and mentions (31 px). Folder and name share a line. | Both use 60.5 px rows with icons, folder on the right, a second-line preview, heading and keyboard hints. |
| 26. Selected passage | Quote icon and full path on `#edf1ff` with a `#8a9deb` left edge. | “Selection from” and a short note name on `#f5f7fc` with a `#8a9ae3` edge. |

Compare [search](../../client/search.css), [mentions](../../client/prompt.tsx) and [editor suggestions](../../client/editor.css). Preserve the distinction between duplicate names and the ability to identify the full source.

<details>
<summary>Compare screenshots · Search for Kyoto in Notes</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Search for Kyoto in Notes in Space](notes-search-app.png)](notes-search-app.png) | [![Search for Kyoto in Notes in the updated app](notes-search-fixed.png)](notes-search-fixed.png) | [![Search for Kyoto in Notes in the prototype](notes-search-ref.png)](notes-search-ref.png) |

</details>

<details>
<summary>Compare screenshots · Markdown link suggestions</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Markdown link suggestions in Space](links-app.png)](links-app.png) | [![Markdown link suggestions in the updated app](links-fixed.png)](links-fixed.png) | [![Markdown link suggestions in the prototype](links-ref.png)](links-ref.png) |

</details>

<details>
<summary>Compare screenshots · Note mentions in Search Space</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Note mentions in Search Space in Space](suggestions-app.png)](suggestions-app.png) | [![Note mentions in Search Space in the updated app](suggestions-fixed.png)](suggestions-fixed.png) | [![Note mentions in Search Space in the prototype](suggestions-ref.png)](suggestions-ref.png) |

</details>

## Chat and history

| Area | Space | Prototype |
| --- | --- | --- |
| 27. Disconnected Chat | Intro near the top with a bare 26 px bubble and 18 px heading. Disclosure and connect button sit at the bottom. | One centered block with a 52 px tinted icon tile, 20 px heading and 37 px button. Preserve the actual disclosure. |
| 28. Conversation | Plain heading, transparent 13 px pin row. Full-width user block in `#eef1f8`, radius 10, with a sender and link control. | Blue heading icon, connection indicator, tinted 12 px pin row. Right-aligned `#e9eeff` bubble up to 92% wide with a tighter lower-right corner. |
| 29. Composer | 11 px side margins, 12 px bottom margin, radius 12 and a rectangular Send button with text. | 15 px side and bottom margins, radius 13, focus halo and a circular 30 px upward arrow. |
| 30. Chat history | 13 px single-line titles under Search chats. | Section heading, 14 px titles, dates and muted two-line previews. |
| 31. Change card | Radius 9, plain total, paths and timestamps. Expanded control still says View changes. | Radius 12, green status icon, title and counts, small file icons, secondary paths and Hide changes when open. |
| 32. Change history | 860 px column, 23 px heading with separate filter and flat rows. Diff backgrounds `#fff0ee` and `#e9f8ee`. | 894 px column, 34 px filter heading, day labels and indented detail with a guide. Diff backgrounds `#fdefed` and `#e8f6ef`. |

See [Chat](../../client/chat.css) and [history](../../client/history.css). Preserve message links, assignment state, undo, full file versions and comparisons. Use only real state and available metadata for labels and counts.

<details>
<summary>Compare screenshots · Before connecting</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Before connecting in Space](chat-app.png)](chat-app.png) | [![Before connecting in the updated app](chat-fixed.png)](chat-fixed.png) | [![Before connecting in the prototype](chat-ref.png)](chat-ref.png) |

</details>

<details>
<summary>Compare screenshots · Navigation in Space with Space Overview pinned</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Navigation in Space with Space Overview pinned in Space](thread-app.png)](thread-app.png) | [![Navigation in Space with Space Overview pinned in the updated app](thread-fixed.png)](thread-fixed.png) | [![Navigation in Space with Space Overview pinned in the prototype](thread-ref.png)](thread-ref.png) |

</details>

<details>
<summary>Compare screenshots · Five changes to the inbox and project notes</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Five changes to the inbox and project notes in Space](expanded-app.png)](expanded-app.png) | [![Five changes to the inbox and project notes in the updated app](expanded-fixed.png)](expanded-fixed.png) | [![Five changes to the inbox and project notes in the prototype](expanded-ref.png)](expanded-ref.png) |

</details>

<details>
<summary>Compare screenshots · Change history after postponing a task</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Change history after postponing a task in Space](changes-app.png)](changes-app.png) | [![Change history after postponing a task in the updated app](changes-fixed.png)](changes-fixed.png) | [![Change history after postponing a task in the prototype](changes-ref.png)](changes-ref.png) |

</details>

## Smaller windows

| Area | Space | Prototype |
| --- | --- | --- |
| 33. Panels | Chat is 384 px wide at 1280. Both panels switch to overlays at 800 px. With both open at 900 × 768 the document is 360 px wide. | Chat is 427 px wide at 1280. Files switches at 989 px and Chat at 770 px. At 900 × 768 Files starts hidden and the document beside Chat is 580 px wide. |
| 34. Short desktop | At 1280 × 720 the toolbar stays at 54 and the content starts at y = 122. | Toolbar shrinks to 48 and top padding to 18. Content starts at y = 106. |
| 35. Phone tabs | At 390 × 844 with panels closed, two tabs need 250 px in a 204 px strip. “Apartment” and its close button are clipped until scrolled. | The same tabs fit in 206 px. Tab labels shrink to 12 px, Chat shows only its icon and individual tabs have a 120 px cap. |
| 36. Phone content | Reading H1 is 27, editor text 15 and both top insets 20. Tasks filters occupy two lines. | Reading H1 is 29, editor text 14 and both insets 13. The period is the title, leaving a compact filter row. |
| 37. Phone overlays | Chat is 335 px wide. Search begins at y = 8 with an 18 px input. | Full-width Chat. Search begins at y = 42 with a 16 px input. |

<details>
<summary>Compare screenshots · Tasks and Apartment at 390 × 844</summary>

| Before | Updated | Prototype |
| --- | --- | --- |
| [![Tasks and Apartment at 390 × 844 in Space](phone-app.png)](phone-app.png) | [![Tasks and Apartment at 390 × 844 in the updated app](phone-fixed.png)](phone-fixed.png) | [![Tasks and Apartment at 390 × 844 in the prototype](phone-ref.png)](phone-ref.png) |

</details>

## How to repeat the comparison

1. Build commit `6aec36a` for the original screenshots, then build the task branch for the updated ones. Run the [local app](../../README.md#run-locally) with a disposable Notes folder and a deterministic driver. Compare with [mockup.html](../../docs/product/mockup.html) in the same browser. The captures used Playwright Chromium 160 on Linux, scale factor 1, English locale and a fixed browser date of December 22, 2026 in Europe/Moscow.
2. Match the inner window size. In the prototype only, hide `.comparison`, remove outer body and demo padding, make `.demo` full width and set `.window` to 100dvh without its frame. Apply these overrides in browser memory. Leave the reference file and all component styles intact.
3. Use the prototype’s Projects notes, including Trip to Kyoto, plus its Inbox and Personal folders. Open Tasks and Apartment in that order. Select Projects, Today, Open and grouping by note. Postpone “Choose a faucet”, compare the notification, then expand its history entry. Compare [Files](../../docs/product/mockup.html#note-tab), [icons](../../docs/product/mockup.html#icons), [new note](../../docs/product/mockup.html#new-note) and [delete confirmation](../../docs/product/mockup.html#delete-note). Cancel deletion.
4. Open Trip to Kyoto. Search Notes for “Kyoto”. Add Kyoto notes under both Personal and Projects for [links](../../docs/product/mockup.html#links) and [mentions](../../docs/product/mockup.html#mention). Compare [selection](../../docs/product/mockup.html#selection), [connection](../../docs/product/mockup.html#chat), [pinned conversation](../../docs/product/mockup.html#brainstorm), [chat history](../../docs/product/mockup.html#history) and [three moves plus two edits](../../docs/product/mockup.html#changes) using local sample data.
5. Wait for `document.fonts.ready`. Check rendered fonts with Chromium’s `CSS.getPlatformFontsForNode`, computed styles and element bounds. Repeat at 1280 × 720, 900 × 768 and 390 × 844. The screenshots show mouse input. Touch emulation separately checked the date control and Chat width.

The base palette matches, including ink, muted text, dividers, blue and selection wash. The color differences above occur where components use them. Ignore varying filenames, result order, history timestamps and demo-only content. The [v1 scope](../../docs/architecture/design.md#first-version-scope-and-constraints) takes precedence. Other browsers, installed font combinations, physical touch devices and a live Codex session were outside this check.
