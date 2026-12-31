# UI tests

What a vitest test under `ui/` is for, where it goes and what it asserts. Running the suite is `verification.md`. The rule that tests add no production code is in `AGENTS.md`.

A test earns its place when a realistic change to our code can turn it red. Its failure must also point at something a
user would notice. Each case is judged on its own: one good case does not carry the five beside it.

## Where a test goes

| Code                                                                  | Tested by                                                                                                                                      |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `model/` logic, stores, selectors, parsers, importers, migrations     | unit tests beside the module, every branch that matters                                                                                        |
| a top-level feature component (the dialog, panel or tab a user opens) | one test file that drives it through its real surface: clicks, typing, the store it reads and writes                                           |
| a feature sub-component                                               | a story; a test only for logic of its own that nothing above it reaches                                                                        |
| a kit component in `ui/ui-kit`                                        | a story for each prop and variant; a test only for behaviour the kit itself implements (a keyboard flow, a computed value, cleanup on unmount) |
| a hook                                                                | the component that uses it, unless the hook holds the logic (gating, refetch, caching); then a hook test with `renderHook`                     |
| a rule over the whole tree                                            | a `ui/*.test.ts` gate under `// @vitest-environment node` (`verification.md` §What CI runs)                                                    |

`ui/testing/storybook/stories.test.tsx` mounts every story, so a story is already a "renders without throwing" test.

## What a case asserts

What a user action or a prop changes, read through something a user or the next layer sees:

- text, a value or a list order the user reads
- a store read or write, or a saved setting
- a callback our own code computes the argument of
- a `data-*` state attribute or an ARIA attribute our code sets (`ui/STYLING.md` §3).

Locating elements is `ui/STYLING.md` §5.

Cases worth keeping even when they look small:

- an edge value with its own branch: an empty list, a zero or `-Infinity` denominator, a rank change that refetches
- cleanup our code does: a listener, tooltip or subscription removed on unmount
- a regression test for a bug that had real branching behind it.

## What does not get a case

| Kind                    | Example                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| what the compiler holds | a field, export, enum member or prop type exists                                                                                                         |
| the framework           | "it renders"; a click calls the `onClick` it was given; `disabled` disables; Base UI moves focus, closes on Escape, opens a popover; react-tooltip opens |
| presentation            | a class, style, variant, border or padding; an echo of a prop into a `data-*` or `aria-*` attribute with no logic between                                |
| a literal               | a label, a translation key, a default, a config table, a list of ids, a game files number: any edit to it fails the test                                 |
| trivial code            | a getter, a re-export, a one-line wrapper, string formatting of literals, `sort`, `map` or JSON                                                          |
| a mock's calls          | `toHaveBeenCalledWith` on a mock with no outcome checked after it                                                                                        |
| generic timing          | fake timers or waits that prove a shared debounce, throttle or animation helper fires on time                                                            |
| a second copy           | a behaviour another case already asserts, at this layer or another; a parametrised row that takes the same path as another                               |

A parametrised table keeps one row per branch of the code under test. Two rows that take the same path are one case.

## Removing a case

A case is removed only with one of two reasons written in the commit or PR:

- **framework**: quote the assertion, and show it checks only React, Base UI, react-tooltip, the DOM or a literal.
- **covered**: name the surviving case, `path > test name`, that asserts the same behaviour.

Before removing, check that no other file imports a helper or fixture the test file defines. Check that the cleanup,
edge-value and regression cases above stay. When the reason is unclear, the case stays.

## File shape

- One test file per component, unless its `vi.mock` set differs.
- `renderWithHost` (`@testing/react`) renders inside a fake sim host and a portal container.
  So a dialog or popover the component opens lands in the tree the test queries.
- A real sim comes from `makeIndividualSim` (`@testing/sim/individual_sim`). Fixtures shared with
  stories live under `@testing/storybook/fixtures`.
- A mock set or option a case no longer reads goes with the case that read it.
