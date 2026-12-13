# amk-mocker

Create and explore standalone visual mockups, variants and a local viewer. The [skill instructions](../skills/amk-mocker/SKILL.md) route requests to the appropriate workflow.

## Use

Use `--new` to create a captured or blank mockup project, `--fork` to branch from a master or variant, and `--set` to select the active mockup. A plain prompt discusses or modifies the active mockup; `--help` lists these operations.

Example: `Use amk-mocker to capture https://example.com/`.

## Configuration and prerequisites

Start with a folder or let Mocker ask for one. A folder containing `descriptor.json` opens directly as `mockup_dir`, with its parent as `mockups_root`. Otherwise, choose a mockup from the folder or create one. Mocker remembers the selection only in this conversation. For captures, `--new` records the URL, description and login requirement (`auth`) for each page in that mockup’s `descriptor.json`.

Mocker requires Node.js 24.15+ (24.x) or 26+, npm and [Web Inspector](web-inspector.md) 2.1.0 or later. On first use, Mocker asks before installing dependencies and verifies Chromium through Web Inspector. After setup, it explains how local captures and variants work in your language and offers to capture, start blank or open a project.

The readiness check uses `.skill-state/cache/runtime-ready`. A separate `.skill-state/data/setup-complete` marker keeps the welcome from repeating after cache cleanup or a dependency update.

## Result and scope

Mocker asks for missing details in one message. You can capture multiple pages together, specify which require login and choose whether to keep JavaScript. Review the proposed name, location and settings, then choose **Create**, **Edit** or **Cancel**. Design decisions come after creation.

Creation ends with a viewer link and a question about what to do next, even when a design request started the dialog. Request the first change in a follow-up message.

Outputs are mockup projects and variants under `mockups_root`, with a viewer for exploration. These are separate from the source application's implementation. Protected capture targets use the browser-session handling owned by Web Inspector.
