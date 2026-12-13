# Color picker mode

Require an image path and a JSON points file shaped `{ "points": [{"x": 0, "y": 0}] }`, then run:

```bash
node <skill-dir>/bin/web-inspector.js color-picker --image "<path>" --points "<json-path>"
```

Use coordinates only when their semantic target in the image is known. Return stdout and stderr verbatim and state a non-zero exit code.
