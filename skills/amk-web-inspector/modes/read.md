# Read mode

Payload: `--read <URL> [protectedUrl: <URL>...]`.

Require URL. Build an actions file only when page preparation is requested, then run:

```bash
node <skill-dir>/bin/web-inspector.js read --url "<URL>" [--actions "<path>"] [--protected-url "<URL>"...]
```

The JSON result carries the page `title` and its content as `markdown`, with visible iframes inlined where they appear. Hidden content such as collapsed accordions and inactive tabs is included; closed dialogs, hidden `aria-hidden` content and hidden inputs are not. Buttons appear as `[Label]`; form fields as `[input: value]`, `[select: …]`, `[file: …]` and similar, with placeholders in italics; checkboxes as `[x]`/`[ ]`, radios as `(•)`/`( )`, textareas as quotes and inline data images as `[image: alt]`. Typed passwords are always masked. Return stdout and stderr verbatim and state a non-zero exit code.
