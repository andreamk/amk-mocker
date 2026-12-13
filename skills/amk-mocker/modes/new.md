# Mocker — New mode

Create the original local copy only. Reuse the folder, URLs and answers already given. Never ask about goals, style, colors, inspiration or planned changes during creation. Keep any design ideas the user volunteers for later discussion.

## Step 1: Collect missing details in one message

Send **one message** in the user's language with all remaining items together. Omit answered items. Skip to confirmation if everything is known. For a capture, use this example:

> **Let's set up your mockup**
>
> - **Pages** — Which pages should I capture together in this mockup? Send one or more URLs.
> - **Access** — Which pages, if any, require login?
> - **JavaScript** — Keep JavaScript or remove it (recommended)?
> - **Location** — I'll use `<working-directory>/mockups/` unless you prefer another folder.
> - **Project name** — I'll suggest a name unless you provide one.

- If the user gave one URL without specifying scope, replace the Pages line with “Capture just <URL> or include other pages in the same mockup?” Accept additional URLs or page names. Resolve names against the site or web app. Never expand a single URL to the entire site automatically.
- For a blank start, ask which blank pages to create together. Keep location and name in the same message. Omit access and JavaScript. Default to one page named “Page 1”.
- If the starting state is unknown, offer capture or blank in the Pages line. Request URLs or blank page names and label access and JavaScript as capture-only.
- Use the actual working directory in the location suggestion. Reuse a known folder. If the reply is partial, show defaults for unanswered options in the confirmation. Ask again only for missing required information, such as a capture URL.

Accept HTTP(S) URLs without embedded credentials. Use the page title, a supplied label or the URL as the description. Mark protected pages with `auth: true`. Resolve the folder with `project-info --folder "<path>" --root-only` as described in the router.

## Step 2: Confirm once

Generate the project name from the first hostname or blank page name unless the user supplied a name. Use lowercase ASCII letters, digits and hyphens, up to 40 characters. Fall back to `mockup`. The destination is `<mockups_root>/<YYYYMMDD-HHMM>_<slug>/` using UTC.

Show the destination and the proposed `descriptor.json` as formatted JSON, including the name, all pages, login flags and JavaScript choice. Offer **Create / Edit / Cancel** together.

- **Create** — proceed with the confirmed settings.
- **Edit** — apply the requested corrections and show the updated confirmation. Ask what to change only if unspecified.
- **Cancel** — stop without writing files.

Wait for confirmation before capturing pages or writing any project files.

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

Use the [descriptor template](../templates/descriptor.template.json) internally. Keep `intent` empty and `references` as `[]` unless supplied explicitly. Set `capture` to a boolean. For capture, set `with_js` to the confirmed choice (default `false`). Pass `--with-js` only when true. For blank pages always use `false`.

Keep pages in selection order. Each entry maps to `master/page<i>.html`, starting at 1. For blank pages use an empty URL and `auth: false`.
