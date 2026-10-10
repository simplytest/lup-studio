# Frontend Clean Code Rule: HTML Separation & HAR Recipe Preservation

## 1. Component Architecture (Controller / Template Separation)
Whenever working in or reviewing a frontend component (`src/frontend/components/**`):
1. **Check Clean Code Compliance**: Check whether the component has its HTML markup isolated into a `<component>.template.js` file.
2. **No Inline HTML**: Controllers (`.js`) must not embed multi-line HTML markup templates inside their logic.
3. **Refactor Promptly**:
   - Ask / notify briefly, then refactor HTML into `<component>.template.js`.
   - `<component>.template.js` must contain pure template rendering functions returning HTML strings, escaping dynamic values via `escapeHtml`.
   - `<component>.js` imports the template function and handles events, state, and API requests.

## 2. Script Save As: Preserve HAR Recipe (Kochrezept)
Whenever duplicating or saving a script under a new name ("Save As"):
1. The recipe (`har_recipe` in PostgreSQL and `<stem>.har.recipe.json` on disk) must be fully copied.
2. If DB lacks the recipe, check disk `<orig_stem>.har.recipe.json` as a fallback.
3. Update `target_script_name = new_name` and `generated_content_hash = sha256(content)`.
4. Keep the source HAR reference (`source_har_id`, `source_har_file`) so HAR Studio can re-open and regenerate it.
5. Copy companion files (`.har`, `.original.har`, `.events.json`, `.har.manifest.json`).
