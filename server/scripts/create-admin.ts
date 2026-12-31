import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { loadConfig } from '../src/config.ts';
import { migrate, openDb } from '../src/db.ts';
import { AppError } from '../src/errors.ts';
import { createUser } from '../src/services/auth.ts';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      username: { type: 'string' },
      password: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string' },
    },
    allowPositionals: false,
  });

  let username = values.username;
  let password = values.password;
  if ((!username || !password) && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    username ??= await rl.question('Username: ');
    password ??= await rl.question('Password: ');
    rl.close();
  }
  if (!username || !password) {
    console.error(
      'Usage: npm run create-admin -- --username <name> --password <password> [--name "Display Name"] [--role admin]',
    );
    process.exit(1);
  }

  const config = loadConfig();
  const db = openDb(join(config.dataDir, 'vetq.db'));
  try {
    migrate(db, { clinicTz: config.clinicTz });
    const user = createUser(db, {
      username,
      displayName: values.name ?? username,
      role: values.role ?? 'admin',
      password,
    });
    console.log(`Account "${user.username}" created with role ${user.role}.`);
  } catch (err) {
    console.error(err instanceof AppError ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

await main();
