# HQ Replica

A Roam Depot extension that paints an **HQ** chip on HQ for Action replica TODO blocks and adds three command-palette commands. It started from the `roam-extension-template` scaffold and keeps that lifecycle boundary intact.

Replica identity is a bare `HQ::` child block under a TODO/DONE parent, plus an optional uid index on the `roam/hq/metadata` page. v1's only write is appending that `HQ::` child via the insert-marker command — never TODO/DONE, `BT_attr*`, or `#[[task-status/…]]`. See `docs/task-plugin-contract.md` for the coexistence boundary with Better Tasks, Task Status Tags, roam-auto-attribute, and roam-grid.

## Install

In the target Roam graph: **Settings → Roam Depot → Developer mode → Developer Extensions → Load extension**.

Hosted URL (auto-starts):

```
https://svyk.github.io/roam-hq/
```

Include `https://`. Do not append `/extension.js`. Confirm `https://svyk.github.io/roam-hq/README.md` and `/extension.js` open publicly. Installs are per client (desktop, browser, phone each need the URL). Same-session stale cache: remove that exact URL entry and add it again.

Local folder: repository root (the folder with `README.md` and `extension.js`), after `npm run build`. Local-folder mounts need a fresh filesystem grant every session.

## Commands

- `HQ: today` — list replica task names (with any `BT_attrDue::` text), capped at 20. No network.
- `HQ: insert marker` — append a bare `HQ::` child under the focused TODO/DONE block. Fails closed on `BT_attr*` blocks, Better Tasks-owned blocks, ambiguous ownership, or an existing marker.
- `HQ: version` — log and toast the running version.

## Settings

- **Enabled** (switch, default on) — paint HQ chips.
- **Chip label** (text, default `HQ`) — chip text.

## Development

```bash
npm run dev    # initial build, then rebuild src/ changes
npm run build  # generate root and deploy artifacts
npm test       # node:test suite
npm run scan:secrets     # fail on common committed credentials
npm run verify:generated # compare source with root/Pages artifacts
npm run check  # build, syntax check, and tests
```

There are no runtime dependencies. The sole build-time dependency is exactly pinned `esbuild`, with its complete dependency graph locked in `package-lock.json`. It bundles `src/extension.js` and legitimate relative modules into one browser ESM file while preserving the default Roam lifecycle export. Browser targeting makes unresolved packages and Node built-ins hard build failures, and an explicit build guard rejects HTTP(S) imports so the published extension is self-contained. The build emits no source map.

Run `npm ci --ignore-scripts --no-audit --no-fund` once after cloning and whenever the lock changes. The official Depot entry point, `build.sh`, performs that clean locked install itself before building, including when invoked from another working directory. CI and Pages install once and then call the npm checks directly to avoid redundant installs.

The secret scanner covers common Roam, OpenAI, Anthropic, GitHub, Google, AWS, Slack, and private-key formats. Fix a finding rather than suppressing it. For a genuinely synthetic false positive, put `secret-scan: allow RULE-ID -- REASON` on the same or immediately preceding line; the reason must contain at least eight characters and is reported by CI.

Never put API keys, graph tokens, private prompts, or graph data in source code. Store user-entered configuration with `extensionAPI.settings`; review whether a setting is suitable for graph sync before using it for sensitive credentials.

## Roam lifecycle

`src/extension.js` exports `{ onload, onunload }` as the default export, as required by Roam. `onload` also returns a cleanup callback. Both paths share one idempotent lifecycle instance, so reloads cannot leave a second active runtime.

Roam automatically removes extension-scoped command palette commands, slash commands, the settings panel, and `extension.css`. `src/lifecycle.js` also explicitly unregisters commands and owns resources Roam does not remove: pull watches, DOM nodes, listeners, observers, timeouts, and intervals. Add every new long-lived resource to this lifecycle.

The settings panel follows the current Extension API contract: `get` returns `null` for an unset key, `set` persists a JSON value, and `settings.panel.create` automatically stores switch/input/select controls by row `id`.

Reference: [Roam Depot/Extension API](https://roamdocs.fyi/developer-documentation/roam-depot-extension-api).

## Install as a Developer Extension

First run `npm ci --ignore-scripts --no-audit --no-fund`, then `npm run build`. In the target Roam graph, open **Settings → Roam Depot**, enable **Developer mode**, then use **Developer Extensions → Load extension**.

For a local build:

1. Choose **Local folder**.
2. Select this repository root—the folder containing `README.md`, `extension.js`, and optional `extension.css`.
3. Local-folder extensions do not auto-start after a new app session because the browser requires a fresh filesystem permission. Load the folder again from Developer Extensions, or use `Ctrl-D`, then `Ctrl-R`.

For a hosted build:

1. Enable GitHub Pages with **GitHub Actions** as the repository's Pages source.
2. Choose **URL** in Roam and enter the public root URL exactly as `https://OWNER.github.io/REPOSITORY`—include `https://`, and do not append `/extension.js`.
3. Confirm that `https://OWNER.github.io/REPOSITORY/README.md` and `/extension.js` open publicly. URL extensions auto-start and are downloaded again when Roam opens or the developer extensions reload.

Developer extensions are installed **per client, not synced through the graph**. Repeat the URL installation on every desktop/browser profile or mobile client that should run it. Reload all developer extensions with `Ctrl-D`, then `Ctrl-R`, or use **Settings → Roam Depot → Developer Extensions → Reload**.

## GitHub Pages and Depot

On a push to `main`, CI builds, scans, and tests first. Both workflows then require `git diff --exit-code` for generated artifacts. Pages upload and deployment cannot run when validation or drift detection fails. The published `deploy/extension.js` and `extension.css` are byte-for-byte identical to the root artifacts used for a Depot submission.

For personal testing, add the repository's Pages URL in Roam Depot developer mode as described above. A future Depot submission should use the same reviewed source and root artifacts, with the repository pinned according to Roam Depot's current submission requirements.

## Release checklist

- Update `package.json` and `CHANGELOG.md`.
- Run `npm run check`.
- Inspect the generated diff and scan it for secrets.
- Commit source and generated artifacts together.
- Tag the release after `main` is green.
- Reload the developer extension in a disposable test graph before publishing.

## License

[MIT](LICENSE)
