# Changelog

## Unreleased

- Mocker 2.1.2 and Web Inspector 2.1.1 disable npm lifecycle scripts during setup and update the locked HTML parser. Web Inspector also updates semver.
- Distribution checks test the packaged skills on Node 24 and 26, scan for secrets and audit dependencies. Release drafts include commit-specific installation commands and ZIP verification steps.

## 2026-12-13

### Mocker and Web Inspector 2.1.0

- First setup asks before installing missing dependencies and checks Chromium before the welcome message.
- Mocker explains local captures, variants and the viewer in the user’s language. Returning users go straight to their task.

### First standalone distribution

- Mocker 2.0.0 opens a single mockup or a folder of projects. New projects start with a baseline and a viewer link.
- Web Inspector 2.0.0 separates browser sessions from disposable runtime caches.
- Capture Screenshot, DOM Inspector and Web Content 1.1.0 use Web Inspector 2.0.0 or later.
