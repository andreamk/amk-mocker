# Mocker — Activation

Launch the viewer and keep the selected `mockup_dir` active in this conversation. Activation writes no project files.

## 1. Launch the viewer

Resolve `mockup_dir` as `<mockups_root>/<folder>` for the project being activated. Start the viewer in a persistent terminal/session:

```
node <skill-dir>/bin/viewer.js --mockups-dir "<mockups_root>"
```

Keep that terminal/session alive while the user needs the viewer. Parse its JSON startup object and hold the `url` value for step 2.

Persistent foreground execution keeps the viewer attached to the agent runtime while the user needs it.

If the viewer fails to return a valid JSON object with `url`, continue without a viewer URL.

## 2. Gather the project state

If step 1 produced a viewer `url`, run:

```
node <skill-dir>/bin/mocker.js project-info --mock "<mockup_dir>" --viewer-url <viewer-url>
```

Otherwise run:

```
node <skill-dir>/bin/mocker.js project-info --mock "<mockup_dir>"
```

It prints JSON with `project`, `master`, `top` (variant + path + url), and `viewer` — the fields below come straight from it. Without `--viewer-url` the `url`/`viewer` fields are `null`.

## 3. Reply

### After `--new`

Use the project-specific `viewer` from `project-info`. Show only this reply in the user's language, with the interface link prominently displayed. Translate the link label too. Provide paths and direct page links only on request.

```markdown
**Your mockup is ready!**

**[Open AMK Mocker](<viewer>)**

We can now work on the design together. Describe a change, ask for a suggestion or explore different ideas.

Where would you like to start?
```

If `viewer` is null, say the project was created but the viewer failed to start and offer to retry with `--set`. In either case, stop here.

### Other activations

If the viewer failed, omit URL lines and replace the `Viewer:` line with `Viewer: (failed to start — invoke amk-mocker with --set again to retry, or open <master.path>/page1.html directly)`.

Print exactly the following block. Keep `ACTIVE_MOCKUP:` greppable on its own line — do not indent it, do not wrap it. The surrounding divider lines and the other rows are for the human; only the marker is parsed.

```
─────────────────────────────────────────────
ACTIVE_MOCKUP: <folder>
Project: <project>
Top variant (<top.variant>):
Master Path: <master.path>
Master URL: <master.url>
Variant Path: <top.path>
Variant URL: <top.url>
Viewer: <viewer>
─────────────────────────────────────────────
```

`<folder>` is the full mockup folder name (`YYYYMMDD-HHMM_<slug>`); every other value is the matching field from the project-info JSON. Path and URL each on their own line.
