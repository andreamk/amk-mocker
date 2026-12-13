# Mocker — New mode

Create the original local copy only. Reuse the folder, URLs and answers already given. Never ask about goals, style, colors, inspiration or planned changes during creation. Keep any design ideas the user volunteers for later discussion.

## Step 1: Identify the pages

- **Capture.** A supplied target URL selects capture. If the scope is unclear, ask “Just this page, or which other pages should I include?” Accept URLs or page names. Resolve names against the site or web app and confirm the actual selection in Step 2. Never expand a single URL to the entire site automatically.
- **Blank.** Use the requested page names, or start with one blank page called “Page 1”.
- **Unspecified.** Ask “Which URL should I capture, or would you like to start with a blank page?”

Accept HTTP(S) URLs without embedded credentials. Use the page title, a supplied label or the URL as the description. If login requirements are unclear, ask about access together with page selection or confirmation. Mark protected pages with `auth: true` before capture.

## Step 2: Confirm once

Generate the project name from the first hostname or blank page name unless the user supplied a name. Use lowercase ASCII letters, digits and hyphens, up to 40 characters. Fall back to `mockup`. The destination is `<mockups_root>/<YYYYMMDD-HHMM>_<slug>/` using UTC.

Show a short summary with the destination and selected pages. Group long lists by section with counts. Mention login or JavaScript only when relevant. Ask “Create this mockup?” Accept corrections or cancellation. Never print the descriptor or ask separately about the name, JavaScript or references. Wait for confirmation before capture or writing any project files.

## Step 3: Execution

1. **Captured start only.** Call `amk-web-inspector` with `--capture-html`, one `--url` per page in descriptor order, `--out "<run-dir>/capture"`, `--scope page-only`, `--screenshots`, optional `--with-js`, and one `--protected-url` with the URL of each page marked `auth: true`. Parse and hold the JSON manifest from stdout. On exit `4`, use `amk-web-inspector --login` with the target URL and canonical scope from the diagnostic. Retry the same capture through Web Inspector only after login succeeds. On failure, report the error and stop.
2. Write `<run-dir>/spec.json` containing the confirmed descriptor. For a captured start use:

   ```json
   {
     "operation": "new",
     "destination": "<mockup_dir>",
     "descriptor": { "<confirmed descriptor fields>": "<values>" },
     "capture": {
       "enabled": true,
       "source_dir": "<run-dir>/capture",
       "manifest": { "<the complete Web Inspector JSON result>": "<value>" }
     }
   }
   ```

   For a blank start use `"capture": { "enabled": false }`. The creator materializes one valid empty `master/page<i>.html` for every descriptor page.
3. Run `node <skill-dir>/bin/mocker.js create-project --spec "<run-dir>/spec.json"`. The command validates the complete spec and captured artifacts before writing, copies them atomically, and rolls back its destination on failure.
4. If the command exits non-zero, report stderr and stop.
5. Activate `<timestamp>_<slug>` using the **activate tool** and its `--new` reply. Stop and wait for the user's next message. The project intent is context only. Never start a variant during `--new`.

## Descriptor

Use the [descriptor template](../templates/descriptor.template.json) internally. Keep `intent` empty and `references` as `[]` unless supplied explicitly. Set `capture` to a boolean. Leave `with_js` false unless the user explicitly requests JavaScript for a capture.

Keep pages in selection order. Each entry maps to `master/page<i>.html`, starting at 1. For blank pages use an empty URL and `auth: false`.
