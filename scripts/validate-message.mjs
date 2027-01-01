#!/usr/bin/env node
// Validates a commit subject or pull-request title against the repository message standard (CONTRIBUTING.md).
const raw = process.argv.slice(2).join(' ').trim();
const TYPES = 'feat|fix|docs|test|refactor|style|perf|build|ci|chore|revert';
const pattern = new RegExp(`^(${TYPES})(\\([a-z0-9][a-z0-9-]*\\))?: \\S.*[^.]$`);

function fail(message) {
  console.error(`Invalid message: ${message}`);
  console.error(`Got: ${raw || '(empty)'}`);
  console.error('Expected: <type>(<scope>): <summary> — see CONTRIBUTING.md (e.g. "docs(conventions): standardize messages")');
  process.exit(1);
}

if (!raw) {
  console.error('Usage: node scripts/validate-message.mjs "<commit subject or PR title>"');
  process.exit(2);
}
if (raw.length > 90) fail('subject must be 90 characters or fewer (GitHub appends " (#N)" on squash merge)');
if (!pattern.test(raw)) {
  fail(
    'must start with a type (feat, fix, docs, test, refactor, style, perf, build, ci, chore, revert), optional (scope), then ": " and a summary without a trailing period',
  );
}
console.log(`Message OK: ${raw}`);
