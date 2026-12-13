# amk-capture-screenshot

Capture a real web page or selected element as a PNG. This skill delegates browser operations to [Web Inspector](web-inspector.md); its [instructions](../skills/amk-capture-screenshot/SKILL.md) define the narrow capture interface.

## Use

Provide a URL and output path. Optionally supply a CSS selector, actions to prepare the page and protected URL boundaries.

Example: `Use amk-capture-screenshot to capture https://example.com into capture.png`.

## Requirements and result

Requires `amk-web-inspector` version 2.0.0 or later.

Success returns the PNG's absolute path and dimensions. A failed capture returns the underlying diagnostic and exit status.
