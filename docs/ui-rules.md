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

### Existing surface map

| Entrypoint → platform module | Screen root | Canonical parent | Entry controls / overlays |
|---|---|---|---|
| `public/index.html` → `src/platforms/index.js` | `notice-list` (Web/App) | None | `open-create` → `notice-create`; `open-detail` → `notice-detail`; App `open-notice-drafts` → `notice-drafts`; App `return-to-more` → `more` |
| `public/notice-create.html` → `src/platforms/notice-create.js` | `notice-create` (Web/App) | `notice-list` | `notice-leave-create` and `notice-publish-alert` centered alerts; App photo gallery/viewer |
| `public/notice-detail.html` → `src/platforms/notice-detail.js` | `notice-detail` (Web/App) | `notice-list` | Web `open-edit` → `notice-edit` screen; App `open-notice-actions` → `notice-actions` sheet, then edit route or delete alert; `open-notice-readers` → `notice-readers` |
| `public/notice-edit.html?id={noticeId}` → `src/platforms/notice-edit.js` | `notice-edit` (Web/App) | `notice-detail` | Prefilled compose layout; completion/cancel → the same notice detail; dirty cancel opens `notice-leave-create` hosted by `notice-edit` |
| `public/notice-drafts.html` → `src/platforms/notice-drafts.js` | `notice-drafts` (Web/App) | `notice-list` | `open-notice-draft` → `notice-create`; App deletion alert; Web bulk registration and deletion |
| `public/report-home.html` → `src/platforms/report-home.js` | `report-home` (App only) | None | App bottom navigation opens the report home with a static title |
| `public/more.html` → `src/platforms/more.js` | `more` (App only) | None | App bottom navigation opens More; `open-notice-list` opens the App notice list; support and information appear as separate static menu groups |

| Host and starting state | Trigger and condition | Result | Owner |
| --- | --- | --- | --- |
| `notice-list` or `notice-drafts`, Web sidebar | Open 공지 목록 or 임시 보관함 | Opens `notice-list` or `notice-drafts` with the declared Web platform, when supplied | `createWebNavigation` in [notice-renderer.js](../src/features/notice/notice-renderer.js) |
| `notice-list`, Web or App | Enter or clear search text, or refresh data from another tab | The list shows matching rows, the search empty state, or all published rows. A failed refresh displays the storage error. An active search keeps its input and composition during a same-platform refresh | [Search input](../src/features/notice/notice-search.js), [list renderer](../src/features/notice/notice-renderer.js), [storage observer](../src/features/notice/notice-state.js) |
| `notice-create`, new or resumed draft | Save a nonempty draft | Opens `notice-drafts` after storage succeeds. A failed save leaves the current inputs and shows the storage error | [Web compose](../src/features/notice/notice-renderer.js), [App compose](../src/features/notice/app.js), [submit handler](../src/features/notice/notice-compose.js) |
| `notice-create` or `notice-edit` | Cancel, then confirm if the form has unsaved changes | A new compose returns to `notice-list` and a resumed draft returns to `notice-drafts`. An edit returns to the same `notice-detail` after a successful lookup. Closing the leave alert or failing the lookup keeps the form values | [Web compose and leave alert](../src/features/notice/notice-renderer.js), [App compose and leave alert](../src/features/notice/app.js) |
| `notice-create`, immediate registration | Register with a valid title and confirm in `notice-publish-alert` | A failed save shows a toast and keeps the confirmation open for retry. Success opens `notice-list` | [Publish handler and alert](../src/features/notice/notice-compose.js), [Web caller](../src/features/notice/notice-renderer.js), [App caller](../src/features/notice/app.js) |
| `notice-edit`, existing notice | Complete with valid input | Returns to the same `notice-detail` after saving. Invalid input or failed storage keeps the form open | [Edit submit handler](../src/features/notice/notice-compose.js), [Web compose](../src/features/notice/notice-renderer.js), [App compose](../src/features/notice/app.js) |
| `notice-readers`, one or more eligible unread members selected | Open and submit `notice-resend-form` | Success closes the form, clears selection, and updates the per-member cooldown. A failed lookup or write shows a toast and keeps the form and selection available for retry | [Web readers](../src/features/notice/notice-renderer.js), [App readers](../src/features/notice/app.js), [storage recovery](../src/shared/storage/notice-storage.js) |

