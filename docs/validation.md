# Validation Rules

## Before editing

1. Identify affected entrypoints, platform modules, render paths, state/services/storage, and Web/App variants.
2. Read every applicable document linked by `AGENTS.md`.
3. Preserve existing screen hierarchy, behavior, and platform-specific flow unless the request changes them.

## Before handoff

1. Remove related unused imports, parameters, functions, constants, and locals.
2. Run JavaScript syntax and local import/asset resolution checks.
3. Confirm every affected route renders exactly one active platform root.
4. Exercise affected actions and applicable empty, invalid, failure, saved, transient, and concurrent-write states.
5. Confirm each independent screen, action, target, overlay host, field, state, and entity has non-ambiguous semantic evidence.
6. Confirm top-level screens have no parent marker, generic mounts have no product identity, visual state has semantic state, and unavailable surrounding UI has no dead action hook.
7. For persisted mutations, verify latest-data rereads, last-successful-write behavior, preservation of unrelated records, and failure recovery.
8. For compose changes, verify mixed-size attachment selections, the exact 10MB boundary, five-photo rendering, attachment batch order, empty-draft disablement, untitled draft round-trips, repeated save/publish activation, Alimtalk preference persistence, mandatory app push, and notice-save success despite notification failure.
9. Verify immutable creation ordering, status-specific detail navigation, all-or-nothing bulk title validation, reader totals and ordering for the supplied member collection, and missing/exactly-24-hour/over-24-hour per-member resend times. Query uncertain writes before retrying and confirm no duplicate notices or deliveries.
10. When a flow uses demonstration data or omits a live integration, verify its source comment points to the applicable confirmed policy and prototype-scope documentation. Test member additions/removals and same-name ordering with supplied test collections; do not claim live member-query or external-delivery verification from fixture-based checks.
11. For notice search, verify title/body matches, surrounding whitespace, case insensitivity, no matches, restored results after clearing the input, published-only results, Web pagination reset, and query preservation across platform/storage rerenders. Check Korean composition and focus while typing. For App publication options, verify the bottom switch and both state labels, remembered preference, absence of an alert input, and the existing confirmation, retry, and mandatory push behavior.
12. Keep the 10MB original attachment check separate from the server's 1MB compressed storage policy. Local Data URLs and original-size metadata do not verify compression. When a real backend is integrated, verify the stored compressed image itself is at most 1 × 1024 × 1024 bytes; do not claim this static prototype has performed that server check.
13. On both Web and App notice detail, check zero through five photos. Verify the grid is omitted for zero photos, one through four photos occupy equal-width columns in one row, and the fifth retains the first row's column width in the second row. Check stored order and the App photo viewer.
14. On each platform, inject a notice read failure before opening detail, edit, or a draft, and when leaving an edit with and without unsaved changes. On Web, also check previous and next. Verify the URL and current screen stay in place and show the error toast. Restore reads and verify retry opens the target. When the target notice has been deleted during editing, verify the deletion alert is hosted by the edit screen.

## Before handing off a product spec

- Review Web and native App paths and Cases independently. Retain confirmed within-product navigation and directly supported common policy. Keep viewport-driven branch switches, URL overrides, cross-branch state, and shared browser storage in prototype verification only.
