# UI Rules

## Project tree and ownership

```text
project/
├─ public/                    # Browser document entrypoints
├─ src/
│  ├─ platforms/              # Route startup, platform resolution, first render
│  ├─ features/{feature}/     # Feature renderer, state, and platform-specific UI
│  └─ shared/
│     ├─ components/          # Reusable UI components (when needed)
│     ├─ services/            # Shared business rules and validation
│     ├─ storage/             # All localStorage access and stable storage keys
│     ├─ constants/           # Shared fixed values
│     └─ utils/               # Generic utilities, including platform detection
├─ styles/
│  ├─ base/                  # Reset, tokens, and global foundations
│  ├─ components/            # Reusable component styles
│  ├─ layout/                # Shared layout and responsive structure
│  └─ pages/                 # Route-specific visual exceptions
├─ assets/                    # Local images and icons
├─ docs/                      # Agent-facing project contracts
└─ AGENTS.md                  # Task-to-document router and universal rules
```

## Structure and routes

- A distinct product route requires an HTML entrypoint in `public/`, a matching module in `src/platforms/`, and a feature renderer.
- HTML owns metadata, stylesheet and script links, and only the generic mount: `data-area="appRoot"`. The mount never has `data-screen` or `data-platform`.
- Platform entry modules own state initialization, active-platform resolution, resize observation, and the first render.
- Renderers own product-screen roots, composed structure, event binding, and rerender coordination. Use small creation functions and `createElement`, not whole-screen HTML strings.
- `state.js`, `draft.js`, `web.js`, `app.js`, and `shared.js` exist only when they have a real responsibility.

## Platform contract

- `web` and `app` are the only platform values. Unless a runtime platform or query parameter declares one, use App at 430px or below and Web at 431px or above.
- Render exactly one platform root. Do not render both branches and hide one with CSS.
- Each product-screen root has literal `data-platform="web"` or `data-platform="app"` and one stable `data-screen`.
- Share structure only when Web/App differences are visual. Use explicit platform screen functions when navigation, surface type, or behavior differs.
- Preserve equivalent presentation state across platform changes without discarding user input or drafts.

## App overlay surface

- On App, same-screen input, selection, confirmation, and contextual actions open in a bottom sheet that rises from the bottom edge. Do not introduce a centered modal form for these interactions.
- Use an independent App screen when the task needs its own persistent title, navigation context, or full-screen flow; otherwise use a bottom sheet.
- The App bottom sheet uses the feature's `__bottomsheet` structure, keeps `role="dialog"` and `data-modal` for accessibility and overlay identity, and declares its direct host with `data-host-screen` or `data-host-modal`.
- Reusable alerts are the exception for concise confirmation or notification. They are centered on both Web and App, use the shared feedback component, and retain `role="dialog"`, `data-modal`, and their direct host marker.
- A same-screen form that collects or edits values uses a Web overlay and its App equivalent uses a bottom sheet. A surface with only a message and button actions uses an alert on both platforms, not a form or bottom sheet.

## Reusable feedback

- Use shared components for repeatedly used alerts and toasts. Shared components own only the UI skeleton, accessibility, display, and dismissal timing; the feature renderer owns visible copy, actions, navigation, and business logic.
- Alerts appear at the exact center of both Web and App screens.
- Toasts appear 32px from the right and 32px from the bottom on Web, and at the exact center of the App screen.
- Reusable schedule-time forms belong in `src/shared/components/` and own only field structure, input display, and validation presentation. The owning feature supplies time options and handles confirmation, scheduling, navigation, and persistence.

## Semantic DOM contract

- Use CSS classes for visual or structural roles; use `data-*` for product meaning and JavaScript hooks.
- Use the smallest owning element and do not duplicate semantic hooks.
- `data-screen`: independent product-screen root. `data-parent-screen`: canonical direct same-platform parent only; top-level entry screens have none.
- `data-modal`: generic overlay root. In the App branch, same-screen contextual overlays are bottom sheets, not centered forms. An overlay declares its direct owner with `data-host-screen` or `data-host-modal`.
- A control with one stable destination has `data-target-screen` or `data-target-modal` and an implemented transition. Conditional destinations remain explicit in transition code.
- Apply `data-action` only to controls with a real handler. Surrounding product UI outside this prototype is static or disabled with `data-state="unavailable"`.
- Use `data-area` for meaningful regions, `data-field` for domain inputs, `data-state` for observable state, and `data-entity`/`data-entity-id` for domain records.
- Repeated rows/cards own entity identity. Their subregions use record-scoped area names rather than a page-level generic area.
- A visual modifier that conveys product state must have an equivalent semantic attribute. If `data-state` represents a different concern, use a dedicated attribute such as `data-has-photo`.

## Screen paths and overlays

- Do not use `data-parent-screen` as browser history or as a substitute for an implemented transition.
- Each adjacent screen path must have a document move, root replacement, target action, or overlay-host relationship.
- A nested overlay points to its direct host modal, never past it to an outer screen.
- Do not use fragment navigation unless hash routing was explicitly confirmed.
