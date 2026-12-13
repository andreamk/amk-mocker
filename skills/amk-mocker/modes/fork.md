# Mocker — Fork mode

Creates a new mockup project whose `master/` is a byte-identical copy of the source's `master/`, with the source variant's diff collapsed into `v1/`. Inherits descriptor metadata from the source. Records provenance in `forked_from`.

A fork preserves the **diff from master** — the artifact you later apply to real code — by keeping `master/` untouched and concentrating the source variant's full state into a single `v1/`.

## Step 1: Resolve the active mockup (the source)

Use the most recently activated `mockup_dir` as the source. A project activated by `--new` supersedes any earlier `ACTIVE_MOCKUP:` marker.

- If no active mockup is found: print `No active mockup. Invoke amk-mocker with --set to activate a project first; --fork branches from the active project.` and stop.

Read `<mockup_dir>/descriptor.json`. Hold all its fields — they become the defaults for the fork.

## Step 2: Resolve the source variant to collapse

Parse the argument after `--fork`:

- `--fork` (no argument) → run `node "<skill-dir>/bin/mocker.js" project-info --mock "<mockup_dir>"` and use `top.variant` from the JSON result. This is `master` when there are no variants.
- `--fork vN` (e.g. `--fork v2`) → use exactly that variant. Verify the folder `<mockup_dir>/v<N>/` exists. If not: print `Variant v<N> does not exist in <source-folder>. Available: <list of vN folders + master>.` and stop.
- `--fork master` → use master explicitly.

Hold the resolved label as `<source-variant>` (e.g. `v2`, `master`). The new project's `v1/` will be this variant's diff from master.

## Step 3: Dialog

Two questions; everything else is inherited from the source descriptor.

### 3.1 Intent

Free-text: *"What's the goal of this fork? (one or two sentences — what makes it different from the source)"*

### 3.2 Slug

Propose a kebab-case slug derived from the new intent (lowercase, hyphens, ASCII only, max 40 chars).

Ask: *"Use this slug or pick another? Proposed: `<slug>`"*

Accept overrides. Re-sanitise: must match `[a-z0-9-]+`.

## Step 4: Confirmation summary

Print the proposed `descriptor.json` (pretty-printed), the target folder path, and the source:

```
Target folder: <mockups_root>/<YYYYMMDD-HHMM>_<slug>/
Source: <source-folder> (<source-variant>)
```

Compute `<YYYYMMDD-HHMM>` in UTC now.

The descriptor is built as follows:

- `slug` — from Step 3.2
- `created_at` — ISO 8601 UTC timestamp computed now
- `pages` — inherited unchanged from the source descriptor, including any per-page `auth` flags (the fork copies master's `page<i>.html` verbatim)
- `intent` — from Step 3.1
- `references` — inherited from source descriptor
- `capture` — inherited from source descriptor
- `with_js` — inherited from source descriptor
- `notes` — empty string `""`
- `forked_from` — object `{ "project": "<source-folder>", "variant": "<source-variant>" }`

Then a multiple-choice question, header `Confirm`, options:

- `Create`
- `Edit something` — re-open one of the inherited fields. Ask which (intent, slug, with-js, references). After editing, loop back to Step 4.
- `Cancel`

If `Cancel`: print `Aborted. No files written.` and stop.

## Step 5: Execution

A fork is a file copy — the source variant already describes its full state, so nothing is re-rendered or re-captured.

1. Write `<run-dir>/spec.json` containing the confirmed descriptor and this envelope:

   ```json
   {
     "operation": "fork",
     "destination": "<mockups_root>/<timestamp>_<slug>",
     "descriptor": { "<confirmed descriptor fields>": "<values>" },
     "source": {
       "mock": "<mockup_dir>",
       "variant": "<source-variant>"
     }
   }
   ```

2. Run `node <skill-dir>/bin/mocker.js create-project --spec "<run-dir>/spec.json"`. The command validates the complete spec before writing, copies the source master, collapses the selected variant into `v1/`, rolls back its newly created destination on failure, and prints JSON.
3. If the command exits non-zero, report its error and stop.

## Step 6: Activation choice

Ask the user whether to activate the new fork.

Multiple-choice question, header `Activate fork`, options:

- `Activate the new fork` — switch the active mockup to the freshly created project.
- `Stay on current` — keep the previous `ACTIVE_MOCKUP` unchanged.

### If `Activate the new fork`

Use the **activate tool**, with `<folder>` = `<timestamp>_<slug>`.

### If `Stay on current`

Do not run the **activate tool**. Print the following block so the user can find the new fork later, and **re-emit the existing `ACTIVE_MOCKUP:` marker** for the source folder so the active mockup survives compact:

```
─────────────────────────────────────────────
FORK_CREATED: <timestamp>_<slug>
Folder: <absolute path to new fork folder>
Source: <source-folder> (<source-variant>)
─────────────────────────────────────────────
ACTIVE_MOCKUP: <source-folder>
```

The `ACTIVE_MOCKUP:` line must point to the **source** folder (unchanged), not to the new fork.

## descriptor.json schema

```json
{
  "slug": "<kebab-case slug>",
  "created_at": "<ISO 8601 UTC timestamp>",
  "intent": "<one or two sentences from dialog step 3.1>",
  "pages": [
    { "url": "<inherited from source>", "description": "<inherited from source>", "auth": <inherited from source if present> }
  ],
  "references": ["<inherited from source>"],
  "capture": <inherited from source>,
  "with_js": <inherited from source>,
  "notes": "",
  "forked_from": {
    "project": "<source mockup folder name>",
    "variant": "<source variant label, e.g. v2 or master>"
  }
}
```

Field rules:

- `forked_from.project` is the source mockup's full folder name (`YYYYMMDD-HHMM_<slug>`), not a path.
- `forked_from.variant` is the label resolved in Step 2 (`master`, `v1`, `v2`, …).
- All other fields follow the same rules as the **new mode**'s descriptor.
