# A personal workflow in Space

Product brief for the first version of Space.

## First-version scope

Space is in testing. The application, documentation, instructions, skills and tests target one design. Migration and backward compatibility with earlier test builds are out of scope.

Test first use in a fresh workspace and in a folder that already contains ordinary notes and documents. Opening either folder preserves the owner's material. After implementation, the disposable test workspace can be recreated for verification.

## What Space provides

Space supplies the tools and guidance needed to work with notes, files, tasks, conversations and views. Each workspace owner decides how to organize their material. A new workspace starts without a prescribed folder tree, note format, inbox routine or knowledge management method. Examples in the documentation stay outside the agent's default context.

## One source for agent behavior

The [core instructions](../../guidance/instructions.md) in the Space installation are the single source for the behavior Space asks of the agent. A developer can read that file to understand how the agent handles a request, a retry, an uncertain destination or a request to remember a workflow.

| Source | Responsibility |
| --- | --- |
| `guidance/instructions.md` in the installation | Common behavior, including the differences between Chat, Search Space and Retry. Space supplies it on every attempt. |
| `.space/instructions.md` in the workspace | Optional preferences that apply across this workspace. They supplement the core. |
| `.space/skills/<name>/SKILL.md` in the workspace | Owner-defined procedures for recurring activities. The agent reads the relevant ones when needed. |
| Space code and tool schemas | Assemble current context, describe available operations and arguments, check permissions and execute actions. |

The core stays in the installation. An empty or missing personal instructions file leaves the full core in effect. The workspace holds only the guidance the owner writes or agrees to save.

## First use

The start page offers **New note** and **Open note**. The owner can write immediately, work offline or ask for help whenever needed. Opening a workspace alone starts no model work.

1. The owner opens [Chat](../../docs/product/codex.md), connects Codex if needed and describes the workflow in their own words. The message follows the ordinary Chat path.
2. The agent asks what the owner wants to do first and how they work today. In an empty folder, start with a concrete example. In an existing folder, build on the organization and examples the owner identifies.
3. The agent proposes only what the first workflow needs. The owner can change the proposal, accept part of it or leave the discussion without applying it.
4. The agent applies the agreed changes and links to the result in Chat. The owner can review and undo changes through [Change history](../../docs/product/history.md#applying-and-undoing-edits).

For example, someone already keeps meeting notes beside each project. They want new meeting notes to end with decisions and open tasks. A single meeting skill can capture this process while preserving the existing folders.

## How a workspace evolves

Owners can write their own instructions and skills or ask the agent to help create and revise them. The agent interprets the user's intent in context. Space needs no list of trigger phrases or repetition counter.

| What the owner wants | Where it belongs |
| --- | --- |
| “Put today's meeting notes in the travel folder just this once.” | The current request |
| “Always use YYYY-MM-DD in filenames.” | A workspace preference in `.space/instructions.md` |
| “Save this process for future meeting transcripts. Extract decisions and open tasks.” | A reusable procedure in `.space/skills/meeting-notes/SKILL.md` |

The core tells the agent to treat an ordinary request as a one-time instruction. An explicit request to remember a preference or process is enough to save it. If the agent notices a pattern, it may offer to save it. It must wait for agreement before acting on its own suggestion. This is guidance for the agent. Personal guidance files use the same editing and review controls as other Markdown files.

The agent checks existing guidance first, updates the relevant rule in place and links to the changed file. For example, “From now on, include the owner of each task” revises the existing meeting skill. “Skip owners for this meeting” leaves it intact. The owner can inspect, edit or undo the change.

## What reaches the agent

Keep the common guidance small. A developer should be able to trace what Space supplied for a request, including the source of each instruction and what the agent loaded later.

- **At the start**, supply the core, any workspace preferences, a short list of available skills and the request with its relevant [context](../../docs/product/codex.md#context-at-send-time). Code supplies the mode and retry state as data. The core asks for a self-contained answer with links and limitations in Chat and a brief answer in Search Space.
- **During work**, fetch the relevant skill text, tool details, source materials or view SDK reference as needed. A simple note lookup should not bring in the full procedure for sorting receipts or authoring a view.
- **On Retry**, use current guidance, the original request and the recorded outcomes of earlier operations. Preserve completed work and respect subsequent undo decisions.

Space enforces [the existing guarantees for edits](../../docs/architecture/design.md#invariants-for-changes), including revision checks, history, undo and user confirmation for deletion. Personal guidance cannot grant tool permissions.
