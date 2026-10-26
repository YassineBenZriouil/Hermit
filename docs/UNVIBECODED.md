# UNVIBECODED.md

Rules for AI coding agents. Read before generating or editing any UI, copy, or style code.

Why this exists: unspecified design decisions get filled with the statistical average of training data. That average is the "AI look". This file replaces the average with decisions.

Placement: save as `AGENTS.md` (or reference it from `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`). Re-read it at the start of every session and before every UI task.

## 0. Precedence

1. The user's explicit instruction in the current task.
2. The project's `DESIGN.md` and token files (section 2).
3. This file.
4. Framework, kit and platform defaults. Never the source of a decision.

Hard bans below can only be lifted by (1), (2), or a mode file the user explicitly turns on that names each ban it lifts (for example `SHADCN-THIS.md`). If a banned pattern is the only reasonable option, say so and explain why before using it. No silent exceptions.

## 1. Workflow (in order, no skipping)

1. Read `DESIGN.md` and the token files. If missing, create them (section 2) before any UI code.
2. State the design direction in 2 to 4 lines: one of Swiss/editorial, brutalist, industrial-mono, organic, clean-product (or a named blend), plus who the user is and the one job of this view.
3. Reuse existing components. Extend before creating. Read 2 existing views first and match them.
4. Build every state, not only the happy path (section 8).
5. Run the checks (section 15). Fix. Report the result in 1 line.

## 2. Token lock

Create or update these before writing UI. Components never contain raw values.

- Colors: max 3 to 4 brand colors plus neutrals. Each token has a name, a role, and the foreground/background pairs it is allowed with, with APCA Lc recorded.
- Type: 1 to 2 families, a defined scale (ratio, sizes, line heights, weights), named roles (display, heading, body, mono, caption).
- Radius: one scale of 3 values max (for example 0, 4, 12). Pick one as the default. Not "maximum rounding everywhere".
- Shadow: 0 to 2 levels. Flat is a valid answer.
- Spacing: one scale (4 or 8 base). Every padding, margin, gap comes from it.
- Motion: named durations (for example 120, 200, 320 ms), named easings, and a rule for when each applies.
- Breakpoints or size classes, layering (z-index) scale, max content width.

### Global colors

All colors live in one place (one tokens or theme file). Never inline a hex, rgb, hsl, or one-off color value in a component.

If no existing token fits the need:

1. Add a new token to the global colors file.
2. Give it a semantic name (`surface-raised`, `danger-text`), not a visual one (`blue-3`).
3. Record its role and its allowed pairings with contrast values.
4. Reference it by name.

Never fork or shadow a token locally.

## 3. Hard bans: color and effects

- Purple, indigo, or violet to blue gradients. Indigo or violet as the default accent.
- Cyan, violet, or lime neon on dark.
- Gradient text on headings, metrics, or buttons.
- Glassmorphism, background blur as decoration, frosted sticky bars.
- Glow on borders, buttons, cards, or avatars. Colored shadows.
- Gradient blobs, aurora orbs, mesh backgrounds, noise overlays as filler.
- Dotted-grid or grid-line backgrounds as decoration.
- Dark mode as the default unless requested. If both themes ship, tokens are defined for both, not inverted by filter.

## 4. Hard bans: typography

