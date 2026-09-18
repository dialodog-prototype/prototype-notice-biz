# Agent Guide

## Project

- Project: `prototype-notice-biz`
- Focus feature: `공지사항 CRUD`
- Product platforms: Web and App
- Stack: Vanilla HTML, CSS, and JavaScript
- Purpose: a static LoFi prototype whose product behavior is observable to people and analysis tools.

## Always

- Keep the prototype static. Do not add frameworks, external libraries, CDNs, or build tools without an explicit request.
- Do not create sample data unless explicitly requested. Render a real empty state when data is missing.
- Do not leave required actions or failure handling as stubs.
- In Windows PowerShell, read UTF-8 text with `Get-Content -Raw -Encoding UTF8 -LiteralPath <path>`.
- Use `apply_patch` for ordinary text edits. Do not push to a remote repository unless explicitly requested.
- Keep `/outputs/` out of Git tracking.

## Read Before Changing

| Change | Required references |
|---|---|
| HTML entrypoint, route, renderer, Web/App branch, screen, overlay, DOM hook | [docs/ui-rules.md](docs/ui-rules.md) |
| State, service, storage, CRUD, draft, scheduling, readers, resend, latest-data handling | [docs/business-rules.md](docs/business-rules.md) |
| CSS, layout, reusable visual component, responsive behavior, Figma visual matching | [docs/style-rules.md](docs/style-rules.md) |
| Any implementation change before handoff | [docs/validation.md](docs/validation.md) |

Read every applicable reference when a change crosses categories. For example, a form with validation and styling requires the UI, business, style, and validation rules.
