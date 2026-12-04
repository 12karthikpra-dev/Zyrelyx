---
name: "RoomFit AI Design System"
description: "A calm, warm-neutral interior planning design system with deep teal accents, crisp 12px rounded cards, subtle borders, and Inter typography."
---

## Overview

RoomFit AI is a modern, desktop-first interior planning and AI furniture layout optimizer. The interface evokes the calm, tactile clarity of an architectural studio: warm off-white and soft beige surfaces give floor plans and 3D room models breathing room, while a single deep teal accent guides every primary action. Heavy shadows and visual clutter are avoided in favor of crisp 1px borders, generous whitespace, and clear typographic hierarchy.

## Colors

The palette pairs warm architectural neutrals with a focused deep teal accent (`primary` / `primary-container`). Surfaces step gently from crisp white cards (`surface-container-lowest`) over an off-white canvas (`background`) and soft beige panels (`surface-container-low`, `surface-container`). Semantic hues (`success`, `warning`, `info`, `error`) are reserved strictly for detection overlays, layout scores, and status feedback.

- **Primary (Deep Teal):** Anchors primary CTAs ("Upload floor plan", "Generate layouts", "Re-optimize"), active step indicators, and selected furniture highlights.
- **Warm Neutrals:** Off-white canvas, soft beige sidebars, and warm gray borders keep focus on the floor plan and 3D room.
- **Semantic Overlays:** Distinct, accessible hues for wall, door, window, and furniture detection overlays and score bars.

```yaml
colors:
  success: "#1E6B4B"
  on-success: "#FFFFFF"
  warning: "#A65E0A"
  on-warning: "#FFFFFF"
  info: "#1F5F7A"
  on-info: "#FFFFFF"
  light:
    primary: "#004440"
    on-primary: "#FFFFFF"
    primary-container: "#135D58"
    on-primary-container: "#FFFFFF"
    secondary: "#4B6360"
    on-secondary: "#FFFFFF"
    secondary-container: "#CBE5E1"
    on-secondary-container: "#1D3432"
    tertiary: "#5F2F19"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFDBCE"
    on-tertiary-container: "#360F01"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF7F2"
    on-background: "#1E1B15"
    surface: "#FAF7F2"
    surface-dim: "#E5DFD5"
    surface-bright: "#FFFDF9"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5F0E8"
    surface-container: "#EFE9DF"
    surface-container-high: "#E8E1D5"
    surface-container-highest: "#E0D8CA"
    on-surface: "#1E1B15"
    surface-variant: "#E4E2DC"
    on-surface-variant: "#4A463E"
    outline: "#7A756C"
    outline-variant: "#D5CEC3"
    inverse-surface: "#333029"
    inverse-on-surface: "#F7F0E5"
    inverse-primary: "#90D3CC"
  dark:
    primary: "#90D3CC"
    on-primary: "#003734"
    primary-container: "#135D58"
    on-primary-container: "#91D3CD"
    secondary: "#B2CCC8"
    on-secondary: "#1D3432"
    secondary-container: "#364D4B"
    on-secondary-container: "#A4BEBA"
    tertiary: "#FFB598"
    on-tertiary: "#51230F"
    tertiary-container: "#7B452E"
    on-tertiary-container: "#FFB699"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#16130D"
    on-background: "#E9E2D7"
    surface: "#16130D"
    surface-dim: "#16130D"
    surface-bright: "#3C3931"
    surface-container-lowest: "#100E08"
    surface-container-low: "#1E1B15"
    surface-container: "#221F19"
    surface-container-high: "#2D2A23"
    surface-container-highest: "#38342D"
    on-surface: "#E9E2D7"
    surface-variant: "#3F4947"
    on-surface-variant: "#BFC9C6"
    outline: "#899391"
    outline-variant: "#3F4947"
    inverse-surface: "#E9E2D7"
    inverse-on-surface: "#333029"
    inverse-primary: "#236863"
```

## Typography

RoomFit AI uses **Inter** across all display, headline, title, body, and label roles for crisp legibility and neutral geometric poise, paired with **JetBrains Mono** for exact room dimensions, coordinates, and tabular layout metrics.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 44px
    fontWeight: 600
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first responsive layout built on a 12-column fluid grid (`max-w-[1440px]` for workspace editors, `max-w-[1120px]` for focused upload and export flows) with an 8px base spacing scale and 4px half-steps for tight controls. On smaller viewports (`< 1024px`), multi-column grids collapse cleanly to single-column stacks and editor sidebars stack below the viewport.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering** and **1px low-contrast borders** (`border-light-outline-variant`) rather than drop shadows. Cards sit on `surface-container-lowest` (`#FFFFFF`) over the `background` (`#FAF7F2`) or `surface-container-low` (`#F5F0E8`) panels. Interactive hover states shift surface tone subtly without heavy elevation.

## Shapes

All primary cards, upload zones, preview panels, and containers use a consistent `12px` (`rounded-md` / `rounded`) corner radius. Buttons and form inputs use `8px` (`rounded-sm`) or `12px` (`rounded-md`), and segmented pills or score badges use `9999px` (`rounded-full`).

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is calm, precise, and architectural. Button and toggle transitions resolve in `120ms`, while panel and layout transitions ease smoothly over `220ms`. Only `transform`, `opacity`, and color properties animate.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, helpful, and studio-grade—like an experienced interior architect guiding a homeowner or designer. Avoid hype or technical jargon.
- **Capitalisation:** Sentence case for all headings, labels, navigation steps, and buttons (e.g., "Generate layouts", "Open in 3D editor").
- **Action Labels:** Clear verb phrases ("Upload floor plan", "Copy share link", "Start new project").
- **Metrics & Units:** Use `tabular-nums` for scores (`88 / 100`), dimensions (`4.8 m × 3.9 m`), and clearances (`30 cm`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Checkbox** → `@components/checkbox.html` — `checkbox-standard`, `checkbox-group`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