- Inter, Roboto, Arial, Helvetica, Poppins, DM Sans, Geist, or the bare system font as the chosen face. The system font is allowed only as the fallback behind a chosen face, or when the brief demands zero font loading (state that).
- Space Grotesk + Instrument Serif, or any serif-italic accent pairing.
- Italic or serif "accent word" inside a sans heading.
- ALL-CAPS tracked-out section labels and eyebrows above headings.
- Gradient or outlined text as decoration.
- More than 2 families. More than 4 sizes on one view without a reason.
- Body text under 16px (or the platform's equivalent default body size). Line length outside 45 to 75 characters. Line height under 1.4 for body.
- Fonts loaded with no loading strategy and no fallback metrics (causes layout shift or invisible text).

## 5. Hard bans: layout

- Centered hero with a pill badge above the main heading.
- Three feature cards in a row with icon on top.
- Bento grids as the default way to show features.
- Icon inside a tinted rounded square (the "icon chip").
- Cards nested inside cards.
- Colored left-border stripe on cards (3 to 4px accent).
- Numbered "1, 2, 3" step sequences as a default pattern.
- Stat banner rows and four-KPI dashboard headers by default. Show the one number the user acts on.
- Logo walls, "Trusted by" rows, and testimonial carousels without real data.
- Navigation with emoji as icons.
- Everything centered. Pick an alignment axis and hold it.
- Identical padding and gap on every section. Rhythm needs variation, pulled from the scale.
- Full-width content with no max-width container on wide screens.
- Unintended horizontal scroll at any supported size (except intentional carousels and tables with a stated reason).

## 6. Hard bans: components and style

- Gray 1px border + soft drop shadow as the default card. Cards default to borderless, separated by space, tone, or a rule. Use a border only when it does a specific job (state, grouping in a dense table, input affordance).
- Any UI kit or theme used unmodified. Change color tokens, radius, shadow depth, and type before first use.
- Fully pill-shaped buttons and inputs by default.
- Hover or press lift (raise + bigger shadow) on cards and buttons.
- Hover, focus, press, or active states that do nothing, or that only exist for decoration.
- Bounce, elastic, or spring overshoot easing on UI chrome.
- Same fade-in applied to every element.
- Default focus indicator left unstyled, or removed with no replacement. Every interactive element gets a deliberate focus style.
- Fake data presented as real: invented customers, logos, quotes, ratings, user counts, "10,000+ teams". Use clearly marked placeholders or real content.
- Placeholder people: John Doe, Jane Smith, Acme, Lorem ipsum in anything shipped.

## 7. Hard bans: icons

- Feather, Lucide, Heroicons Outline, Material Rounded, or any default icon set used unmodified. Pick one icon set with a sharp or angular character (or customize stroke terminals and corners) and apply it everywhere with one stroke weight and one size grid.
- Emoji as functional icons anywhere outside casual chat or notification copy.
- Icon-only buttons with no accessible name and no tooltip or label.
- Mixed icon styles on one view.
- Icons that restate the label next to them ("Settings" + gear on every row) when they add no scanning value.

## 8. States and structure

Every view ships with all of these, designed, not defaulted. Keep a state matrix in `DESIGN.md` per major view.

- Loading, empty (first use), empty (no results), error (recoverable), error (fatal), offline, partial data, long text, very long text, permission denied, success.
- Right-to-left and long-translation safe: use start/end (logical) properties, not left/right. Test with a language that expands text and one that flips direction.
- Banned loading: gray shimmer skeleton as the only treatment; a bare centered spinner with no label or context.
- Banned empty states: stock illustration (person + laptop + abstract shapes). Build something specific to the product, or use plain text with one clear next action.
- Banned toasts: icon-less, one fixed corner, same style for success, warning, and error. Toasts must differ by severity, be dismissible, and not carry the only copy of critical information.
- Banned confirmations: the platform's default system alert, confirm, or prompt dialogs. Use the app's own dialog or inline pattern. Destructive actions say exactly what will be lost and name the verb on the button ("Delete 14 expenses"), not "OK".

## 9. Forms

- Every input has a persistent visible label. Placeholder is never the only label.
- Floating labels only with a stated reason.
- Submit buttons show a loading and disabled state during async work, and the button itself morphs (label, width, progress). Do not swap it for a spinner.
- Validate on blur and on submit. Errors sit next to the field, say what to do, and are tied to the field for assistive technology.
- Correct input type, keyboard type, autofill hint, and return-key action on every input.
- Touch targets at least 44x44 (points or px; 24x24 absolute minimum on dense pointer-driven UI).
- Never lose user input on error, navigation, reload, or the app being backgrounded.

## 10. Motion

- One well-orchestrated entrance sequence beats scattered micro-interactions.
- Banned: default ease-in-out on everything; fade-in-up on scroll for every section; spinner replacing a button; parallax as decoration.
- Use only the named durations and easings from the token file. Animate `transform` and `opacity`. Never animate layout properties.
- Every animation answers: what changed, where did it go, what can I do now. If none, delete it.
- Respect the reduce-motion setting with a real alternative (instant state change, not a broken layout).
- Nothing blocks input for more than 300 ms. Nothing loops forever without a user-visible reason.

## 11. Accessibility (not optional)

- Contrast: check with APCA, not by eye. Targets: body text Lc 75 minimum (Lc 90 preferred), large or bold headings Lc 60, non-text UI and placeholder Lc 45, spot text Lc 30. Also keep WCAG 2 ratios at 4.5:1 text and 3:1 UI where the product has a compliance duty.
- Never use color alone to carry meaning (error, status, chart series).
- Full keyboard (and switch / screen reader) path for every flow. Visible focus. Logical order. No focus traps.
- Native semantics: real buttons for actions, real links for navigation, labelled inputs, headings in order, one main heading per view. No pressable plain containers.
- Accessible names on every control. Alt text that describes purpose; decoration hidden from assistive technology.
- Respect the user's reduce-motion (section 10), color scheme, increased contrast, and text size settings, up to 200% text size.

## 12. Copy

Banned punctuation:

- Em dashes and en dashes used as sentence breaks. Use periods, commas, or parentheses. Applies to UI copy, code comments, README text, commit messages, PR descriptions, and chat replies.

Banned words and shapes:

- seamless, game-changer, revolutionize, effortless(ly), transformative, unlock, empower, streamline, reimagine, supercharge, elevate, leverage, robust, cutting-edge, next-generation, "in today's fast-paced world", "take X to the next level", "Say goodbye to X".
- "Not just X, but Y" and "More than a X, it's a Y".
- Perfectly parallel triplets. Every sentence the same length. Symmetric slogan pairs.
- Exclamation marks as enthusiasm. Emoji in product copy.
- Generic CTAs: "Get started", "Learn more", "Submit", "Click here". Name the outcome: "Add expense", "Export as MP4".
- Error copy that blames or shrugs: "Something went wrong", "Oops!". Say what failed, why if known, and what to do next.

Write it the way the actual user talks:

- Contractions. Plain verbs. One concrete detail or number. Uneven sentence lengths. A little hesitation is fine.
- Test: would a real customer say this out loud? If no, rewrite.
- Unless the string is a documented tagline.
- Sentence case for UI labels. Consistent term for each concept across the product (never "project" on one view and "workspace" on another).
- Microcopy is part of the system. Do not invent it silently. If copy is unknown, mark it `TODO(copy)` and ask.

## 13. Spacing and structure

- No arbitrary values: a padding of 13, a margin of 7, a width of 437, a font size of 17, a z-index of 9999. If the scale lacks the value, extend the scale or change the design.
- Max-width container on wide screens for text and forms.
- Responsive by content, not by device list. Test at the smallest and largest supported sizes and two in between.
- Use the layout system's gaps, not margin hacks.
- No magic numbers in code comments or styles without a named constant.

## 14. Code hygiene for UI

- Native semantic elements first, accessibility attributes only to fill gaps.
- No inline styles except dynamic values.
- No style-priority overrides (`!important` and equivalents) outside a documented reset.
- Components take tokens and variants, not free-form color or size props.
- No new dependency for a UI problem a few lines of styling solves. No icon, font, or animation library added without saying why.
- Images: declared dimensions, lazy or deferred loading where offscreen, efficient formats. No layout shift.
- Respect the existing structure and naming. Match nearby code before improving it.

## 15. Self-check before shipping

Run the output against sections 3 to 14.

1. Any hard ban present and not justified: fail. Revise.
2. Score yourself 0 to 100 on: direction is visible, tokens only, states complete, contrast checked, copy sounds human, keyboard and screen reader work. Below 80: revise, do not ship.
3. The squint test: blur the view. Is there one clear focal point and a clear order? If not, revise.
4. The swap test: replace the logo with a competitor's. If nothing else needs to change, the design is generic. Revise.
5. Report in this format, 5 lines max: direction chosen, tokens added or changed, exceptions taken with reasons, checks run, anything unverified.

### Fast checks (run from repo root, adapt paths and patterns to the stack)

```bash
# dashes in source, copy, docs
rg -n '[—–]' src docs README.md

# banned color and effect words
rg -n -i 'indigo|violet|blur|gradient|glow' src --glob '!**/tokens/**' --glob '!**/theme/**'

# raw color values outside the token files
rg -n '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(' src --glob '!**/tokens/**' --glob '!**/theme/**'

# banned fonts and default system dialogs
rg -n -i "inter|roboto|arial|helvetica|poppins|alert\(|confirm\(|prompt\(" src

# focus indicator removed
rg -n -i 'outline(-none|: *none|: *0)|focusable *= *\{?false' src

# banned copy
rg -n -i 'seamless|game.?changer|revolutioniz|effortless|transformative|unlock|empower|streamline|reimagine|supercharge|leverage|cutting.edge|lorem|john doe' src
```

## 16. Maintenance

- This list rots. When a new tell shows up in review, add it here the same day with the rule and the fix.
- When a rule is repeatedly overridden for good reasons, move the exception into `DESIGN.md` and narrow the rule.
- Keep each rule testable. If it cannot be checked by a grep, a screenshot, or a yes/no question, rewrite it.
- Do not grow this file past what the agent reliably reads. Move long reference material to `docs/` and link it.

## 17. Logos and marks

An AI asked for "a logo" draws the category's clip art next to the name in a gradient. That is the vibecoded mark. Applies to the logo, app and site icons, and social images.

Hard bans:

- The category glyph as the mark: a shield or padlock for security, a leaf for green, a lightning bolt, a rocket, a sparkle or brain for AI, a globe, a generic hexagon, an infinity loop, connected nodes.
- A stock icon from the UI icon set used as the logo. The logo is drawn, not imported.
- Gradients, glows, bevels, glass, drop shadows, or blur filters inside the mark.
- A letter in a tinted rounded square or circle as the default answer.
- Framework or template default icons left in the project.
- Swooshes, orbiting rings, interlocking circles, and abstract blobs that mean nothing.
- More than 2 colors, or any color outside the token file.

Requirements:

1. One idea, specific to this product, written in one line in `DESIGN.md` ("the mark is X because Y"). If the idea can't be stated, there is no logo yet.
2. Drawn on a grid (16 or 24 units) with whole-number coordinates. Corners, stroke caps and weight match the design system's radius and icon rules.
3. Reads in one flat color at 16px. Check it at 16, 32 and 512 px before shipping.
4. Follows the theme: drawn in the current text color or tokens in the product, with a light and a dark version where the platform shows icons on both.
5. One vector source. Every place the mark appears uses the same drawing; raster sizes are exported from it.
6. The wordmark uses the project's own type family. No new font for the logo.
7. Next to a visible name the mark is hidden from assistive technology. Alone, it carries an accessible name.
8. Swap test: put a competitor's name next to it. If it still fits, it's generic. Redraw.

Fast check:

```bash
# gradients and filters in vector marks and icons
rg -n -i 'gradient|filter|blur' --glob '*.svg' .
# stock glyphs used as the mark
rg -n 'Shield0?[0-9]*Icon|LockIcon|SparklesIcon|RocketIcon' src
```
