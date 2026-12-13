# amk-dom-inspector

Inspect nodes and computed styles from a rendered page. This bridge uses [Web Inspector](web-inspector.md); its [instructions](../skills/amk-dom-inspector/SKILL.md) define the input and result contract.

## Use

Provide a URL and one or more CSS selector groups. Optionally request specific style properties, a result limit, preparation actions or protected URL boundaries.

Example: `Use amk-dom-inspector on https://example.com to inspect the button elements and their color`.

## Requirements and result

Requires `amk-web-inspector` version 2.0.0 or later.

The result is the underlying JSON describing matched elements and requested styles. Broad style requests and large result sets should be narrowed to the question being investigated. Failures return the diagnostic and exit status.
