# Setup and onboarding

## 1. Ask before installing

Use the user's language throughout. Check which prerequisites are missing. Include Node.js, npm and npx when needed. First setup also prepares Mocker's local packages and Web Inspector's Chromium runtime. For a repair, name only what needs updating.

Ask a direct question with the actual list, then **stop and wait for the answer**. For example:

> Mocker needs its local packages and Chromium to capture web pages. May I install them now?
>
> - Yes, install them for me
> - No, I'll install them myself

An announcement or a tool permission prompt is not an answer. Reuse explicit approval for the items it covers. If the user declines, give the manual steps for their environment and stop. Never install anything, even temporarily, without approval.

## 2. Complete setup

1. Install only approved missing prerequisites. If Node.js was unavailable, rerun the readiness check. Silent success resumes the original task. Ask about any newly discovered installations before proceeding.
2. For `firstRun: true`, call `amk-web-inspector --init` with the existing approval. Wait for a successful browser check. If additional system libraries are needed, explain why and ask explicitly before installing them, then retry.
3. Run `node "<skill-dir>/bin/init.js" --install`. If any step fails, explain the blocker and stop without announcing readiness. On silent success, resume the original task without repeating the welcome.

## 3. Welcome

Only when installation returns `status: ready` with `firstRun: true`, show this introduction **after all installation output**. Translate it and the choices into the user's language. Keep command names unchanged.

> **AMK Mocker is ready!**
>
> Try design ideas without changing your live site, web app or source code.
>
> 1. **Capture** — Choose the pages you want to work on. Mocker saves a local copy of their HTML, styles, images and fonts.
> 2. **Customize** — Describe a change in your own words. Mocker edits a local copy called a variant and keeps the original capture intact.
> 3. **Compare** — Open the viewer in your browser to compare the original with your variants.
>
> **How would you like to get started?**
>
> - Capture an existing website or web app
> - Start from a blank page
> - Open an existing mockup

A URL given in reply selects capture. Reuse it and ask for the folder only if unknown. If the user already chose an action, skip the menu and continue with that action. Route capture and blank to `--new` with the starting state already selected. Route an existing project to `--set`. Reuse supplied answers and ask only for missing inputs.
