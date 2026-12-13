# Screenshot mode

Payload: `--screenshot <URL> <OUT> [selector: <CSS>] [protectedUrl: <URL>...]`.

Require URL and output path. Translate optional labeled values without inventing them, build an actions file only when page preparation is requested, then run:

```bash
node <skill-dir>/bin/web-inspector.js screenshot --url "<URL>" --out "<OUT>" [--selector "<CSS>"] [--actions "<path>"] [--protected-url "<URL>"...]
```

Return stdout and stderr verbatim. State a non-zero exit code.
