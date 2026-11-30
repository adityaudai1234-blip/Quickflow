# QuickFlow Security & Privacy Policy

QuickFlow is designed as a **local-first, privacy-respecting browser extension**.

## Privacy Guarantees

- **Zero Telemetry or External Tracking**: QuickFlow does not send workflows, URLs, logs, usage analytics, or variable values to external servers.
- **Local Storage Only**: Workflows, folders, tags, preferences, logs, and recovery snapshots are stored strictly within your browser's local extension storage area (`chrome.storage.local` / `browser.storage.local`).

## Permission Model (Least Privilege)

- **Required Install Permissions**: Only `storage`, `activeTab`, and `contextMenus` are requested at install time.
- **Optional Permissions**: `tabs`, `scripting`, `alarms`, `notifications`, and `https://*/*` / `http://*/*` host access are declared as optional permissions and requested only when enabled or required by the user.

## Safe Execution & Input Hardening

- **No Dynamic Code Evaluation**: Condition and expression evaluation uses QuickFlow's custom recursive-descent tokenizer/parser (`SafeExpressionEvaluator`) with zero `eval()` or `new Function()` usage.
- **URL Scheme Restrictions**: Navigation, new-tab actions, and background context-menu helpers permit `http://` and `https://` targets and reject `javascript:`, `data:`, `vbscript:`, and `file:` URLs as well as browser-internal pages (`chrome://`, `about:`, `moz-extension://`).
- **Sensitive Variable Protection**: Variables marked `sensitive: true` are redacted (`[REDACTED]`) in `type_text` execution logs, `Set Variable` logs, execution snapshots, desktop notifications, and exported JSON files (values cleared to `""`).
- **Safe Retry & Recovery Boundaries**: Actions with uncertain side effects are blocked from automatic replay after worker suspension or failures (`RetrySafetyManager`, `RecoveryManager`).
- **Import Validation Guards**: Imported JSON files enforce a 5 MB payload ceiling, reject prototype-pollution keys (`__proto__`, `constructor`, `prototype`) and excessive nesting, bound workflow/node/edge counts, sanitize metadata strings, and never auto-execute or auto-grant permissions upon import.

## Reporting Security Issues

If you discover a security concern, please open a private report with reproduction details rather than posting live exploit payloads publicly.
