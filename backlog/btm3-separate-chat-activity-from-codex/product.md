# Compact replies in Space Chat

Agreed behavior for the [Chat panel](../../docs/product/codex.md). Someone following a request can see what Codex is doing. Someone returning to the conversation can find the answer immediately and open the updates if needed.

## Following a request

The [chat sketch](mockup.html#working) uses a request to create a note about ten cities.

1. Show the current status. When Codex posts a progress update, show up to three lines of its text below the status. Each new update replaces the preview. Keep **Stop Codex** available.
2. Expand the status to read all progress updates in order. The full messages take the preview's place. Collapse them to return to the latest update.
3. When [the answer starts](mockup.html#writing), remove the preview and fold the updates into **Activity**. Stream the answer below it without a line limit. In the example, Codex mentions that it could not verify current rankings in both the progress update and the answer.

## Reading a completed reply

The [completed request](mockup.html#done) keeps its updates, answer and changes together.

- If Codex posted progress updates, show one collapsed row above the answer, such as **Activity · 3 updates**. Opening it reveals the original updates as separate messages in order. An **Answer** heading separates them from the reply while the row is open.
- A [direct reply](mockup.html#simple) without updates needs no activity row or extra heading. Reopening the conversation starts with activity collapsed.
- Keep the [change card](../../docs/product/history.md#applying-and-undoing-edits) outside the fold. Reviewing or undoing an edit never requires expanding activity.

## Keeping important messages visible

- Activity contains progress comments that Codex shared with the user. Keep answer text and messages with an unknown purpose visible. Leave older conversations readable as saved.
- Keep [questions](mockup.html#ask), user replies and confirmation requests outside activity. Group updates on either side of an exchange separately to preserve the order of the conversation. The sketch uses sample choices to demonstrate a reply.
- On [interruption](mockup.html#stop), show the interruption, any partial answer, **Retry** and any completed changes. A progress update alone cannot stand in for an answer.
- Opening a search match or message link inside activity reveals the target. Routine conversation previews should favor the answer.

This draft covers the Chat panel. The [one-off search overlay](../../docs/product/search.md), editing permissions and undo rules stay as they are.
