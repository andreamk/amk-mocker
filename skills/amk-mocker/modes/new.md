# Mocker — New mode

Creates a new mockup project under `<mockups_root>/`. The mode runs a structured dialog to collect the project metadata, then writes `descriptor.json` and populates `master/` with either captured pages or valid empty HTML skeletons.

## Step 1: Dialog

Ask the questions in order, skipping answers already supplied in the request or during onboarding. Use plain chat for free-text, a multiple-choice question for fixed options. Do NOT write any file until Step 2 confirms.

### 1.1 Intent
Free-text: *"What are you trying to mock up? (one or two sentences describing the goal)"*

### 1.2 Capture or blank
Multiple-choice question, header `Starting state`, options:
- `Capture from URL` (recommended for most cases)
- `Start blank`

### 1.3 Pages
A mockup project can hold several pages that share the same CSS/assets — useful when the work spans components scattered across pages. Collect the project's pages for both starting states; every declared page becomes `master/page1.html`, `master/page2.html`, … in the order given.

**Capture from URL:** ask the user, in plain chat, to list one page per line as `url — description`:

> *"Which page(s) of the project do you want to work on? List one per line as `url — description`. I'll capture them into the same mockup."*

Accept HTTP(S) URLs without embedded credentials. Use the URL as the default description. Ask which pages require login if unspecified. Record each page as `{ url, description, auth }`, with `auth` set to `true` only for pages that require login.

**Start blank:** ask the user to list one page description per line:

> *"Which blank page(s) should the project start with? List one description per line (for example `Home` or `Home` / `Project detail`)."*

Parse each line into `{ url: "", description, auth: false }`. If the user provides no pages, default to `[{ "url": "", "description": "Page 1", "auth": false }]`. The creator writes a valid empty HTML skeleton for every entry; blank means an empty baseline page, never a `master/` directory with no pages.

Declare all pages during creation.

### 1.4 Include JavaScript *(only if Capture from URL)*
Multiple-choice question, header `Include JS`, options:
- `No, strip JS (default)` — safer; the standalone copy has no scripts and won't try to call the server.
- `Yes, include JS` — keeps the captured `.js` files and `<script>` tags. Use only when the design depends on JS-driven interactions.

### 1.5 References
Free-text: *"URLs or sources to draw inspiration from? (one per line, or 'none')"*

If the user answers `none` or empty, store as `[]`.

### 1.6 Slug
Propose a kebab-case slug derived from intent (lowercase, hyphens, ASCII only, max 40 chars). Ask: *"Use this slug or pick another? Proposed: `<slug>`"* Accept overrides. Re-sanitise: must match `[a-z0-9-]+`.

## Step 2: Confirmation summary

Print the proposed `descriptor.json` (pretty-printed) and the target `mockup_dir`:

```
<mockups_root>/<YYYYMMDD-HHMM>_<slug>/
```

Compute `<YYYYMMDD-HHMM>` in UTC now.

Then a multiple-choice question, header `Confirm`, options:
- `Create`
- `Edit something` — re-open one of the dialog steps. Ask which (intent, capture/blank, pages, with-js, references, slug). After editing, loop back to Step 2.
- `Cancel`

If `Cancel`: print `Aborted. No files written.` and stop.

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

## descriptor.json schema

```json
{
  "slug": "<kebab-case slug>",
  "created_at": "<ISO 8601 UTC timestamp>",
  "intent": "<one or two sentences from dialog step 1.1>",
  "pages": [
    { "url": "<page URL>", "description": "<what this page is, from dialog step 1.3>", "auth": false }
  ],
  "references": ["<from dialog step 1.5, or [] if none>"],
  "capture": true,
  "with_js": false,
  "notes": ""
}
```

Field rules:

- `pages` is an ordered, non-empty array; entry `i` maps to `master/page<i>.html`. When `capture` is `false`, each entry uses `url: ""`; if the user declares no targets, use one default `{ "url": "", "description": "Page 1", "auth": false }` entry.
- `with_js` is `false` when `capture` is `false`.
- `notes` starts as empty string `""`; reserved for later free-form annotations.
- `references` is a JSON array. If the user provides no entries, write `[]`.
