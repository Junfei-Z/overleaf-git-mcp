# Overleaf Git MCP

> A model-agnostic MCP server for token-efficient reading, editing, and synchronization of Overleaf LaTeX projects through Git.

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white" alt="Node.js >= 18"></a>
  <a href="https://modelcontextprotocol.io/"><img src="https://img.shields.io/badge/MCP-Compatible-0A84FF" alt="MCP compatible"></a>
  <a href="https://developers.openai.com/codex/mcp"><img src="https://img.shields.io/badge/Codex-CLI%20%7C%20IDE-111111?logo=openai&logoColor=white" alt="Codex CLI and IDE"></a>
  <a href="https://claude.ai/"><img src="https://img.shields.io/badge/Claude-Code%20%7C%20Desktop-D97706?logo=anthropic&logoColor=white" alt="Claude Code and Desktop"></a>
  <a href="https://www.overleaf.com/"><img src="https://img.shields.io/badge/Overleaf-Git%20Bridge-47A141?logo=overleaf&logoColor=white" alt="Overleaf Git Bridge"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey" alt="macOS, Linux and Windows">
  <a href="https://github.com/Junfei-Z/overleaf-git-mcp/releases"><img src="https://img.shields.io/badge/version-1.2.0-blueviolet" alt="Version 1.2.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="MIT License"></a>
  <a href="https://github.com/Junfei-Z/overleaf-git-mcp/stargazers"><img src="https://img.shields.io/github/stars/Junfei-Z/overleaf-git-mcp?style=social" alt="GitHub stars"></a>
</p>

**Overleaf Git MCP** connects Codex, Claude Code, Claude Desktop, and other MCP clients that support local STDIO servers to your Overleaf projects.

It is built for real research-writing workflows, where LaTeX projects are large, most edits touch only a small part of a file, and repeatedly transferring entire files wastes context and tokens. The server provides targeted patching, sparse checkout, diff-based re-reading, section-aware access, and explicit Git push operations.

## Key capabilities

- Read project files and inspect LaTeX section structure.
- Apply targeted edits without rewriting complete files.
- Commit and push changes back to Overleaf through its Git bridge.
- Skip figures and other binary assets during synchronization.
- Return only changed content on repeated reads when smart diff mode is enabled.
- Manage multiple Overleaf projects from one local MCP server, with one shared Git token.
- Keep write operations local until an explicit `push_changes` call.
- Merge changes made on Overleaf with unpushed local edits, and flag real conflicts instead of overwriting either side.
- Run on macOS, Linux, and Windows.

---

## Why use this MCP server?

A thesis or long paper can easily have an `80–100 KB` `main.tex` file — roughly `35K` tokens. A naive agent workflow re-reads or rewrites that entire file even when only one sentence changes.

The examples below show the kind of efficiency gains this design targets:

| Scenario | Naive workflow | Overleaf Git MCP | Expected effect |
|:--|:--:|:--:|:--:|
| Read a 35K-token file twice | 70K tokens | First read + subsequent diff | About 50% less repeated content |
| Replace a 50-word sentence | Rewrite the full file | About 100–200 tokens with `patch_file` | More than 99% less generated text |
| Clone a figure-heavy project | Download all assets | Download supported text files only | Lower bandwidth and faster setup |
| Revisit the same file in one session | Return the full file each time | Return only detected changes | Stable context usage |

Actual savings depend on the project structure, client behavior, and the edit being requested.

---

## What is new in v1.2.0?

### Windows support

Earlier versions only worked on macOS and Linux: the server ran POSIX shell commands that Windows `cmd.exe` cannot execute. v1.2.0 runs on Windows too.

