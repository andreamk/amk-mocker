# Mocker — New variant scaffold

Scaffold the next variant deterministically. The script does all the mechanical work — index, folder, all text files laid down (the shared `css/overrides.css` + `js/overrides.js`, plus one `page<i>.html` per project page, carried forward), `change.json` seed. Run it, then apply the semantic edit on the files it wrote.

## Run

```
node <skill-dir>/bin/mocker.js new-variant --mock "<mockup_dir>"
```

## Output

The script prints JSON on stdout:

```json
{ "variant": "v<N+1>", "path": "<abs path to v<N+1>>", "files": ["css/overrides.css", "js/overrides.js", "page1.html", "page2.html", "change.json"], "changeSeededFrom": "v<N>" }
```

- `files` — the shared override files + every project page's `page<i>.html`, plus `change.json`, written into the new variant. These are the files to edit (one example shows two pages; the count matches the project's pages).
- `changeSeededFrom` — the variant whose `change.json` was copied as the starting point (`null` if none existed).

Assets (`img/`, `fonts/`) are not laid down — the viewer resolves them top-down.

Exit codes: `0` created · `1` invalid args / not a mockup folder · `5` variant folder already exists.
