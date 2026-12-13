# amk-web-inspector

Provide the catalog's browser-backed inspection, capture and session operations. The [skill instructions](../skills/amk-web-inspector/SKILL.md) route requests to the supported modes.

## Use

Request a screenshot, rendered DOM/styles, the page content as Markdown, standalone HTML capture, image color sampling, interactive login, or session listing/clearing. Supply the relevant URL, output path, selectors, image or session scope. Page-preparation actions and protected URL boundaries are explicit inputs.

Example: `Use amk-web-inspector to archive https://example.com as standalone HTML`.

For narrow tasks, [amk-capture-screenshot](capture-screenshot.md), [amk-dom-inspector](dom-inspector.md) and [amk-web-content](web-content.md) expose the corresponding operations directly. [amk-mocker](mocker.md) uses this runtime when its workflow needs a rendered page.

## Requirements and authentication

Use `--init` to prepare and verify the browser without opening a page. Node.js, npm, npx and the pinned Chromium runtime are required for setup. Initialization installs the local package/browser dependencies, checks system libraries and verifies a headless launch; pages are loaded with the user agent of a regular desktop Chrome rather than the headless one; it does not install operating-system packages. Interactive login requires a graphical display. No project configuration is read.

Protected targets require a valid saved session. Missing authentication returns the login command instead of an anonymous capture. Sessions persist unencrypted in `.skill-state/data/sessions/`. Use the session commands to inspect or remove them. Browser runtime files live in `.skill-state/cache/`. Keep `.skill-state/` out of shared copies.

## Result

Successful commands emit JSON; diagnostics go to stderr. The CLI distinguishes invalid input, unavailable runtime, capture failure and required authentication. Capture modes return output-artifact information, while DOM, read and color operations return their inspected data. Session listing and clearing do not require browser initialization.
