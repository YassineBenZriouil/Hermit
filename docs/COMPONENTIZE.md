# COMPONENTIZE.md

Rules for AI coding agents. Read before writing or editing any UI, logic, or style code.

Why this exists: an agent that isn't told otherwise solves each request in place. It copies the card it saw two files ago, pastes the fetch logic again, and inlines the same class string a fourth time. Every copy drifts. This file makes reuse the default: everything is a component, and nothing is written twice.

Placement: save next to `UNVIBECODED.md` (usually `docs/`) and reference it from `CLAUDE.md`, `AGENTS.md`, or `.cursorrules`. Re-read it before every task that adds code.

## 0. Precedence

1. The user's explicit instruction in the current task.
2. The project's `CLAUDE.md`, `DESIGN.md`, and existing component library.
3. This file.
4. Framework and library defaults.

## 1. Workflow (in order, no skipping)

1. **Search before you write.** Before adding a component, hook, helper, type, constant, or style, search the codebase for one that already does the job (by name, by markup, by the class string, by the API path). Report what you found in one line.
2. **Reuse it** as the surrounding code does.
3. **Extend it** if it almost fits: add a variant or a prop to the existing one. Don't fork it.
4. **Extract it** if the same thing now exists in two places, including the one you're about to write. Move it to its shared home first, then use it from both places in the same change.
5. **Create it** only when nothing exists. Put it where the next person will look for it (section 4), and build it to stay (section 2).
6. Run the checks in section 10. Report the result in one line.

## 2. Build to stay, not to demo

Every requested piece is permanent and will be reused. "Add a button here" means build the button once, properly, so the next screen that needs it just imports it.

- **Its own component in its shared home** (section 4) from the first copy, not inline markup in the screen that asked for it. Same for logic: a fetch, formatter, or rule asked for once goes straight into a hook or `lib/`.
- **Free of the screen it first lands on.** It takes props and emits callbacks. It doesn't read that screen's state, route params, or store slice directly.
- **Real, not placeholder.** Tokens for style, copy from i18n or constants, a real handler, and all its states (loading, disabled, error, pressed) plus accessibility. No `onPress={() => {}}`, `// TODO`, stub data, or "temporary" version. Fake data waiting for a backend lives only where the project's `CLAUDE.md` says (for example one mocks file), never inline.
- **Portable, not configurable.** Don't add variants, sizes, or options nobody asked for (section 6). Reusable means it can move, not that it can do everything.
- **Exception:** the user explicitly asks for a throwaway prototype or spike. Say so in one line when you take it.

## 3. What must be a component (or a hook or helper)

- **Every repeated piece of UI.** If markup with the same structure appears twice, it's a component. Cards, rows, list items, section headers, empty states, badges, form fields with their label and error.
- **Every screen section.** A page file composes named sections (`<Hero />`, `<Pricing />`, `<Faq />`). It doesn't hold 400 lines of raw markup.
- **Every repeated piece of logic.** Data fetching, form state, validation, formatting, permissions, storage. Logic lives in hooks (`useContactForm`) or plain functions (`formatPrice`), never pasted into two components.
- **Every repeated value.** Colors, spacing, durations, breakpoints, API paths, storage keys, route names, copy strings used twice. They live in tokens or constants files, referenced by name.
- **Every repeated type.** One type per concept (`User`, `Invoice`), declared once and imported. No local copies with one field renamed.
- **Every icon and the logo.** One `Icon` wrapper, one `Logo` component. Not raw SVG or the icon library's component pasted with its props in every file.

## 4. Where things live

Follow the project's existing structure first. If there isn't one:

- `components/ui/`: primitives with no product knowledge (Button, Input, Dialog).
- `components/`: product components built from primitives (`ThreatCard`, `ContactForm`).
- `sections/` or `features/<name>/`: screen sections and feature folders.
- `hooks/`: shared hooks. `lib/`: pure helpers, constants, types.
- One component per file, file named after the component. A small private subcomponent may share the file only if nothing else uses it.
- Export from one place. Never import the same thing from two different paths.

## 5. Hard bans: redundancy

