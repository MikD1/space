# Model and reasoning choices in Space

Choose a Codex model and reasoning effort for conversations and one-off requests. For example, use a higher effort to review a project plan in Chat and a lower effort to find a note in Search Space.

The [interactive sketch](mockup.html) uses example models. **One button** is the chosen layout. The [preview](preview.png) shows both menus open for comparison.

## Settings

Open **Settings** with the gear beside the workspace name at the bottom of **Files**. The gear replaces the folder visibility button. **Show .space folder** moves into the pop-up and stays available as a command in Search Space. It affects only the current window and works with Codex disconnected.

Choose a model and reasoning effort independently for each mode.

| Setting | Where it applies |
| --- | --- |
| Chat | The default for conversations in the right panel |
| Search Space | Every one-off request sent through **Ask Codex** or **Connect and ask** |

Each mode follows the Codex defaults until you choose a model or effort for it. Connect Codex to see its current list. Choosing a model selects its recommended effort and offers the levels that model supports. Changing only the effort saves it together with the displayed model.

Space saves these two choices in the workspace alongside folder icons in `.space/settings.json`. A copy or Git clone carries the choices. The catalog and account credentials stay outside the workspace.

## Chat

One button under the message field shows the model and effort together, for example **GPT-6.3-Astra · Medium**. Open it to change either value or return to the Chat defaults.

New conversations and existing conversations without their own selection follow the current Chat defaults. For example, changing the general effort from **Medium** to **High** applies to the next message in every such conversation.

Changing the model or reasoning effort in the right panel sets both values for that conversation. A new chat keeps this choice in its draft until the first send. Space saves the pair in the conversation header in `.space/chats/<id>.md`. Reopening it from history restores the selection. Later edits to the Chat defaults leave this selection in place. Other conversations and Search Space keep their own settings.

Choose **Use Chat defaults** to remove the conversation's selection and return to the general Chat settings. The messages stay in place.

## Search Space

The overlay always uses its own settings. There is no model or effort picker in the overlay. Typing a local search continues to work without Codex.

## Send and retry

Each attempt uses the model and effort selected when it starts. A change during a run leaves that attempt alone, including answers to clarification questions.

If a saved model or effort is unavailable, show what needs replacing and preserve the request. Correct the choice in Settings or in the conversation. Space never silently substitutes another pair.

**Retry** starts a new attempt on the same assignment with the current settings for that conversation or Search Space. For example, after a model becomes unavailable, select a different model and retry without repeating completed edits.
