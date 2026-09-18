# Style Rules

- Keep the bundled LoFi foundation. Use white, gray, and black with system fonts and restrained spacing, borders, and radii.
- Do not add gradients, decorative shadows, branded colors, ornamental imagery, or visual polish unless explicitly requested.
- Do not use color alone to convey product state.
- Reuse existing component and layout styles before adding route-specific CSS. Put route-specific exceptions in `styles/pages/`; promote stable repeated patterns into `styles/components/` or `styles/layout/`.
- Keep platform identity and product behavior in semantic DOM evidence, not only CSS.
- Keep responsive CSS breakpoints aligned with the 430px App / 431px Web platform contract.
- When matching a provided Figma frame, use it as the source of truth for structure and confirmed platform-specific UX. Preserve Web/App differences.
- Place reusable feedback styles in `styles/components/`. Alerts are centered on both platforms. Toasts sit 32px from the Web right and bottom edges, and at the exact center of the App screen.