- Copy-pasting a component, block, or function and changing a few lines. Extract, then vary with props.
- Two components that do the same job under different names (`UserCard` and `ProfileCard` with the same layout).
- A long class string, style object, or animation config repeated in more than one place. Make it a variant, a component, or a token.
- The same fetch, query key, endpoint string, or response mapping written in more than one component.
- The same validation rule written twice (once on the client form, once in a helper). One rule, imported.
- Hard-coded copy, numbers, or colors that already exist as a constant or token.
- Dead code: unused components, props, exports, variants, styles, and commented-out blocks. Delete them. Git has the history.
- "Utils" files that collect unrelated functions. Group helpers by what they're about.
- Re-implementing what an installed library or the platform already does (date formatting, debounce, deep clone, class merging).

## 6. Hard bans: bad components

Componentizing badly is its own kind of redundancy. These are also banned:

- **Prop explosion.** A component with a dozen boolean flags (`isSmall`, `isCompact`, `hideIcon`, `isSpecialCase`) that each fork its markup. Use a `variant` or `size` prop with named values, or compose with children.
- **God components.** One component over roughly 200 lines, or one that fetches data, holds form state, and renders three different layouts. Split it.
- **Wrapper-only components** that rename props and pass everything through with no added meaning.
- **Free-form style props** (`color="#f00"`, `padding={13}`) on product components. Components take variants and tokens, not raw values.
- **Components that reach outward.** A component reading another component's internals, or a primitive importing product code. Data flows down through props; events flow up through callbacks.
- **Duplicated state.** The same value stored in two places and synced with effects. Keep one source and derive the rest.

## 7. Component contract

Every shared component:

- Has one job you can say in one sentence.
- Takes typed props with sensible defaults. No `any`.
- Accepts the project's style or class pass-through for layout from the parent, and passes through native attributes where it renders a native element.
- Owns all its states (loading, empty, error, disabled) instead of making each caller rebuild them.
- Is accessible on its own: labels, roles, focus. Callers shouldn't have to patch it.
- Has a test or story if it holds logic (a branch, a loop, a parser, a formatter).

## 8. Composition over configuration

- Prefer `children` and slots (`header`, `footer`, `actions`) over props that describe layout.
- Prefer small pieces that combine (`Card`, `CardHeader`, `CardContent`) over one component with a config object.
- Follow the UI library's documented composition style rather than wrapping elements in extra containers.

## 9. When editing existing code

- When you touch duplicated code, fix the duplication in the same change: extract, then replace every copy, including the ones you didn't come for. Grep for all of them first.
- When you change a shared component, check every caller still works. Search its usages; don't assume.
- Moved or merged code keeps its error handling, validation, and accessibility.
- Don't leave the old version behind "for now". Delete it in the same change.

## 10. Self-check before shipping

1. Did I search before creating anything new? Name what I reused.
2. Is everything I added a real, screen-independent piece someone could import elsewhere today? No placeholders or stubs.
3. Does any markup, logic, value, or type I wrote now exist twice? If yes, extract.
4. Is every page a composition of named sections and components?
5. Any component over about 200 lines, or with more than 3 boolean props? Split or use variants.
6. Did I leave dead code, unused exports, or commented-out blocks? Delete them.
7. Report in 3 lines max: what was reused, what was extracted or created, anything left duplicated and why.

### Fast checks (run from repo root, adapt paths)

```bash
# duplicate blocks across files (jscpd: copy/paste detector)
npx jscpd src --min-lines 6 --reporters console

# unused files, exports, and dependencies
npx knip

# long files that are probably god components (adapt the extension)
find src -type f -exec wc -l {} + | sort -rn | awk '$1 > 200' | head

# long style or class strings repeated across files
rg -o -N '"[^"]{60,}"' src | sort | uniq -cd | sort -rn | head

# hard-coded URLs outside the endpoints / constants files
rg -n "['\"]https?://" src

# commented-out code (adapt the comment marker and keywords to the language)
rg -n '^\s*(//|#)\s*(const|let|var|def|function|return|import|class|<)' src
```

## 11. Maintenance

- When a new kind of duplication shows up in review, add the rule here the same day with the fix.
- Keep each rule testable by a grep, a tool, or a yes/no question.
