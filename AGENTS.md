# Agent Guide

## Project

- Project: `prototype-notice-biz`
- Focus feature: `공지사항 CRUD`
- Product user: `biz`
- Product platforms: Web and App
- Stack: Vanilla HTML, CSS, and JavaScript
- Purpose: a static LoFi prototype whose product behavior is observable to people and analysis tools.

## Always

- Keep the prototype static. Do not add frameworks, external libraries, CDNs, or build tools without an explicit request.
- Do not create sample data unless explicitly requested. Render a real empty state when data is missing.
- Implement required in-scope actions and failure handling. An explicitly documented external dependency outside prototype scope may use the existing demonstration data; this exception does not permit unfinished notice actions.
- In Windows PowerShell, read UTF-8 text with `Get-Content -Raw -Encoding UTF8 -LiteralPath <path>`.
- Use `apply_patch` for ordinary text edits. Do not push to a remote repository unless explicitly requested.
- Keep `/outputs/` out of Git tracking.

## Product specs and prototype scope

- Specify Web and native App independently. This static HTML/CSS/JavaScript prototype uses separate branches to demonstrate both products because it does not run native App code. Verify each platform's entry, screens, labels, actions, and results in its own branch and against its own product evidence.
- Keep prototype platform selection and switching out of product specs and screen paths. Viewport changes, `?platform=` overrides, keeping a branch active during navigation, and transferring UI state or browser storage between branches are demonstration mechanics. Verify them under [UI rules](docs/ui-rules.md#prototype-platform-contract) and [validation](docs/validation.md), where applicable.
- Keep confirmed navigation within each product. Apply a shared product rule only where product evidence or an explicit decision supports it on both platforms. Shared prototype code or state alone does not establish equivalent behavior.

## Read Before Changing

| Change | Required references |
|---|---|
| Product behavior or visible copy | [Current-service baseline](docs/current-spec-baseline.md) and the relevant feature specifications and linked policies in the [documentation repository](https://github.com/1965kickcrab/dialodog-policy-and-feature-docs) |
| HTML entrypoint, route, renderer, Web/App branch, screen, overlay, DOM hook | [docs/ui-rules.md](docs/ui-rules.md) |
| State, service, storage, CRUD, draft, scheduling, readers, resend, latest-data handling | [docs/business-rules.md](docs/business-rules.md) |
| CSS, layout, reusable visual component, responsive behavior, Figma visual matching | [docs/style-rules.md](docs/style-rules.md) |
| Any implementation change before handoff | [docs/validation.md](docs/validation.md) |

Read every applicable reference when a change crosses categories. For example, a form with validation and styling requires the UI, business, style, and validation rules.

## Read Before Analyzing Flows

- When tracing a flow reaches missing logic, fixed demonstration data, or an omitted service integration, read the relevant policy and prototype-scope sections in [docs/business-rules.md](docs/business-rules.md), plus any document linked by the owning source comment, before concluding that the product rule is undefined or removed.
- Keep confirmed product requirements, observable prototype behavior, and intentionally omitted integrations distinct. Documentation of an omission is not proof that the production logic executes in this prototype.
- For member-dependent notice behavior, use [Member readers and prototype scope](docs/business-rules.md#member-readers-and-prototype-scope). Member CRUD and live member queries are outside this prototype; the existing member fixtures demonstrate the notice interactions.
- Keep detailed policy in docs and place short references beside the relevant source. If docs, comments, and implementation conflict, preserve the confirmed policy and report the difference; ask only about a product decision that remains unresolved. Do not invent screens, API outcomes, or retry behavior to fill the gap.
