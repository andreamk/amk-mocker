# Page-preparation actions

Use `--actions <json-path>` when inspection requires opening toggles, menus, accordions, tabs, or expandable rows first. Write a temporary JSON file:

```json
{
  "actions": [
    { "selector": ".accordion[aria-expanded=\"false\"]", "action": "click", "waitFor": ".accordion[aria-expanded=\"true\"]" }
  ]
}
```

`selector` is required and matches every element to click. Put the unsatisfied state in the selector so rerunning is idempotent; zero matches means the state is already satisfied. `waitFor` is optional and waits up to five seconds for a matching node to be attached. Only `click` is supported. Discover real selectors with DOM inspection rather than guessing them.
