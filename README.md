# Folio Press 2.0 — Premium Editorial Studio

Folio Press is a local-first React and TipTap document studio. Use the Files panel to open, import, organize or back up documents. The inspector holds page design, publishing settings, version history, review and Gemini Copilot.

## Run locally

Use Node.js 24 and Bun. The lockfile pins the dependencies used to check the upgrade.

```sh
bun install --frozen-lockfile
npm run dev
```

Open [the local studio](http://localhost:3000). Set PORT to change the server port. For optional AI features, supply GEMINI_API_KEY to the server through its environment or a local, untracked .env file. Keep keys out of browser code and version control. The editor works without a key.

## Keep your workspace

Documents, preferences, images and checkpoints live in the browser's IndexedDB for the current origin and profile. Before changing domains, ports or browser profiles, use **Export Center → Workspace backup** and keep the downloaded .folio file. Import it through **Files → Import** on the new origin. Restoring a backup replaces documents with matching IDs.

## Production

Run `npm run build`, then start the server with `NODE_ENV=production` and `npm start`. The server serves the compiled frontend and handles the Gemini endpoints. A source push alone does not publish an AI Studio preview.

## Checks

```sh
npm run lint
node --import tsx --test src/utils/documentEngine.test.ts
npm run build
```

With the app running and Playwright plus Chromium available, run `node .playwright-cli/responsive.mjs` for the six viewport checks. FOLIO_URL and CHROMIUM_PATH override the default local URL and browser. The original `.playwright-cli/verify.js` is a page function for a Playwright runner. Run it on a loaded studio page in a disposable browser context. It creates a test document and writes screenshots and exports into .playwright-cli.

## Keyboard shortcuts

Ctrl+K opens commands or edits a selected link. Ctrl+F or Ctrl+H opens find and replace. Ctrl+Alt+M adds a comment to selected text. Ctrl+J opens AI assistance. F11 toggles focus mode. Ctrl+/ shows the full shortcut list.
