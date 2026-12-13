# Login mode

Require the exact page URL to validate after login. Use `scopeUrl` when the saved session should cover a broader canonical area.

```bash
node <skill-dir>/bin/web-inspector.js login --url "<URL>" [--scope-url "<URL>"]
```

A visible Chromium window opens. The user completes login there and clicks the injected **Save session & close** button. Passwords are never requested by the agent or passed on the command line. Return final stdout and stderr verbatim and state a non-zero exit code.
