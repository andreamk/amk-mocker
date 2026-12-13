# Capture HTML mode

Pass the payload after `--capture-html` to the CLI. Require at least one `--url` and `--out`; repeat `--url` to create one archive with a shared deduplicated asset pool.

```bash
node <skill-dir>/bin/web-inspector.js capture-html --url "<URL>" [--url "<URL>"...] --out "<DIR>" [--with-js] [--scope <page-only|same-origin|full>] [--screenshots] [--actions "<path>"] [--protected-url "<URL>"...]
```

Default scope is `page-only`. JavaScript is excluded unless `--with-js` is present. `--screenshots` writes a PNG from the same prepared page as each HTML file. Build an actions file only when page preparation is requested. Return stdout and stderr verbatim and state a non-zero exit code.
