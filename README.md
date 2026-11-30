# QuickFlow — Visual Browser Workflow Automation (`v1.0.0`)

QuickFlow is a local-first, cross-browser visual workflow automation extension for **Google Chrome (Manifest V3)** and **Mozilla Firefox (WebExtensions MV3)**. Design multi-step browser automations using connected visual blocks instead of writing scripts.

## Key Capabilities

- **Visual Node-Based Editor (`@xyflow/react`)**: Drag-and-drop canvas, mini-map, snap-to-grid, live validation, undo/redo, keyboard shortcuts, and full/compact node view modes.
- **Browser Automation Engine**: Create/manage tabs, navigate URLs, wait for delays or DOM visibility, click elements, type text, and extract page text, attributes, input values, and element counts.
- **Variables, Conditions & Loops**: Workflow and dynamic `{{variable}}` interpolation, nested AND/OR condition groups, safe expression evaluation (without `eval` or `new Function`), count/for-each/while/elements loops, and `break`/`continue` control.
- **Debugging, Execution Logs & Safe Recovery**: Breakpoints, Pause/Resume/Step Over/Step Into/Step Out, variable live editing, run history, execution snapshots, and MV3 service-worker restart recovery that never replays ambiguous side effects.
- **Templates, Folders, Tags & Transfer**: Built-in workflow templates, folder/tag organization, favorites, search, sanitized JSON export, and pre-import safety inspection.
- **Cross-Browser Architecture**: Normalized compatibility layer separating shared React/engine code from Chrome (`chrome.*`) and Firefox (`browser.*`) extension APIs.

## Tech Stack

- React 19, TypeScript, Vite 8, Tailwind CSS v4
- `@xyflow/react`, Zustand 5, Lucide Icons
- Vitest 5, esbuild (extension background & content script bundling)
- WebExtensions Manifest V3 (Chrome Service Worker + Firefox Background Scripts)

## Development & Build Scripts

```bash
# Install dependencies
npm install

# Run local web preview (http://localhost:3000)
npm run dev

# Type-check & lint
npm run typecheck
npm run lint

# Run automated Vitest test suite
npm test

# Build web preview + Chrome extension + Firefox extension
npm run build:all

# Build & package release ZIP archives in dist/
npm run package:all
```

Release archives are generated at:
- `dist/quickflow-chrome-v1.0.0.zip`
- `dist/quickflow-firefox-v1.0.0.zip`

## Loading Unpacked Extensions for Testing

- **Google Chrome**: Build with `npm run build:chrome`, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/chrome/`.
- **Mozilla Firefox**: Build with `npm run build:firefox`, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `dist/firefox/manifest.json`.

See [TESTING_GUIDE.md](./TESTING_GUIDE.md) for full real-browser verification and store submission checklists.

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Cross-browser architecture, state stores, and execution engine internals
- [USER_GUIDE.md](./USER_GUIDE.md) — Visual editor, nodes, variables, debugging, templates, and shortcuts
- [TESTING_GUIDE.md](./TESTING_GUIDE.md) — Manual browser verification, MV3 lifecycle tests, and store release checklists
- [SECURITY.md](./SECURITY.md) — Local-first privacy guarantees, expression safety, permission model, and import hardening
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Project conventions, testing requirements, and build checks
- [CHANGELOG.md](./CHANGELOG.md) — Release history through `v1.0.0`
