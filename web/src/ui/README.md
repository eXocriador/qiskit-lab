# Quantum Lab design system

Quiet neutral surfaces and one grotesk; amber as the one signal colour, segmented meters, mono numerals and
the instrument screen.
Tokens live in `src/styles.css`, primitives here. Import from `'../../ui'`.

## Themes

Every colour is `light-dark(<light>, <dark>)`; the scheme is `color-scheme` on `<html>`. It follows the
system until the header toggle sets `data-theme="light|dark"` (kept in `localStorage`, applied before the
first paint by `public/theme.js`). Never write a second block of dark values and never branch on the theme
in a component: use a token. `.screen` sets `color-scheme: dark`, so every token inside it resolves dark
in both themes with no extra code.

## Tokens (Tailwind utility → role)

| Utility | Role |
|---|---|
| `bg-page` | The ground of the app |
| `bg-raised` | A panel on the ground (`Panel`) |
| `bg-lift` | Hover step, a neutral key (entangle and measure tiles) |
| `bg-key` | The selected option of a `Segmented` |
| `bg-sunken` | A well inside a panel: segmented track, stepper, code box |
| `border-line` / `-line-strong` / `-line-heavy` | Hairline / control outline / the outline of an "off" thing |
| `text-ink` / `-ink-secondary` / `-ink-tertiary` | Text ladder; tertiary is the lowest rung for words (4.5:1) |
| `text-ink-muted` | Placeholders only, never words a person needs |
| `bg-accent text-on-accent` | The primary action. It is ink, not a hue |
| `bg-signal text-on-signal` | Amber fill (same in both themes): the superpose tile |
| `bg-signal-mark`, `border-signal-mark`, `stroke-…` | Amber as a line, dot or meter: live data, the active nav item, focus |
| `text-signal-text` | Amber words (readable on light surfaces) |
| `bg-signal-dim` / `bg-seg-off` | Unlit meter segments: signal / reference |
| `bg-ref` | The comparison series (ideal next to noisy) |
| `bg-wire` | Circuit wires |
| `bg-screen` | The instrument screen ground |
| `text-critical`, `text-ok`, `text-caution` | Status, `src/ui/tokens.css` |
| `rounded-tile` 6px, `rounded-control` 8px, `rounded-screen` 10px, `rounded-surface` 14px | Radii, small to large |

Type classes: `.display` (the Home headline only), `.heading` (a section's `h1`), `.title` (`h2`),
`.lead`, `.cap` (13px tertiary caption), `.num` (mono, tabular — every value: probability, score, count,
qubit and device names, angles). Fonts: Geist, Geist Mono, self-hosted with Cyrillic.

Other classes: `.panel`, `.screen`, `.meter`, `.tile` (worn by the primitives below), `.fade-in` (data
that lands after the first frame, into space reserved for it), `.section-view`. They sit in
`@layer components`, so a utility on the same element wins (`<Meter className="h-2" />`).

`components/ChipGlow` draws a whole chip as dots: by readout quality, or with the qubits of a run lit
(`used`). It is the one thing that glows; reuse it instead of drawing another map style.

## Primitives

| Primitive | Use |
|---|---|
| `Panel` | One surface per group; divide inside with `border-line` hairlines |
| `Screen` | The circuit and its live meters. Dark in both themes, fine grid |
| `Button`, `ButtonLink` | `variant="primary"` once per view, `line` for the rest, `ghost` for quiet actions; `size="sm"` |
| `Segmented` | 2–5 named options (`mono` for numbers and identifiers); `hideLabel` keeps the label for screen readers |
| `Stepper` | A number with − and + |
| `NumberField` | A typed whole number on the Stepper's well (wide ranges, e.g. 2…256); `aria-invalid` outlines it critical |
| `Meter` | `value` 0…1, 20 segments. `tone="ref"` for the comparison series, `size="sm|md|lg"` |
| `Stat` | Label + mono value inside a `<dl>`: `layout="row"` for fact lists, `"stack"` for a larger figure |
| `Tag` | A status word next to a name; `tone="signal"` only for live or active |
| `GateTile` | A gate face by `family`; `off` (dashed), `selected`, `size` |
| `ThemeToggle`, `useTheme` | Header toggle; `useTheme()` only if a chart must know the theme (it should not) |

## Do

- Show every probability and score as a `Meter` with its number in `.num` beside it.
- Keep amber for live data and the active state. One amber thing per group reads as "here".
- Tell categories apart by form (fill, inverse, outline, hatch, dash), as the gate families do.
- Let the chip map be the only thing that glows (`filter: drop-shadow` in `--signal`), nothing else.
- Use `light-dark()` for any new colour and name it by role.
- Say one plain sentence under a big number; no eyebrow labels, no all-caps.

## Don't

- No second accent, no per-category hues, no gradients as decoration, no pill buttons (`rounded-full` is for dots).
- No card inside a card; no shadow on anything but `Panel` (light theme) and floating layers.
- No fixed dark hex outside `.screen`; no theme check in JS.
- No amber text on a light surface except `text-signal-text`.

## Screens, first frame and gates

- Every section and the shell is a `lazyScreen` (`ui/screen.ts`) declared in `src/screens.ts`. `main.tsx` imports
  parts by file, never `./ui`; it preloads the shell and the hash's section (chunk, messages, Home's chip list) beside
  the faces and draws once. A hash switch preloads the next section before it swaps (`startTransition`), so no
  `Pending` frame shows. The entry budget (110 KB gzip, entry plus static imports) is in `vite.config.ts`.
- `SkipLink` (`ui/skip-link.tsx`) is the shell's first tabbable element; it focuses the visible section's `h1`
  (visited sections stay mounted under `hidden`), else `<main id="main">`.
- Fonts: `index.html` preloads the Geist files the first frame paints with.
- `ui/tokens.test.ts` checks the contrast of every text and surface pair in both themes, reading the palette
  (`styles.css`) and the status colours (`tokens.css`) as the page does; product roles (signal words, ink on the
  signal fill, labels on the dark screen) are pairs there too.
- `npm run lint` (oxlint, `.oxlintrc.json`) gates jsx-a11y in the image build; a rule is off only with its reason,
  an element needs `oxlint-disable-next-line` under a comment that says why.
