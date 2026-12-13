# Mocker — Open a folder

Use the `project-info --folder` result from the router.

- `mockup` — activate `folder` directly.
- `root` — use the returned `folders`, newest first. With one, offer to open it or create a new mockup. With several, let the user choose, four at a time, or accept any exact name in the list. With none, offer to create a mockup here.
- `missing` — offer to create the folder with the first mockup.

For an existing selection, follow activation with the chosen folder name. For creation, continue with `--new` using the resolved `mockups_root` without asking for the folder again. Only confirmed creation writes to disk. On cancellation, keep the previous selection.
