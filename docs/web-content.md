# amk-web-content

Read the content of a web page as Markdown, after JavaScript has run and with visible iframes inlined where they appear. Content already in the page but hidden, such as collapsed accordions and inactive tabs, is included; content loaded only on interaction is not. This bridge uses [Web Inspector](web-inspector.md); its [instructions](../skills/amk-web-content/SKILL.md) define the contract.

Example: `Use amk-web-content to read https://example.com`.

Requires `amk-web-inspector` version 2.0.0 or later. Failures return the diagnostic and exit status.
