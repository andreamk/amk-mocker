# AMK Mocker

[![Security Checks](https://github.com/andreamk/amk-mocker/actions/workflows/distribution.yml/badge.svg)](https://github.com/andreamk/amk-mocker/actions/workflows/distribution.yml)

AMK Mocker is an open-source skill for creating and refining mockups through conversation with your coding agent. Capture one or more pages from a website or web app, or start from scratch. Compare variants locally without changing the original project.

**[User guide](https://mocker.amkdeveloper.com/)** · **[Install](#install)** · **[Security](SECURITY.md)**

[![Folio in Diff view. The original is on the left, the variant on the right, and the center highlights changes to the heading, amounts and card corners.](docs/assets/viewer-micro-diff.png)](https://mocker.amkdeveloper.com/#compare)

## Install

Use [official releases](https://github.com/andreamk/amk-mocker/releases) from `andreamk/amk-mocker`. Choose a release marked **Immutable**. Check the [official source](SECURITY.md#check-the-source-before-installing) before installing.

### Ask your coding agent

Open your project in Claude Code, Codex or another compatible agent and paste this prompt.

```text
Install AMK Mocker for this agent in the current project.
Use only https://github.com/andreamk/amk-mocker/releases and select the latest stable immutable release.
Verify that its install command pins the skills CLI version and the full release commit in andreamk/amk-mocker.
Install only amk-mocker, amk-web-inspector, amk-web-content, amk-dom-inspector and amk-capture-screenshot.
Stop if the source, release commit or skill list cannot be verified. Never substitute search results.
If prerequisites are missing, list them, ask “May I install them now?” and wait for my answer.
Verify the five skills, then start amk-mocker in my language.
If a fresh session is required, tell me how to start Mocker there.
```

After installation, [try your first mockup](#try-a-first-mockup).

### Install from the terminal

Use Node.js 24.15+ on the 24.x line, or Node.js 26+, with npm and npx. Copy the five-skill command or the smaller Mocker and Web Inspector command from the [release notes](https://github.com/andreamk/amk-mocker/releases/latest). Check the repository and commit against the release tag. Run it in your project and choose your agent. To upgrade, repeat with the new verified release.

### Download the ZIP

Download the attached `amk-mocker.zip` from the selected release. In the download directory, replace `TAG` with the exact release tag and run both checks with GitHub CLI.

```sh
gh release verify TAG -R andreamk/amk-mocker
gh release verify-asset TAG amk-mocker.zip -R andreamk/amk-mocker
```

Stop if either check fails. Once both pass, extract the verified ZIP and copy the five folders from `skills/` into your agent's project skills directory.

## Try a first mockup

1. Start a new session and ask **“Use amk-mocker.”** After setup, choose **Capture an existing website or web app** and give it a URL such as `https://example.com/`.
2. Pick a folder and confirm which pages to capture. You can also start with a blank page.
3. Open the viewer link. Mocker waits for your next request.
4. Ask **“Create a variant with a larger headline and a blue button.”** Compare the variant with the original in the viewer.

To resume later, give Mocker the project folder or the parent folder containing all your mockups. No project configuration file is required.

## Included skills

[Project releases](https://github.com/andreamk/amk-mocker/releases) use calendar versions. For example, `v2026.12.1` identifies the first bundle of December 2026. Each skill follows its own semantic version. The release notes list the exact versions in that bundle.

| Skill | Use it to |
| --- | --- |
| [amk-mocker](docs/mocker.md) | Create projects, edit variants and compare designs |
| [amk-web-inspector](docs/web-inspector.md) | Capture HTML and assets, run Chromium and manage browser sessions |
| [amk-capture-screenshot](docs/capture-screenshot.md) | Save a page or element as a PNG |
| [amk-dom-inspector](docs/dom-inspector.md) | Inspect rendered elements and computed styles |
| [amk-web-content](docs/web-content.md) | Read rendered pages as Markdown |

## Local setup and privacy

On first use, Mocker asks before installing missing dependencies, verifies Chromium and explains how to get started in your language. Chromium requires its system libraries. Interactive login needs a graphical display. Open the viewer on the machine where Mocker runs.

Keep private captures and screenshots out of shared repositories. Web Inspector stores login sessions unencrypted in its local `.skill-state/data/sessions/` folder. Anyone with access to these files can reuse the session. Ask Web Inspector to list or clear saved sessions before sharing an installation.

## Development

Use `develop` for changes and pull requests. See [distribution and release checks](docs/distribution.md) for packaging and publication. To run the tests from a clean checkout, initialize both runtimes first.

```sh
node skills/amk-web-inspector/bin/init.js --install
node skills/amk-mocker/bin/init.js --install
npm --prefix skills/amk-mocker test
npm --prefix skills/amk-web-inspector test
node --test scripts/testing/tests/mocker-web-inspector.test.js
```

[Andrea Leoni](https://amkdeveloper.com/) · [MIT License](LICENSE)
