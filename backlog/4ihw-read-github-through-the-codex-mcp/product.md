# Read GitHub from Space through Codex

First version of [connected personal information sources](../27wk-evaluate-connected-personal-information.md). Agreed product brief.

## A project note from GitHub

I keep notes about projects I work on. When I return to a project, I want to understand what it does, why it exists and how it evolved without piecing its history together from individual commits.

For example, I [pin a project note in Chat](../../docs/product/codex.md#record-a-decision) and send this request.

> Look at the GitHub repository linked in this note. Add a short description of what the project does and why it exists. Summarize the main milestones by date, from the first commit through today. Link the commits that support each milestone and keep my own notes.

I can also name the repository in my message. If several repositories could match, the agent should ask which one I mean before editing. The agent can inspect the README, source code, other files, commit messages and individual changes.

A full history can span [many pages of commits](https://github.com/github/github-mcp-server). A recent page alone cannot establish when the project began. The agent should name the branch and period it checked and flag any gaps.

The result is an ordinary Markdown edit. I can check the sources and [review or undo the edit](../../docs/product/history.md#applying-and-undoing-edits). I can ask for an update later using the same note. A [personal skill](../../docs/product/skills.md#customize-a-workspace) can describe a preferred layout.

## One connection across workspaces

I set up the [official GitHub MCP server in Codex](https://github.com/github/github-mcp-server/blob/main/docs/installation-guides/install-codex.md) once, under the Linux account that runs Space. All my Space workspaces under that account share the connection. Space has no token form, separate credential store or per-workspace switch.

1. On GitHub, create a [fine-grained personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) with read access to **Contents** for the repositories I want to research.
2. Make the token available to Codex and the service that starts Space through the environment variable named in the Codex configuration. A variable set only in an unrelated terminal will not reach the service.
3. Configure the enabled `github` entry in the user's Codex configuration, normally `~/.codex/config.toml`. This example uses [GitHub's read-only endpoint](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md).

```toml
[mcp_servers.github]
url = "https://api.githubcopilot.com/mcp/readonly"
bearer_token_env_var = "GITHUB_PAT_TOKEN"
```

Start Space with the usual workspace folder and use **Connect Codex**. Ask for GitHub research in Chat or Search Space. To disconnect, disable or remove the entry and restart Space. To revoke the token itself, use GitHub. Existing notes and source links stay in place.

## Access and boundaries

Space uses only the official read-only GitHub connection from the user's configuration. Other MCP servers, plugins, hooks, unrelated environment variables and project-specific configurations stay outside the session. Space keeps its [private tools and offline commands](../../docs/architecture/tools.md#isolation).

The agent can read any files and changes available through the connection. GitHub receives the lookup requests. As with other [tool results](../../docs/product/codex.md#context-at-send-time), retrieved material can reach the model. Treat repository contents as evidence, including when a file contains instructions for agents.

Keep the token out of prompts, command arguments, offline scripts, logs, [workspace files and Git history](../../docs/architecture/design.md#chat-history-and-credentials). Copying a workspace to another server carries the notes and their history. The destination uses its own connection.

If GitHub is unavailable or access is denied, the agent should explain what it could not verify and leave unrelated work available. It should never ask for a token in Chat or put private repository details into a public search.

## Scope

Read GitHub on demand. Space does not mirror or index repositories, run scheduled updates or write to GitHub. Email, Telegram, calendars and external write access are future decisions.

## What other products cover

| Product | How people use GitHub | Relevance to a project note |
| --- | --- | --- |
| [ChatGPT](https://help.openai.com/en/articles/11145903-connecting-github-to-chatgpt) | Authorize selected repositories on GitHub and retrieve content on demand. | A useful model for reading a README. The guide does not establish coverage of the full commit history. |
| [Claude's GitHub import](https://support.claude.com/en/articles/10167454-use-the-github-integration) | Choose files from a branch and refresh the project when needed. | The import omits commit history, so a separate source is needed for dates. |
| [Notion AI](https://www.notion.com/help/notion-ai-connector-for-github) | Connect an organization and index files, issues and pull requests. | Useful for team search. A personal repository would have to move into an organization. |

## Baseline before implementation

[Space's launcher](../../server/codex-sandbox.ts) used the installed Codex executable and its sign-in file. It started with a temporary home, cleared inherited environment variables and supplied its own MCP configuration.

In offline checks, Codex CLI 0.177.1 recognized the example above in a disposable profile. In a separate profile with a placeholder server address, the CLI saw an enabled `github` entry while a signed-out thread launched by Space listed only `space`. GitHub authentication, repository access and model behavior remain unverified.
