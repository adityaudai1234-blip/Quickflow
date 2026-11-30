# Contributing to QuickFlow

Thank you for contributing to QuickFlow!

## Architectural Rules

1. **Preserve Browser Isolation**: Shared modules in `src/components/`, `src/features/`, `src/state/`, and `src/core/execution/` must never reference `chrome.*` or `browser.*` directly. Route all platform capabilities through `IBrowserCompatibilityAdapter` (`src/core/browser/`).
2. **No Unsafe Code Execution**: Never introduce `eval()`, `new Function()`, or dynamic HTML injection (`dangerouslySetInnerHTML` / raw `innerHTML` with untrusted inputs).
3. **Avoid Native Blocking Dialogs**: Never call `window.alert()`, `window.confirm()`, or `window.open()` in extension UI panels or modals; use in-app modals and `browserAdapter.tabs.createTab()`.
4. **Keep Both Targets in Sync**: Verify changes across both Chrome MV3 (`extension/chrome/manifest.json`) and Firefox WebExtensions MV3 (`extension/firefox/manifest.json`).

## Development Workflow

```bash
npm run typecheck
npm run lint
npm test
npm run build:all
npm run package:all
```

All PRs should add or update Vitest coverage under `src/test/` and leave `npm run typecheck`, `npm run lint`, `npm test`, and `npm run package:all` passing cleanly.
