# Validation Rules

## Before editing

1. Identify affected entrypoints, platform modules, render paths, state/services/storage, and Web/App variants.
2. Read every applicable document linked by `AGENTS.md`.
3. Preserve existing screen hierarchy, behavior, and platform-specific flow unless the request changes them.

## Before handoff

1. Remove related unused imports, parameters, functions, constants, and locals.
2. Run JavaScript syntax and local import/asset resolution checks.
3. Confirm every affected route renders exactly one active platform root.
4. Exercise affected actions and applicable empty, invalid, failure, saved, transient, and stale states.
5. Confirm each independent screen, action, target, overlay host, field, state, and entity has non-ambiguous semantic evidence.
6. Confirm top-level screens have no parent marker, generic mounts have no product identity, visual state has semantic state, and unavailable surrounding UI has no dead action hook.
7. For persisted mutations, test the latest-data reread and `stale` rerender path where that behavior applies.