- Git is now run directly with an argument list, never through a shell, so the same code runs on every platform. The only requirement on Windows is [Git for Windows](https://git-scm.com/download/win) on `PATH`.
- The working copy is cloned with `core.autocrlf=false`, so files keep Overleaf's LF line endings and multi-line `patch_file` matches work.
- If Git has no `user.name` / `user.email` configured, commits are made under a neutral identity instead of failing.

### One Git token for all projects

Overleaf Git tokens belong to your account, not to a project. `projects.json` now takes a single top-level `gitToken` that every project shares, so adding a project only needs its project ID. A per-project `gitToken` is still honoured and takes precedence, so existing configuration files keep working.

`projects.json` is re-read on every tool call: add a project and use it immediately, with no restart.

### Smart diff that persists

Repeated `read_file` calls now really return only what changed. Previously the "last read" state was lost between tool calls, so every read returned the full file. The diff is taken against what the client last saw, whether the change came from Overleaf or from a local edit, and the server falls back to full content when the diff would be larger than the file.

Reading only a section, or patching a file that was never read in full, does not count as having read the file.

### Safe synchronization

Reads and pushes no longer fail when you have unpushed local edits and someone has changed the project on Overleaf in the meantime. See [Synchronization and conflicts](#synchronization-and-conflicts).

### Other fixes

- `list_files` without an extension lists every synchronized text file, as documented, and `status_summary` no longer misses files in subfolders.
- Git tokens are redacted from error messages returned to the MCP client.
- Clearer errors for an unknown project, a missing token, an unreadable `projects.json`, and an unreachable Overleaf.

---

## Introduced in v1.1.0

### Sparse checkout

Only supported text files are synchronized:

- `.tex`
- `.bib`
- `.bst`
- `.cls`
- `.sty`
- `.bbl`
- `.cfg`

Images, PDFs, and other binary assets are skipped. This keeps clone and pull operations lightweight for projects with many figures.

### Read/write separation

- Read operations pull the latest state from Overleaf.
- Write operations modify the local working copy without automatically pulling.
- `push_changes` pulls before committing and pushing, reducing the risk of overwriting remote work.

### Smart diff mode

After the first `read_file` call, subsequent reads can return only detected changes instead of the full file. Use `mode="full"` when complete content is required.

### Targeted patching

`patch_file` replaces specific text without transferring or regenerating an entire file, so its cost scales with the size of the edit rather than the size of the document.

---

## Comparison with the upstream project

This project began as a fork of [`mjyoo2/OverleafMCP`](https://github.com/mjyoo2/OverleafMCP). The upstream project provides read-oriented Overleaf access; Overleaf Git MCP adds write, push, and token-efficiency features.

| Capability | `mjyoo2/OverleafMCP` | Overleaf Git MCP |
|:--|:--:|:--:|
| Read files from Overleaf | Yes | Yes |
| Parse LaTeX sections | Yes | Yes |
| List projects and files | Yes | Yes |
| Show a project status summary | Yes | Yes |
| Write or edit files | No | Yes |
| Commit and push to Overleaf | No | Yes |
| Patch specific text | No | Yes |
| Sparse checkout | No | Yes |
| Smart diff on repeated reads | No | Yes |

---

## Available MCP tools

| Tool | Description |
|:--|:--|
| `list_projects` | List all configured Overleaf projects. |
| `list_files` | List synchronized text files in a project. Images and PDFs are omitted by design. |
| `read_file` | Read a file. Smart mode can return only changes on later reads; pass `mode="full"` for complete content. |
| `get_sections` | Extract section and subsection headings without reading the entire document body. |
| `get_section_content` | Return the body of a named section. |
| `write_file` | Write a complete local file. It does not automatically pull first. |
| `patch_file` | Replace targeted text without transferring the full file. |
| `push_changes` | Sync with Overleaf, then commit and push local changes. Refuses to push while conflict markers remain. |
| `status_summary` | Show project status and local changes, including `git diff --stat`. |

---

## Requirements

- macOS, Linux, or Windows
- Node.js 18 or later
- Git, available on `PATH` (on Windows, install [Git for Windows](https://git-scm.com/download/win); its installer adds Git to `PATH` by default)
- An Overleaf account with Git integration enabled
- A local MCP client that supports STDIO servers

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/Junfei-Z/overleaf-git-mcp.git
cd overleaf-git-mcp
npm install
```

The same commands work in PowerShell on Windows.

### 2. Obtain your Overleaf credentials

You need one Git token for your Overleaf account, and the project ID of each project you want to use.

#### Project ID

Open the project in Overleaf and inspect its URL:

```text
https://www.overleaf.com/project/64a1b2c3d4e5f6a7b8c9d0e1
                                  ^^^^^^^^^^^^^^^^^^^^^^^^
                                  project ID
```

#### Git token

1. Open [Overleaf Account Settings](https://www.overleaf.com/user/settings).
2. Find **Git Integration**.
3. Select **Create token**.
4. Copy the token beginning with `olp_`.

The token is tied to your account, so one token works for all of your projects.

> [!CAUTION]
> Treat the Git token as a password. Do not commit it, paste it into issues, or include it in screenshots and logs.

### 3. Configure one or more projects

Create a local configuration file:

```bash
cp projects.example.json projects.json
```

On Windows (PowerShell or `cmd`):

```powershell
copy projects.example.json projects.json
```

Edit `projects.json`. The token goes at the top level, once:

```json
{
  "gitToken": "olp_xxxxxxxxxxxxxxxxxxxx",
  "projects": {
    "default": {
      "name": "My Paper",
      "projectId": "64a1b2c3d4e5f6a7b8c9d0e1"
    }
  }
}
```

To add another project, add an entry with its project ID. All projects share the token:

```json
{
  "gitToken": "olp_xxxxxxxxxxxxxxxxxxxx",
  "projects": {
    "default": {
      "name": "PhD Thesis",
      "projectId": "64a1b2c3d4e5f6a7b8c9d0e1"
    },
    "paper2": {
      "name": "Conference Paper",
      "projectId": "75b2c3d4e5f6a7b8c9d0e1f2"
    }
  }
}
```

The file is re-read on every tool call, so a new project is available immediately, without restarting the MCP client.

A project can still carry its own `gitToken`, which takes precedence over the shared one. Use this for a project that belongs to a different Overleaf account. Configuration files written for earlier versions, with a token on every project, keep working unchanged.

`projects.json` is excluded through `.gitignore` and should remain local.

---

## Connect an MCP client

The server is launched as a local STDIO process with:

```text
Command: node
Arguments: /absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js
```

Use an absolute path in client configuration.

On Windows, write the path with forward slashes, for example `C:/Users/you/overleaf-git-mcp/overleaf-mcp-server.js`. Backslashes also work, but must be doubled inside JSON and TOML strings.

### Option A: Codex CLI or IDE extension

Add the server from the terminal:

```bash
codex mcp add overleaf -- node /absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js
```

Verify the configuration:

```bash
codex mcp list
```

The Codex CLI and IDE extension share MCP configuration. Restart the IDE extension if it was already running when the server was added.

You can also configure the server manually in `~/.codex/config.toml` or a project-level `.codex/config.toml`:

```toml
[mcp_servers.overleaf]
command = "node"
args = ["/absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js"]
```

In an active Codex session, use `/mcp` to inspect available MCP servers and tools.

### Option B: Claude Code

Register the server once for your user account, so it is available in every directory:

```bash
claude mcp add --scope user overleaf -- node /absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js
```

Verify the configuration:

```bash
claude mcp list
```

Alternatively, create or edit `.mcp.json` in the directory from which Claude Code is launched:

```json
{
  "mcpServers": {
    "overleaf": {
      "command": "node",
      "args": [
        "/absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js"
      ]
    }
  }
}
```

MCP servers are loaded when a session starts, so start a new Claude Code session after changing the configuration.

### Option C: Claude Desktop

Edit the Claude Desktop configuration file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "overleaf": {
      "command": "node",
      "args": [
        "/absolute/path/to/overleaf-git-mcp/overleaf-mcp-server.js"
      ]
    }
  }
}
```

Restart Claude Desktop after saving the file.

### Option D: Other MCP clients

Configure a local STDIO server using `node` as the command and the absolute path to `overleaf-mcp-server.js` as its argument. Registration steps differ by client.

---

## Usage examples

### Read and inspect

```text
List all configured Overleaf projects.
```

```text
List the files in my default Overleaf project.
```

```text
Read main.tex in full.
```

```text
Show the section structure of main.tex.
```

```text
Return only the content of the Introduction section.
```

### Edit

```text
Replace "old title" with "new title" in main.tex using patch_file.
```

```text
Add one paragraph to the Related Work section without rewriting unrelated content.
```

```text
Create a new references fragment in sections/references.tex.
```

### Review and push

```text
Show the local diff summary before pushing.
```

```text
Push the changes to Overleaf with commit message "Revise introduction".
```

---

## Recommended workflow

```text
User:  Read main.tex from the default Overleaf project.
Agent: Retrieves the latest file through read_file.

User:  Rewrite one paragraph in the introduction.
Agent: Uses patch_file to change only the requested passage.

User:  Show what changed.
Agent: Uses read_file smart mode or status_summary to return the diff.

User:  Push the approved changes to Overleaf.
Agent: Pulls the latest remote state, commits, and pushes through push_changes.
```

The safety boundary is deliberate: inspect and edit locally first, review the diff, and push only once the changes are approved.

---

## MCP and direct Git hybrid workflow

For very large rewrites or complex merge resolution, a direct Git clone works well alongside the MCP server — both talk to the same Overleaf Git bridge.

| Task | Recommended method |
|:--|:--|
| Discover projects and files | MCP: `list_projects`, `list_files` |
| Inspect document structure | MCP: `get_sections`, `get_section_content` |
| Small targeted edits | MCP: `patch_file` |
| Create short text files | MCP: `write_file` |
| Rewrite several large sections | Direct Git and a local editor |
| Resolve non-trivial conflicts | Direct Git |
| Review pending changes | MCP: `status_summary` or direct `git diff` |
| Commit and push approved edits | MCP: `push_changes` or direct Git |

### Agent instructions template

Codex users can save the following as `AGENTS.md`. Claude Code users can place the same workflow rules in `CLAUDE.md`.

```markdown
# Overleaf Editing Workflow

This project is synchronized with Overleaf through its Git bridge.
Use Overleaf Git MCP for discovery and targeted edits. Use direct Git for large
rewrites or manual conflict resolution.

## Use MCP for

- Listing projects and files
- Inspecting LaTeX sections
- Reading short files or specific sections
- Applying small, exact replacements with patch_file
- Reviewing status before a push

## Use direct Git for

- Multi-section rewrites
- Files that are too large to load safely into context
- Complex merges or conflicts
- Operations involving figures or binary assets

## Editing rules

1. Synchronize before editing.
2. Locate the smallest relevant section or text range.
3. Change only content required by the task.
4. Review the diff before committing.
5. Use a specific commit message.
6. Never force-push to resolve a conflict.
7. Never expose an Overleaf Git token in prompts, logs, or committed files.

## Token and scope checks

- Prefer get_sections or get_section_content over reading a full long document.
- Prefer patch_file over write_file for small edits.
- Do not reformat unrelated paragraphs.
- Ask before reading or replacing an unexpectedly large text range.
```

> [!IMPORTANT]
> Do not store an Overleaf token in `AGENTS.md`, `CLAUDE.md`, `.mcp.json`, or any committed file. Keep credentials only in the ignored local `projects.json` file or an appropriate credential manager.

---

## Synchronization and conflicts

The server keeps a local working copy of each project. Every read, and every `push_changes`, first brings that copy up to date with Overleaf while keeping any local edits that have not been pushed yet.

| Situation | What happens |
|:--|:--|
| Overleaf changed, no local edits | The working copy is fast-forwarded. |
| Overleaf changed a different part of a file you edited | Both sets of changes are merged automatically, and the tool response says so. |
| Overleaf changed the same lines you edited | The file gets conflict markers, and the tool response reports a `CONFLICT` with instructions. |
| `push_changes` while markers remain | The push is refused, so markers never reach Overleaf. |
| The push is rejected or fails | The local commit is rolled back and the edits are kept, so the push can be retried. |
| Overleaf cannot be reached | The real Git error is returned and the working copy is left untouched. |

A conflict looks like this inside the file:

```text
<<<<<<< unpushed local edits
The sentence as you edited it locally.
=======
The sentence as it was changed on Overleaf.
>>>>>>> Overleaf
```

To resolve it, read the file, use `patch_file` to replace the whole block with the text you want to keep, and call `push_changes` again.

Two cases cannot be merged automatically and return an error that names the file, leaving the working copy untouched: a file you created locally that was also created on Overleaf, and a file you edited that was deleted on Overleaf. Resolve these with Git directly in the working copy.

---

## Sparse checkout behavior

The server intentionally synchronizes supported LaTeX-related text files and skips binary assets.

### Synchronized

- `.tex`
- `.bib`
- `.bst`
- `.cls`
- `.sty`
- `.bbl`
- `.cfg`

### Not synchronized

- `.png`
- `.jpg` and `.jpeg`
- `.pdf`
- `.eps`
- Other unsupported or binary files

You can continue referencing existing figures from LaTeX because they remain in the Overleaf project. Add or modify binary assets through the Overleaf web editor or a full direct Git clone.

---

## Multi-project usage

Specify the project key defined in `projects.json`:

```text
Read main.tex from project paper2.
```

```text
List files in my PhD Thesis project.
```

The `projectName` parameter corresponds to keys such as `default` and `paper2`, not necessarily the human-readable `name` field.

---

## Security model

- The MCP server runs locally as a STDIO process; this repository does not provide a hosted proxy service.
- Overleaf project IDs and Git tokens remain in the local `projects.json` file.
- `projects.json` is excluded through `.gitignore`.
- The Git token is used to authenticate with Overleaf's Git bridge.
- Local edits are not sent to Overleaf until `push_changes` or a direct `git push` is executed.
- `push_changes` syncs before pushing, merges remote changes with local edits, and refuses to push unresolved conflict markers.
- Git tokens are redacted from error messages returned to the MCP client.
- Force-push behavior is not part of the recommended workflow.
- If a token is exposed, revoke it immediately in Overleaf Account Settings and create a replacement.

The MCP client and model may receive document content when tools return it. Review the privacy and data-handling settings of the client you use.

---

## Current limitations

- Only the configured text-file extensions are synchronized through sparse checkout.
- Binary assets cannot be uploaded or edited through the current MCP tools.
- Git integration must already be enabled for the Overleaf account and project.
- Overlapping edits are flagged with conflict markers for the agent to resolve; add/add and edit/delete conflicts require manual resolution with Git.
- `write_file` does not automatically pull first; use a fresh read or pull-aware workflow before replacing a complete file.
- The working copy lives in the operating system's temporary directory (`overleaf-<projectId>`). Edits that have not been pushed can be lost if that directory is cleaned, so push finished work promptly.
- Smart diff state is kept in memory by the server process. After the MCP client restarts, the first read of each file returns its full content again.

---

## Troubleshooting

| Problem | Resolution |
|:--|:--|
| MCP server does not appear | Confirm the absolute script path, then restart the client or IDE extension, or start a new session. |
| `Error loading projects.json` | Run `cp projects.example.json projects.json` and complete the required fields. |
| `No Git token for project ...` | Add a top-level `gitToken` to `projects.json`, or a `gitToken` on that project. |
| Git clone fails | Verify the project ID, Git token, account access, and Overleaf Git integration. |
| Push fails | Check token write access. Your edits stay in the working copy, so the push can be retried. |
| `CONFLICT in <file>` or `unresolved conflict markers` | Resolve the marked blocks with `patch_file`, then call `push_changes` again. See [Synchronization and conflicts](#synchronization-and-conflicts). |
| Tool calls fail with `spawn git ENOENT` | Git is not on `PATH`. Install it (on Windows, Git for Windows adds it by default), then restart the MCP client. |
| A figure or PDF is missing locally | Sparse checkout intentionally skips binary assets. |
| Repeated reads still consume too much context | Use `get_sections`, `get_section_content`, `patch_file`, and smart diff mode. |
| Codex cannot see the server | Run `codex mcp list`, check the command and path, and inspect `/mcp` in the active session. |
| A token appeared in a log or issue | Remove the content, revoke the token, and generate a replacement immediately. |

When reporting a bug, include the operating system, Node.js version, MCP client, reproduction steps, and redacted logs. Never include a live Git token.

---

## Repository rename

This project was previously named `overleaf-claude-mcp`. The new name reflects that the server works with any MCP client, not just one model provider.

Update an existing local clone with:

```bash
git remote set-url origin https://github.com/Junfei-Z/overleaf-git-mcp.git
git remote -v
```

Also update paths in `.mcp.json`, `claude_desktop_config.json`, `.codex/config.toml`, scripts, badges, and documentation.

---

## Contributing

Focused issues and pull requests are welcome, particularly for:

- MCP client compatibility
- Git conflict handling
- Tests and continuous integration
- Security hardening
- Additional safe LaTeX editing tools
- Documentation and reproducible examples

Before opening an issue, remove credentials and minimize any private LaTeX content included in logs or examples.

---

## Credits

- Original read-oriented MCP server: [`mjyoo2/OverleafMCP`](https://github.com/mjyoo2/OverleafMCP)
- Write/push functionality and performance optimizations: [Junfei-Z](https://github.com/Junfei-Z)

---

## License

MIT License. See [LICENSE](LICENSE).

