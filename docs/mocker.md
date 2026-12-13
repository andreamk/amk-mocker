# amk-mocker

Create and explore standalone visual mockups, variants and a local viewer. The [skill instructions](../skills/amk-mocker/SKILL.md) route requests to the appropriate workflow.

## Use

Use `--new` to create a captured or blank mockup project, `--fork` to branch from a master or variant, and `--set` to select the active mockup. A plain prompt discusses or modifies the active mockup; `--help` lists these operations.

Example: `Use amk-mocker --new to prototype a new navigation layout`.

## Configuration and prerequisites

Start with a folder or let Mocker ask for one. A folder containing `descriptor.json` opens directly as `mockup_dir`, with its parent as `mockups_root`. Otherwise, choose a mockup from the folder or create one. Mocker remembers the selection only in this conversation. For captures, `--new` records the URL, description and login requirement (`auth`) for each page in that mockup’s `descriptor.json`.

Mocker requires Node.js 24.15+ (24.x) or 26+, npm and [Web Inspector](web-inspector.md) 2.0.0 or later. Only browser operations start Chromium. Mocker stores its dependency stamp in `.skill-state/cache/runtime-ready`. Initialization recreates it if missing.

## Result and scope

Creation ends with a viewer link and a question about what to do next, even when a design request started the dialog. Request the first change in a follow-up message.

Outputs are mockup projects and variants under `mockups_root`, with a viewer for exploration. These are separate from the source application's implementation. Protected capture targets use the browser-session handling owned by Web Inspector.
