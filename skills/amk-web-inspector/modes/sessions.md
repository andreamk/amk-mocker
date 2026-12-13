# Sessions mode

Map the requested operation to one command:

```bash
node <skill-dir>/bin/web-inspector.js session-list
node <skill-dir>/bin/web-inspector.js session-clear --scope-url "<URL>" --dry-run
node <skill-dir>/bin/web-inspector.js session-clear --scope-url "<URL>"
node <skill-dir>/bin/web-inspector.js session-clear --all --dry-run
node <skill-dir>/bin/web-inspector.js session-clear --all
```

Listing and dry-run are read-only. Before a real clear, state which scope will be removed; `--all` must be explicitly requested. Return stdout and stderr verbatim and state a non-zero exit code.
