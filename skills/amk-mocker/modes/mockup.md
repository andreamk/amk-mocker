# Mocker — Mockup mode

Use the active mockup for reading, discussion and edits.

---

## Browser-backed inspection

Use `amk-web-inspector` whenever accurate rendered-page data is needed in READ, DISCUSS, or MODIFY. Call its corresponding mode for standalone HTML capture, screenshots, rendered DOM/computed styles, or image color sampling. When inspecting an original page marked `auth: true` in `descriptor.json`, pass its URL as a protected boundary. For older pages without `auth`, ask whether login is required before accessing the original URL. Do not recreate those operations with Mocker scripts.

### Where to store external reference captures

This applies to standalone HTML and screenshot captures made through Web Inspector when the source is an external URL (from the descriptor's `references` field, or any URL the user cites for inspiration).

Store them under `<mockup_dir>/references/<slug>/`. References are shared across all variants — never write captures inside `vN/`, which holds only the variant's own snapshot files + `change.json`.

**Reuse before recapturing.** Before invoking a capture tool on an external URL, check whether `<mockup_dir>/references/<slug>/` already contains the artifact you need (e.g. `page.html`, `page.png`). If yes, reuse it — do not re-run the capture. Re-capture only when the user explicitly asks for a fresh snapshot.

`<slug>` is the source URL's host and path, lowercased, with dots and slashes turned into hyphens (query/fragment ignored).

| URL | slug |
| :--- | :--- |
| `https://stripe.com/` | `stripe-com` |
| `https://stripe.com/pricing` | `stripe-com-pricing` |
| `https://www.linear.app/method` | `www-linear-app-method` |

---

## Step 1: Resolve the active mockup

Use the most recent activation. If the selection is missing, follow the router's folder procedure. Resume this prompt only if the user selected an existing mockup. If they created one, stop after `--new`.

Read `<mockup_dir>/descriptor.json` to hold `intent` and `pages` (the project's pages, in order — entry `i` is `master/page<i>.html`). If the read fails, print `Active mockup folder not found: <path>. Invoke amk-mocker with --set to pick another.` and stop.

## Step 2: Classify the user's prompt

Take the user's prompt from the request. Classify the intent into exactly one of three buckets. Use semantic understanding of intent — **do not pattern-match on verbs or language-specific keywords**. The skill must work in any language.

| Bucket | When it applies |
| :--- | :--- |
| **READ** | The user is asking about the current state of the mockup (a colour, a font, a count, a piece of copy, the structure of a section). |
| **MODIFY** | The user is explicitly requesting a concrete change to be applied, with a specific target. |
| **DISCUSS** | The user is expressing an opinion, hypothesis, doubt, open-ended design question, or anything ambiguous. |

**Fallback rule:** when in doubt → DISCUSS. Never MODIFY unless the intent is unambiguous. Creating an unwanted variant pollutes the history; chatting is reversible.

Then branch on the bucket.

---

## READ branch

1. From the user prompt, identify which page(s) and which file(s) hold the answer (HTML for structure / copy, CSS for colours / typography / spacing, descriptor for intent). When the project has multiple pages, work out which `page<i>.html` the question is about from the `pages[]` descriptions; if unclear, ask.
2. Run `node "<skill-dir>/bin/mocker.js" project-info --mock "<mockup_dir>"`. Read `page<i>.html` from `top.path` and the base CSS from `master.path`. When `top.variant` is `master`, use only the master files. Otherwise read the shared `css/overrides.css` and `js/overrides.js` from `top.path`. Resolve assets from the newest variant containing them, falling back to `master/`.
3. Read the file(s) and answer the user's question in chat. Cite specific values (e.g. `--primary: #ff8c00`, `font-family: Inter, sans-serif`).
4. **Do not write any file.** End the response with the marker re-emitted so the active mockup survives compact:
   ```
   ACTIVE_MOCKUP: <folder-name>
   ```

By default, styling/colour answers are based on the **source CSS**, not the rendered DOM. State this if relevant. When the user asks for the *rendered* appearance, or when the source CSS isn't enough to answer (e.g. value depends on `var(--x)` resolved at runtime, or on a media query, or on JS-injected styles), call Web Inspector DOM inspection with `cssProps` on the relevant page's `url` (from the descriptor's `pages[]`), or on the viewer URL of the variant page (`http://<viewer-host>/m/<folder-name>/view/<layer>/page<i>.html`).

---

## DISCUSS branch

1. Reply in chat. Stay focused on the design topic raised by the user. Use `descriptor.json`'s `intent` and the `pages[]` descriptions to ground the conversation.
2. If the user's message contains a **concrete actionable proposal** (e.g. *"il border radius andrebbe più grande"*), end the response with a confirmation question in the user's language. Suggested form:
   - Italian: *"Posso applicarla come variante? Procedo?"*
   - English: *"Want me to apply this as a variant?"*
3. **Do not write any file.** End the response with the marker:
   ```
   ACTIVE_MOCKUP: <folder-name>
   ```

---

## MODIFY branch — variant write procedure

Each variant is a complete snapshot of the diff from master. It always holds the shared override files (`css/overrides.css`, `js/overrides.js`) plus one HTML file per project page (`page1.html`, `page2.html`, …) — the full state lives on the variant itself. **The CSS/JS overrides are shared across all pages**: a cross-page refactor (a component scattered over several pages) is a single edit to `css/overrides.css`. Per-page markup changes go to that page's `page<i>.html`.

One gate first:

- **Ambiguity:** if *what* to change — or, in a multi-page project, *which page(s)* — is unclear, go to DISCUSS, emit the `ACTIVE_MOCKUP: <folder-name>` marker, stop.

### 1. Scaffold the new variant

Use the **new-variant tool** — the first action of this branch. It returns the variant `path` and the `files` it wrote (the shared overrides + every `page<i>.html`, all carried forward, `change.json` seeded). Edit those files; they are your view of current state.

### 2. Read what you need

The full state is in `v<N+1>/` — the files in the scaffold output's `files`. Edit them.

- CSS: read `master/css/*` for the **actual selectors** (classes like `.h-display`, `.lead`). Edit `v<N+1>/css/overrides.css`; rules must match or beat master specificity. This is the place for **cross-page** changes — it applies to every page.
- JS: edit `v<N+1>/js/overrides.js` (also shared across pages).
- HTML: edit the specific `v<N+1>/page<i>.html` for the page whose markup changes. Leave the other pages' HTML as the carried-forward copy.
- Asset replacement: reuse the **same filename** as the asset being shadowed (find it in `master/img|fonts` or the variant that last shadowed it).

### 3. Apply the change with Edit on the scaffolded files

The scaffold laid down the shared overrides + every `page<i>.html`; edit them in place — they are the variant's full state.

- New rule/markup → add it.
- Changed value → edit it in place.
- A property returning to its master value → **remove that line**.
- A whole text type returning to master → neutralize its file: **CSS/JS → leave zero bytes**; **a page's HTML → replace its body with a copy of that page's `master/page<i>.html`**.

**Verify CSS overrides applied.** When in doubt about specificity, after editing run Web Inspector DOM inspection with `cssProps` on `http://<viewer-host>/m/<folder-name>/view/v<N+1>/page<i>.html` (the affected page) and check the computed value matches. If it doesn't, fix specificity in the same variant — don't stack a new one.

### 4. Reconcile `change.json`

The scaffold seeded `v<N+1>/change.json` from the previous variant — `changes[]` is the cumulative diff from master, each entry carrying its **origin value**. Reconcile it:

1. Apply the new modification to `changes[]` (kept cumulative vs master):
   - returns an aspect to its **origin/master value** → **remove** that entry;
   - changes an aspect already listed → **update** the entry, keeping the origin value and replacing only the final value;
   - introduces something new → **add** an entry.
2. Set `step_summary` to what *this* variant changes relative to the previous one — the delta of this step, not the whole state.

Each entry's `summary` is specific enough to support the merge — name the element and what changed (e.g. `.pricing-card border-radius 4px → 10px`, `comparison section moved below the hero`). For an `html_replace` in a multi-page project, name the page in the `summary` (e.g. `page2 (pricing): comparison moved below the hero`) since `file` points at `page<i>.html`. Fall back to comparing against master only when the previous `change.json` is missing or unreliable.

Schema (inline — do not read the template file):

```json
{
  "step_summary": "<what this variant changes relative to the previous one>",
  "created_at": "<ISO 8601 UTC timestamp>",
  "changes": [
    {
      "type": "<css_overrides | js_overrides | html_replace | asset_replace>",
      "file": "<path relative to the variant folder, e.g. css/overrides.css>",
      "summary": "<free-text description of this single change>"
    }
  ]
}
```

Field rules:

- `step_summary` — the delta of this variant vs the previous one.
- `created_at` — overwrite the seeded value with an ISO 8601 UTC timestamp computed now.
- `changes[]` — cumulative diff from master, one entry per logical change, reconciled to final values.
  - `type` — closed set: `css_overrides | js_overrides | html_replace | asset_replace`.
  - `file` — path relative to the variant folder (e.g. `css/overrides.css`, or `page2.html` for a per-page HTML change).
  - `summary` — free-text description of the single change; specific (the element and what changed; name the page for an `html_replace` in a multi-page project).

### 5. Reply

End the response with the marker (so the active mockup survives compact) and a structured summary:

```
ACTIVE_MOCKUP: <folder-name>
Created variant v<N+1>:
  <mockup_dir>/v<N+1>/change.json
  <mockup_dir>/v<N+1>/<each file written>
Summary: <one short paragraph describing what changed and why>
```

### Constraints you must respect

- One user prompt = at most one new variant (which may touch the shared overrides and/or one or more pages' HTML).
