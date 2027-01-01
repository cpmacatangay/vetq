<!--
PR title must follow Conventional Commits: <type>(<scope>): <summary>
e.g. "docs(ci): add clinic deployment runbook, CI and GitHub templates"
Keep every heading below; write N/A where a section does not apply. Standard: CONTRIBUTING.md
-->

## Summary

<!-- What changes, why, and which users/screens are affected. -->

## Type of change

- [ ] Bug fix
- [ ] Feature
- [ ] Design / UI (DESIGN.md updated if tokens or components changed)
- [ ] Documentation / tooling / CI

## Changes

-

## Screens checked (UI changes)

- [ ] Landing `/` (1440, 390)
- [ ] Kiosk `/kiosk` (1920×1080 + 1080×1920)
- [ ] Public display `/display` (1920×1080 + 1080×1920)
- [ ] Staff console `/staff` (1440, 820, 390, signed in + out)
- [ ] Admin `/admin` (1440, signed in + out + non-admin denied)
- [ ] N/A — no UI changes

## How it was verified

- [ ] `npm run build`
- [ ] `npm test`
- [ ] `npm run test:e2e`
- [ ] Manual walkthrough on a fresh production build (`npm start`)
- [ ] Screenshots attached (before/after for UI changes)
- [ ] N/A — state what was checked instead

## Restart after rebuild

<!-- Static assets are cached when the server starts; restart `npm start` after `npm run build`. -->

- [ ] Server restarted after the last `npm run build` (required for client changes)
- [ ] N/A — no client build output changed

## Deployment notes

<!-- Env vars, migrations, backup/restore impact, restart required? -->

## Risk and rollback

<!-- What could break for a clinic, and how to undo it. -->

## Related issues

Closes #

Refs #
