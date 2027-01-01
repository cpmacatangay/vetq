# Contributing to VetQ

The repository uses one message standard for every commit, pull request and issue. CI and an optional local git hook enforce the parts that can be checked automatically; this file is the single source of truth.

## 1. Commit messages and PR titles

Commits and pull-request titles follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <summary>
```

- **type** — one of `feat`, `fix`, `docs`, `test`, `refactor`, `style`, `perf`, `build`, `ci`, `chore`, `revert`.
- **scope** (optional) — the area touched: `client`, `server`, `db`, `queue`, `kiosk`, `display`, `staff`, `admin`, `e2e`, `ci`, `docs`, `deps`, `conventions`; other short lowercase scopes (letters, digits, hyphens) are allowed when none of these fits.
- **summary** — imperative, sentence case, no trailing period, one line; keep the whole subject line at or under 90 characters (GitHub appends ` (#N)` to the squash subject, which stays within 100).

Body (recommended for anything non-trivial), wrapped at 72 characters:

```text
<type>(<scope>): <summary>

What: what changed and where.
Why: the problem or reason it was needed.

Verification: the checks run (e.g. npm run build; npm test; npm run test:e2e).

Refs: #12
Co-Authored-By: Name <email>
```

Footers come last: `Closes #N` / `Refs: #N`, then `Co-Authored-By:` when a co-author contributed.

### Merge commits

`main` only accepts squash merges, and the **PR title becomes the commit subject on `main`** (with `(#N)` appended by GitHub). Write the PR title as the Conventional Commit you want on `main`:

```text
docs(ci): add clinic deployment runbook, CI and GitHub templates
```

Do not use merge commits or rebase merges, and do not edit the squash subject manually in a way that drops the `type(scope): ` prefix.

### Validation

```bash
node scripts/validate-message.mjs "docs(conventions): standardize commit, issue and PR messages"
npm run validate:message -- "fix(client): keep loading buttons at their original width"
```

CI runs the same validator in a dedicated `Validate PR title` job whenever a pull-request title is opened, synchronized, reopened or edited (both `Validate PR title` and `Build, unit tests and E2E` are required checks on `main`). To validate local commits before they reach CI, enable the repository hook once per clone:

```bash
npm run hooks:install        # sets core.hooksPath to .githooks
```

`.githooks/commit-msg` rejects any commit whose subject line does not match the format above. `hooks:install` will not overwrite a `core.hooksPath` that is already set to another directory; it explains how to add the hook manually instead.

## 2. Pull requests

- **Title:** Conventional Commit format, as above.
- **Body:** fill in `.github/pull_request_template.md` in full — Summary, Type of change, Changes, Screens checked (UI changes), How it was verified, Restart after rebuild, Deployment notes, Risk and rollback, Related issues. Mark items as done or state N/A; do not delete headings.
- **Screens / UI changes:** list the screens and viewports you checked; `DESIGN.md` must be updated when tokens, components, type, spacing or layout rules change.
- **Verification:** run `npm run build`, `npm test` and `npm run test:e2e` before requesting review (CI runs the same on Linux).
- **Restart after rebuild:** static assets are cached when the server starts, so note that the server was restarted after `npm run build` (required for client changes).
- **Related issues:** use `Closes #N` for issues the PR resolves and `Refs #N` for follow-ups.
- **Branch protection:** `main` requires a pull request, green `Validate PR title` and `Build, unit tests and E2E` checks on the head commit against the latest `main`, linear history, resolved conversations, and no force pushes or deletions. Squash-merge only; the source branch is deleted on merge.

## 3. Issues

Issue titles start with the matching bracketed type followed by a sentence-case summary with no trailing period:

| Type | Title prefix | Template | Default label(s) |
| --- | --- | --- | --- |
| Bug | `[Bug]` | `.github/ISSUE_TEMPLATE/bug_report.md` | `bug` |
| Feature | `[Feature]` | `.github/ISSUE_TEMPLATE/feature_request.md` | `enhancement` |
| Deployment | `[Deploy]` | `.github/ISSUE_TEMPLATE/deployment_task.md` | `deployment` (add `hardware` when on-site) |
| Commercial | `[Commercial]` | `.github/ISSUE_TEMPLATE/commercial.md` | `commercial` |

Examples:

```text
[Bug] Kiosk idle reset fires while the keyboard is open
[Feature] Add a spoken recall count to the display announcement
[Deploy] Verify VetQ on clinic hardware: touch monitors, speakers and LAN sync
[Commercial] Decide commercial licence, pricing and support terms before first sale
```

- Pick the matching template and keep its headings: **Bug** — What happened, Steps to reproduce, Expected behaviour, Screen and device, Evidence, Release / commit; **Feature** — Problem, Proposed solution, Alternatives considered, Rules to preserve, Acceptance criteria; **Deploy** — Clinic / environment, Task, Checklist, Acceptance, Evidence; **Commercial** — Context, Decisions needed, Acceptance, Evidence.
- Never paste real owner names, phone numbers or pet records; replace personal data with placeholders and keep credentials out of issues and PRs.
- Use `Refs #N` from commits/PRs to point at issues; close issues via `Closes #N` in the PR body.

## 4. Quick checklist

- [ ] Commit subjects and PR titles are `<type>(<scope>): <summary>`
- [ ] Commit body has `What:` / `Why:` / `Verification:` and footers (`Closes #N`, `Co-Authored-By:`)
- [ ] PR body follows `.github/pull_request_template.md` with every heading kept
- [ ] Issue titles use the bracketed type prefix and the matching template
- [ ] Screens/viewports listed for UI changes; `DESIGN.md` updated for design-system changes