- Notice platform modules call `src/features/notice/notice-renderer.js`; its App branch delegates to `src/features/notice/app.js`. The App-only report module calls `app.js` directly.
- Overlays usually belong to the active same-platform screen. The gallery photo viewer uses `data-host-modal="notice-photo-all"` and the resend form uses `data-host-modal="notice-readers"` to identify their immediate owners.
- Message-only leave/delete confirmations use shared alerts. `notice-actions` is a contextual action sheet; `notice-readers` is a Web overlay/App bottom sheet.
- On Web and App, opening a deleted notice or a deleted or expired draft shows the shared `notice-deleted-alert` on the current screen. This includes canceling an open edit whose notice has been deleted. The alert's only action is confirmation. If the currently open record is also gone, confirmation returns to the corresponding list.
- Web and App edit saved notices through the independent `notice-edit.html?id={noticeId}` route. App navigation includes `platform=app`. Each platform reuses its compose layout and labels the save button `완료`.
- `src/features/notice/notice-state.js` coordinates state and storage observation. Only modules under `src/shared/storage/` access localStorage; `notice-preference-storage.js` owns the remembered notification choice.
- `notice-compose.js` owns compose submissions and the publish confirmation. `notice-photos.js` coordinates validated attachments and attachment error toasts. Shared services own file limits and shared components own alert and toast structure and timing.
- `send-notice-now` (Web) and `submit-app-notice` (App registration) open `notice-publish-alert` titled `공지 등록`. `confirm-publish-notice` performs the single publication.
- App notice creation places `save-notice-draft` and `submit-app-notice` in the bottom `noticeSendActions` footer. Saving a draft opens `notice-drafts`.
- Web and App show a notice notification form above the reader list before resending. Web uses an overlay and App uses a bottom sheet. The form has an Alimtalk checkbox, a close action, and a resend action. Closing it preserves the selected members.
- The publish confirmation stays centered on both platforms and has no body message. Web is an explicit exception to the message-and-buttons-only alert rule and includes `data-field="noticeNotifyOnPublish"` for optional Alimtalk only. App owns this field as an accessible switch in `noticeComposeOptions` beneath the compose body for immediate registration. Its confirmation has no notification input. Notices have no scheduling menu or route.
- Both notice lists use `noticeSearch` as the search region and input field. Searching preserves focus and composition input and resets Web pagination. The App shows one list in creation order. Clearing the input restores all published records, and a nonempty query with no matches shows a distinct empty state.
- The App compose option shows `알림톡 전송` when enabled and `알림톡 미전송` when disabled.

- A distinct product route requires an HTML entrypoint in `public/`, a matching module in `src/platforms/`, and a feature renderer.
- HTML owns metadata, stylesheet and script links, and only the generic mount: `data-area="appRoot"`. The mount never has `data-screen` or `data-platform`.
- Platform entry modules own state initialization, active-platform resolution, resize observation, and the first render.
- Renderers own product-screen roots, composed structure, event binding, and rerender coordination. Use small creation functions and `createElement`, not whole-screen HTML strings.
- `state.js`, `draft.js`, `web.js`, `app.js`, and `shared.js` exist only when they have a real responsibility.

### Web notice detail and lookup errors

- Display photos in saved order. One photo takes the full photo area width. Two or three photos share one row in equal-width columns. Four photos fill one row in four equal-width columns. With five photos, the first four fill the first row and the fifth occupies the first column of the second row at the same width. Column widths share the space remaining after gaps.
- Check the target before opening a notice from the list, opening the previous or next notice, opening edit, resuming a draft, or returning from edit on cancel. On lookup error, show a toast on the screen where the action started and keep that screen and its inputs available. When the lookup confirms deletion or expiry, show the deletion alert there.

### App notice detail and lookup errors

- The App photo viewer's `저장` button opens `notice-photo-save-options`, hosted by `notice-photo-detail`. Users can save the current photo, save all photos in viewer order, or close the sheet. Each action returns to the same photo. The static prototype requests file downloads through the browser.
- Display photos in saved order. One photo takes the full photo area width. Two or three photos share one row in equal-width columns. Four photos fill one row in four equal-width columns. With five photos, the first four fill the first row and the fifth occupies the first column of the second row at the same width. Column widths share the space remaining after gaps. Tapping a photo opens its viewer.
- Check the target before opening a notice from the list, opening edit from the action sheet, resuming a draft, or returning from edit on cancel. On lookup error, show a toast on the screen where the action started and keep that screen and its inputs available. When the lookup confirms deletion or expiry, show the deletion alert there.

## Prototype platform contract

The Web and App branches run in one browser to demonstrate two separate products. Platform selection, resizing, query overrides, and retaining state when the prototype switches branches are prototype behavior. Keep product screen paths and transitions within the independently verified Web or native App flow. Record how to open and switch the prototype separately from product screen paths.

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
