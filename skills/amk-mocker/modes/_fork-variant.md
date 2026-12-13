# Mocker — Fork variant

Collapse a source variant into a fresh project deterministically. The script copies the source `master/` verbatim and concentrates the source variant's full diff into `v1/`. Run it after the destination folder, README, and descriptor are in place.

## Run

```
node <skill-dir>/bin/mocker.js fork-variant --source-mock <source mock abs> --source-variant <vN|master> --dest-mock <dest mock abs>
```

- `<source mock abs>` — the source `mockup_dir`.
- `<source-variant>` — the resolved variant label (`master`, `v1`, `v2`, …).
- `<dest mock abs>` — the destination folder created earlier in the fork flow.

## Output

The script prints JSON on stdout:

```json
{ "dest": "<dest abs>", "sourceVariant": "<vN>", "v1Files": ["css/overrides.css", "js/overrides.js", "page1.html", "page2.html", "change.json"], "assets": ["img/..."] }
```

It copies `master/` byte-identical (every `page<i>.png` included), writes the resolved text files into `v1/` (the shared overrides + every project page's `page<i>.html`), copies only the assets still referenced by them, and copies the resolved `change.json`.

Exit codes: `0` forked · `1` invalid args / source not found · `5` destination already has `master/` or `v1/`.
