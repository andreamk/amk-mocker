# DOM inspector mode

Payload: `--dom-inspector <URL> selectorGroup: <CSS> [selectorGroup: <CSS>...] [cssProps: <non-default|all|list>] [maxPerGroup: <N>] [protectedUrl: <URL>...]`.

Require URL and at least one selector group. A labeled value extends to the next label; preserve interior spaces. Build an actions file only when page preparation is requested. Run:

```bash
node <skill-dir>/bin/web-inspector.js dom-inspector --url "<URL>" --selector "<CSS>" [--selector "<CSS>"...] [--props "<PROPS>"] [--max <N>] [--actions "<path>"] [--protected-url "<URL>"...]
```

Omit `--props` while discovering structure. For styling questions prefer a targeted property list; reserve `all` and `non-default` for small result sets. Use verified or generic selectors rather than invented class names. Return stdout and stderr verbatim and state a non-zero exit code.
