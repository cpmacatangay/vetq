#!/usr/bin/env node
// Enables the repository commit-msg hook without overwriting an existing custom hooks path.
import { execFileSync } from 'node:child_process';

function configuredHooksPath() {
  try {
    return execFileSync('git', ['config', '--get', 'core.hooksPath'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

const current = configuredHooksPath();
if (current === '.githooks') {
  console.log('Commit hook already enabled (core.hooksPath=.githooks).');
} else if (current) {
  console.error(`core.hooksPath is already set to "${current}"; not overwriting it.`);
  console.error('Merge .githooks/commit-msg into that directory, or run: git config core.hooksPath .githooks');
  process.exit(1);
} else {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'inherit' });
  console.log('Commit hook enabled (core.hooksPath=.githooks).');
}
