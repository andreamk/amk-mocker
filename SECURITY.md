# Security at AMK Mocker

## Check the source before installing

The official repository is [andreamk/amk-mocker](https://github.com/andreamk/amk-mocker). Check both the owner and the repository in the installation command your agent proposes. A skill name, ranking or scanner badge alone cannot establish who published it.

The [skills directory](skills/) contains the five official skills. Each folder includes a `SKILL.md` file that describes what the agent should do. Review those instructions and the scripts they invoke before granting access to private projects.

## Installation and dependencies

The setup instructions ask for your permission before installing missing packages or Chromium. Mocker and Web Inspector pin their direct npm dependencies to exact versions. Both use `npm ci` to install the dependency tree recorded in their lockfiles. npm checks downloaded packages against the recorded integrity hashes.

You can inspect the [Mocker lockfile](skills/amk-mocker/package-lock.json) and the [Web Inspector lockfile](skills/amk-web-inspector/package-lock.json) alongside the code.

## Private pages and local files

The [Mocker viewer](skills/amk-mocker/bin/lib/viewer/viewer-server.js) listens on the loopback address `127.0.0.1`. Open it on the machine running Mocker. Captures and screenshots can contain private page content. Review them before sharing a mockup.

For pages that require authentication, mark the URL as protected with `--protected-url`. [Web Inspector](docs/web-inspector.md) checks for a matching session and stops if it cannot validate access. Sign in through the browser window and keep passwords out of chat.

Web Inspector stores reusable browser sessions in its local `.skill-state/data/sessions/` directory. On systems with POSIX permissions, it requests owner-only access for session directories (`0700`) and files (`0600`). Anyone who can read a session file may be able to use that session. Before sharing an installation, ask Web Inspector to list saved sessions, preview which ones it would remove and clear the relevant entries.

## Repository safeguards

GitHub secret scanning checks the repository for supported credential patterns. Push protection can block a push that contains a detected secret. The [repository ignore rules](.gitignore) exclude local session data, dependency folders, environment files and capture directories from routine Git operations.

## Report a security issue

Email [Andrea Leoni](mailto:a.leoni@amkdeveloper.com) privately. Include the affected skill and version or commit, your operating system and coding agent, the impact and the smallest set of steps that reproduces the problem. Remove credentials, cookies, session files and private page content from your report.

For a suspected copy, send the listing URL and the source it advertises. You can also [report the listing to Vercel](https://vercel.com/contact/security). Leave the suspected copy uninstalled.
