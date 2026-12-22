# Styling, state and locating elements

Source of truth: `ui/styles/style.css` (entry, `@utility`, `@source`), `ui/styles/theme/`
(tokens, split by type — `colors.css`, `spacing.css`, `breakpoints.css`, `typography.css`,
`effects.css`, `z-index.css`, `vars.css`, `specs.css`, imported via `index.css`),
`ui/styles/base.css` (element defaults, replaces Bootstrap's reboot), `ui/styles/vendor.css`
(the handful of selectors with no JSX element to carry them), and
`ui/testing/tailwind/canonical-classes.mjs` / `ui/testing/tailwind/class-hooks.mjs`.

There is no SCSS and no Bootstrap left anywhere in `ui/` (`find ui -name '*.scss'` is empty; neither
HTML entry links anything but `style.css` and the FontAwesome CDN sheet). Every class in `ui/`
markup is a Tailwind utility, a `ui-*` composition class, one of a small fixed allowlist (`sim-ui`,
`<spec>-sim-ui`, `group`/`peer` and their named forms, FontAwesome's `fa`/`fas`/`far`/`fab`/`fa-*`,
and the two react-tooltip class-as-theme names), or a `data-testid`/`data-*` used only by tests and
tools. That is a convention here, not yet an enforced gate — see "The gates" below for exactly what
runs and what does not.

## 1. Styling with Tailwind

Reach for a **named utility** first, including its variants and `!`-free forms. Arbitrary values
(`bg-[#123456]`, `text-[rgb(0,0,0)]`, `p-[10px]`) are a last resort, not a shortcut:

- **No arbitrary colours.** Every colour is a `--color-*` token in `ui/styles/theme/colors.css`'s
  `@theme static { … }` block, so it renders as `bg-primary`, `text-danger`, `border-surface-border`,
  and so on. If the colour you need has no token, add one to `@theme static` (named by role or hue,
  e.g. `--color-grey: #808080`) rather than writing `bg-[#808080]` — never drop a declaration because
  no token exists yet either; a missing visible property is a bug, not a simplification.
- **No arbitrary spacing where a scale step exists.** Tailwind's spacing scale in this repo is
  _dynamic_: any multiple of `0.25` is a legal step, so `p-1.25` is exactly 5px and `w-4.5` is 18px.
  Convert a source px value to its **exact** step (`gap-[4px]` → `gap-1`, `10px` → `p-2.5`, `5px` →
  `p-1.25`, `18px` → `w-4.5`) rather than writing `[Npx]` — see §7 for why a rounded/nearest
  conversion is not acceptable here. Keep a literal `[Npx]` only when no step lands on the value
  exactly, and prefer a token over a repeated arbitrary value. `1rem` is 14px at every width
  (`ui/styles/base.css`'s `--font-size-root`), so a converted step follows the root everywhere — a
  size the JavaScript relies on (the timeline, the log runner's virtual list) is pinned to an exact
  px value with a named `@theme` token instead, so it never scales with the root.
- **Canonical spelling only.** `node ui/testing/tailwind/canonical-classes.mjs` runs Tailwind's own
  `designSystem.canonicalizeCandidates()` — the same function IntelliSense's "the class X can be
  written as Y" lint uses — over every `className`/`clsx`/`*ClassName` string and every `@apply` in
  `ui/`, and fails if any token isn't already in its canonical form (`data-stuck:` not
  `data-[stuck]:`, `scrollbar-none` not `[scrollbar-width:none]`, a bare-number or named form over a
  bracket). Run it with `--write` to auto-fix, or `--json` for tooling.
- **CSS variables in class names.** Never write `-[var(--x)]`. If `--x` is a `@theme` token, use its
  named utility instead — `--z-index-*` tokens generate `z-<name>` directly (`z-dropdown`,
  `z-modal`), no paren form needed. For a non-token var, use the paren shorthand:
  `w-(--loader-width,60px)`, `text-(length:--btn-font-size)`. `var()` stays inside a class name only
  inside a genuine multi-term `calc()`/`min()`/gradient, or an arbitrary property (`[prop:…]`) that
  has no utility form.
- **No `clsx` for a static class list, but keep it on a const.** `clsx` is registered under
  `sortTailwindcss.functions` in `.oxfmtrc.json`, and oxfmt sorts **each argument separately** — an
  argument boundary is a sort barrier, so `clsx('text-red-500 flex', 'p-2 items-center')` formats to
  `clsx('flex text-red-500', 'items-center p-2')`, sorted within each group and never across them.
  On a `className` (or any attribute listed in `sortTailwindcss.attributes`) write one plain string
  instead: `className="flex items-center p-2 text-red-500"` gets a single canonical sort. The
  inverse holds for a **module-level const**, where a bare string is not sorted at all — there
  `clsx` is what makes the formatter look at it, so `const ROW_CLASS = clsx(…)`
  (`ui/features/gear/components/SelectorModal/ItemList.tsx`) must keep its call. Reach for `clsx`
  when an argument is conditional or a variable, never to wrap or line-break a fixed list.

Breakpoints are named tokens in `ui/styles/theme/breakpoints.css`: `sm md lg xl xxl xxxl fhd qhd uhd`
(`576px` through `3841px`; `fhd` is the legacy `1080p` 1921px cutover, kept as a layout breakpoint even
though the root font-size no longer changes there). All breakpoints are px, so they never depend on
the root.

**Spec themes are CSS variables, not per-spec CSS.** `ui/styles/theme/specs.css`'s `.sim-ui` block
declares `--color-primary`/`--color-primary-foreground` from `--theme-color`/`--theme-color-foreground`, and
17 per-spec blocks (e.g. `.dps-warrior-sim-ui { --theme-color: var(--color-class-warrior); … }` and
`.protection-warrior-sim-ui { --theme-color: var(--color-class-warrior); … }`, each with its own
background-image variable — TBC's pre-port `_sim.scss` gives every spec its own background even
where two specs of a class share `--theme-color`) set those variables. A component never needs a
spec-aware variant —
`bg-primary`/`text-primary`/`border-primary` already re-theme per spec because the sim root carries
the spec's class. Derived shades (`--color-primary-hover/-active/-dampened/-disabled`) are
`color-mix(in srgb, var(--color-primary) …)` in `@theme static inline` — `inline` because they read a
var that's re-declared lower in the tree (see `ui/styles/theme/colors.css`'s comment-free but
documented block; the `inline` flag matters here specifically because plain `@theme` would resolve
`var(--color-primary)` at `:root`, before `.sim-ui` re-declares it).

## 2. `ui-*` composition classes

When a component needs a reusable multi-utility recipe, or a rule keyed on a state/descendant
selector Tailwind's utility-per-property model can't express cleanly, it gets a `ui-<component>-<part>`
class in a co-located `.css` file, `@import`ed from `ui/styles/style.css` (see the long list of
`@import '../ui-kit/…/X.css'` lines there — one per component that has one). Example,
`ui/ui-kit/Chip/Chip.css`:

```css
@layer components {
	.ui-chip {
		@apply flex rounded-full border border-primary p-0 text-ui font-normal text-white …;

		&:hover:not([data-active]) {
			@apply bg-primary-dampened;
		}

		&[data-active] {
			@apply bg-primary;

			& .ui-chip-delete {
				@apply text-primary-foreground;
			}
		}
	}
}
```

Rules:

- **A `.css` file selects only `ui-*` classes** — attribute (`[data-active]`), pseudo (`:hover`,
  `::after`), and element/descendant parts are allowed _inside_ a `ui-*` rule, but the file may never
  target a semantic hook class, a `data-testid`, or a raw element selector at the top level. The two
  exceptions are `ui/styles/theme/specs.css` (the spec theme selectors) and `vendor.css` (see below).
- Built with `@apply`, unlayered classes stay unlayered (until the global element rules that used to
  fight them are fully gone); the file itself lives inside `@layer components` in the ones written so
  far, matching the layer order declared in `style.css:1`.
- No comments — including lint-disable directives — in any `ui/` `.css` file, same rule as `.ts`/`.tsx`.
- Names are `ui-<component>-<part-or-variant>` for both kit and feature components, so they can never
  collide with a retired hook name; tests never locate elements by them (see §5).
- `@utility` is reserved for a handful of atomic, non-component patterns where every carrier is
  enumerable and nothing else on any carrier sets the same properties. Only eight exist today, in
  five groups, all in `ui/styles/style.css`: `text-fluid-xl`/`text-fluid-5xl` (RFS-style fluid headings), `interactive`
  (cursor + user-select), `icon-sm` (a fixed icon box), `focus-ring`/`focus-ring-inset` (the
  outline-based focus treatment), and `active-underline`/`fade-in-out` (an animated underline and a
  Base UI enter/exit fade). Don't add a sixth without the same proof: enumerate every element that
  will carry it, and show nothing else touches those properties there.
- Native CSS nesting (`&:hover`, `&[data-active]`, `& .child`, `.parent &`, nested `@media`) is fine —
  Tailwind's build goes through Lightning CSS, which flattens it for the v4 browser baseline. There's
  no Sass-style suffix concatenation (`&-item` isn't legal), no variables/mixins/`@each`/`@extend`.
- `vendor.css` (imported before the utilities layer, unlayered) is the deliberate home for the small
  number of selectors that have no JSX element to carry a class — third-party internals like
  react-tooltip's build-hashed content node (`[class*='styles-module_content']`) or its `--rt-opacity`
  variable.

## 3. State: `data-*` attributes

Every stateful class (`active`, `stuck`, `selected`, `show`, `loading`, `open`, `expanded`, `disabled`, …)
is a `data-*` attribute, never a class — boolean presence (`data-active`) or a value
(`data-state="open"`), plus Base UI's own state attributes on its primitives (`data-popup-open`,
`data-highlighted`, `data-checked`, `data-starting-style`, `data-ending-style`, `data-disabled`, …).
Style with the matching variant:

```tsx
<button data-active={active ? '' : undefined} className="hover:bg-primary-dampened data-active:bg-primary …" />
```

- `data-active:` (bare-key presence — write it this way, not `data-[active]:`; the canonical-classes
  checker flags the bracketed form), `data-[state=open]:` for a valued attribute, `aria-*:`,
  `group-data-[…]:` for ancestor state (a marker `group`/`group/<name>` class sits directly on the
  ancestor; `group` and `peer` are plain marker classes, not utilities, and have no effect inside
  `@apply`), `in-data-[…]:` for a descendant-driven read.
- A state class is never reintroduced as a styling hook once it's gone. `class-hooks.mjs` exports
  `findRetiredClassNames(root, retired)` for this, but nothing calls it and there is no
  retired-names list on disk — see "The gates".
- Perf-critical per-frame writers (the timeline ruler) use `element.toggleAttribute('data-*', cond)`
  instead of `classList.toggle` — same cost, same no-op when unchanged, and it's the attribute form
  the styling above already expects.

## 4. Visibility driven by settings

A user setting that decides whether something exists (show-threat/healing/damage-metrics toggles,
experimental settings, EP ratios, and the like) is a **conditional render**, never a CSS hide class or
a `data-hide-*` + `in-data-[…]:hidden` pair. Read the value from a hook and branch in JSX:

```tsx
const displayMetrics = useDisplayMetrics(sim);
const showThreatMetrics = displayMetrics.threat;
…
{showThreatMetrics && <ThreatColumn />}
```

`ui/sim/hooks/useDisplayMetrics.ts` is the existing example (consumed by
`ui/features/stat-weights/components/EpWeightsDialog/EpWeightsDialog.tsx`, which also filters its
column list with `!column.metric || displayMetrics[column.metric]` rather than hiding cells by CSS).
For input configs, the equivalent is `showWhen` on the input plus the toggle's own store subscription
(see any spec's `inputs.ts` for the `showWhen: player => …` shape) — never a class the element itself
renders unconditionally and then hides.

## 5. Locating elements — tests and tools

Prefer role and accessible name first (`getByRole('button', { name: … })`); reach for `data-testid`
only when no role fits. Never `querySelector('.some-class')`, `closest('.x')`, `classList.contains`,
or an exact class-list snapshot (`expect(el.className).toBe(…)`) in production code or tests. This
is a review rule on this tree, not a checked one.

- **`data-testid` value convention:** when a class hook is retired and something still needs to find
  the element, the testid keeps the old class name verbatim (`className="apl-list-item-picker"` →
  `data-testid="apl-list-item-picker"`), so the mechanical rewrite is a search-and-replace and every
  `\.name(\.|$)` regex a tool used to run against the class keeps matching the testid instead. An
  _unread_ hook is just deleted — don't add a testid nobody consumes.
- **`data-testid` is never a styling hook.** No `.css` rule, `@apply` selector, or TSX arbitrary
  variant may key off `[data-testid=…]`; `class-hooks.mjs`'s `findTestidStyling()` is the check for
  it, though nothing runs it automatically yet. If a style needs to reach a child, give that child a prop
  (`triggerClassName`), a `ui-*` class of its own, or a real `data-*` state — never repoint a rule at
  its testid.
- **Kit components take a `testId` prop** (`Dialog`, `Popover`, `Tooltip`, …), forwarded to
  `data-testid` on the element that actually carries the identity (often not the root — `Dialog`'s
  `testId` lands on the popup, with `sim-dialog-portal`/`-backdrop`/`-viewport` fixed on the
  surrounding wrapper elements).

## 6. Dialogs, menus, popovers

Every overlay primitive (`Dialog`, `Popover`, `ConfirmPopover`, `Menu`, `Toast`, `ProgressTrackerDialog`)
wraps a Base UI component. Dismissal — Escape, outside click, nested-popup layering — is Base UI's
job: never add a hand-written `onKeyDown` that swallows Escape, and never portal a popup out of the
floating tree in a way that breaks topmost-first closing. If Escape or click-outside misbehaves, the
fix is almost always removing whatever broke the native layering, not adding logic on top of it.

## 7. The gates

**Read this section as a status report, not a list of things that run.** Only one of the two
checkers below is wired to anything today.

- **The canonical-class check works and is clean.** Running
  `ui/testing/tailwind/canonical-classes.mjs` under node reports `Total: 0` over the whole tree;
  `--write` auto-fixes, `--json` is for tooling. It is a standalone script, not a vitest test and
  not a CI step, so it only runs when someone runs it.
- **The class-hook gate is not wired up here.** `ui/testing/tailwind/class-hooks.mjs` implements it
  — `findClassHooks()` (every class-bearing string that is not a real Tailwind utility, compiled
  against `ui/styles/style.css` with Tailwind's own design system rather than a hand-maintained
  list, is not `ui-*`, and is not allowlisted), `findRetiredClassNames()` and `findTestidStyling()`
  — but:
    - `ui/class_hook_allowlist.json` **does not exist**, so running the script throws `ENOENT`;
    - `ui/retired_class_names.json` **does not exist**, and nothing calls `findRetiredClassNames()`;
    - there is no `ui/no_class_hooks.test.ts`, and `vitest.config.mts` only collects
      `ui/**/*.test.ts(x)`, so the two `.test.mjs` files beside the checkers (both passing under a
      bare `node`) are not part of `npm run test:unit` either.
- **Landing the gate** means writing the allowlist (`sim-ui` and the `<spec>-sim-ui` pattern that
  `ui/styles/theme/specs.css` selects, `group`/`group/*`, `peer`/`peer/*`,
  `sim-tooltip`/`sim-tooltip--unpadded`, `fa`/`fas`/`far`/`fab`/`fa-*`, and the three
  third-party-required names `tooltip-quick-swap`, `suggest-reforges-softcaps`,
  `bonus-stats-popover` — react-tooltip forwards a component's `className` as its own `data-theme`
  attribute and forwards no `data-testid` equivalent, so those three cannot become pure testids),
  writing the retired-names list, and adding a `.test.ts` wrapper vitest will collect. Until then
  §§1-5 are conventions upheld by review. An allowlist entry needs a `token` or a `pattern` plus a
  `reason`, and is only ever for a genuinely external constraint, never a shortcut past a real
  conversion.
- **Rendering is verified by diffing computed styles, not by reading classes.** Walk the DOM by
  child-index path from `document.body` plus tag, capture the computed style properties and the
  bounding box per node, and diff that against a build from before the change; that validates a
  class-hook removal for free. Cover the default state of each top-level tab **and** the sub-panes
  (sub-tabs, dialogs, modals, expanded rows) — a sweep that only opens top-level tabs at rest misses
  whole areas of the app.
    - That gap is how a real regression once slipped through: the log runner's rows grew from 32.5px
      to 34px when a real `@utility` (`icon-sm`) was deleted as if it were a retired class hook. A
      default-pane sweep stayed green because it never opened the log tab. **The lesson: a custom
      `@utility` or a `ui-*` composition class is real styling, not a hook** — the class-hook gate
      and the hook census tell the two apart by compiling every candidate against Tailwind's own
      design system (`ui/testing/tailwind/canonical-classes.mjs`), never a hand-written name list,
      and deleting one because it "looks like" an old semantic class is the mistake to avoid. Run
      the diff before calling a class-hook or utility change done — with the class-hook gate
      unwired, it is the only automated protection there is.
    - A second regression, historical but worth knowing: three early utility conversions rendered
      **12.5% smaller** than the SCSS they replaced (`padding: 10px` → `p-2.5` computed to 8.75px,
      not 10px — `1rem` is 14px here, not 16px), passing type-check, the unit tests, oxlint and all
      17 snapshots straight through. **The rule (superseding that fixed-`[Npx]` reaction) is the
      exact dynamic spacing step**: Tailwind v4's spacing scale here accepts any multiple of `0.25`,
      so a source px value converts to its exact step — `10px` → `p-2.5`, `5px` → `p-1.25`,
      `18px` → `w-4.5` — computed-identically, and `ui/testing/tailwind/canonical-classes.mjs`
      rewrites a lingering `p-[5px]` to `p-1.25` automatically. Keep an arbitrary `[Npx]` only where
      no named or dynamic step exists (an odd one-off border width, say), and add a token instead of
      an arbitrary value for anything repeated.
    - A class-removal commit and a DOM-structure commit must never land together — a position-keyed
      comparison misaligns on every node after an inserted or deleted element.
