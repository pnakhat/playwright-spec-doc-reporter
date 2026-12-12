# Contributing

Thanks for helping. Issues, docs fixes and pull requests are all welcome. Issues labelled [good first issue](https://github.com/pnakhat/playwright-spec-doc-reporter/labels/good%20first%20issue) are a good place to start.

## Setup

```bash
git clone https://github.com/pnakhat/playwright-spec-doc-reporter.git
cd playwright-spec-doc-reporter
npm ci
npm run build
```

| Task | Command |
|------|---------|
| Typecheck | `npm run lint` |
| Unit tests | `npm test` |
| Report UI tests | `npx playwright install chromium && npm run test:e2e` |
| Render a sample report | `npm run render:sample`, then open `examples/basic-demo/sample-output/index.html` |

## Rules of the codebase

- ESM only: relative imports end in `.js`, also from `.ts` files.
- No runtime dependencies. The report is one self-contained HTML file (no CDN links).
- Edit `src/`, never `dist/`.
- API keys come from environment variables only.

## Pull requests

- One change per pull request, with a test when it changes behaviour.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`fix:`, `feat:`, `docs:`), as in the git log.
- To release, bump `version` in `package.json` in your PR. CI publishes to npm and creates the GitHub release when it is merged.

Questions are welcome in [Discussions](https://github.com/pnakhat/playwright-spec-doc-reporter/discussions).
