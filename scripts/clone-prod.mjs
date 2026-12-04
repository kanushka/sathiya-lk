// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
// Copies production Firestore and Auth into .emulator-data/prod, for `pnpm dev:local --prod`.
// Reads prod only. The one write is a temporary managed export under gs://$CLONE_BUCKET/_emulator-clone/, deleted afterwards.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = 'sathiya-lk';
// Must share the database location (nam5), which the us-east1 storage bucket does not.
const BUCKET = process.env.CLONE_BUCKET ?? `${PROJECT}-backups`;
const DEV_PASSWORD = process.env.CLONE_PASSWORD ?? 'dev-pass-1';
const OUT = fileURLToPath(new URL('../.emulator-data/prod', import.meta.url));
const TMP = `${OUT}.tmp`;

const sh = (cmd, args) => {
  console.log(`$ ${cmd} ${args.join(' ')}`);
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
};

rmSync(TMP, { recursive: true, force: true });
mkdirSync(join(TMP, 'firestore_export'), { recursive: true });
mkdirSync(join(TMP, 'auth_export'), { recursive: true });

const prefix = `clone-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const gcsDir = `gs://${BUCKET}/_emulator-clone/${prefix}`;
try {
  sh('gcloud', ['firestore', 'export', gcsDir, `--project=${PROJECT}`, '--quiet']);
  sh('gcloud', ['storage', 'cp', '--recursive', `${gcsDir}/*`, join(TMP, 'firestore_export')]);
} finally {
  try {
    sh('gcloud', ['storage', 'rm', '--recursive', gcsDir]);
  } catch {
    console.warn(`Could not delete ${gcsDir}. Remove it by hand.`);
  }
}
const metadataFile = readdirSync(join(TMP, 'firestore_export')).find((f) => f.endsWith('.overall_export_metadata'));
if (!metadataFile) throw new Error('Export has no .overall_export_metadata file');

const rawAuth = join(TMP, 'auth-raw.json');
sh('pnpm', ['exec', 'firebase', 'auth:export', rawAuth, '--format=json', `--project=${PROJECT}`]);
const { users = [] } = JSON.parse(readFileSync(rawAuth, 'utf8'));
rmSync(rawAuth);

// Real password hashes cannot be checked by the emulator, so every user gets DEV_PASSWORD (and a password provider if they used Google).
const emuUsers = users.map(({ passwordHash: _h, salt: _s, ...u }, i) => {
  const providers = [...(u.providerUserInfo ?? [])];
  if (u.email && !providers.some((p) => p.providerId === 'password')) {
    providers.push({ providerId: 'password', email: u.email, federatedId: u.email, rawId: u.email, displayName: u.displayName });
  }
  const salt = `fakeSalt${i}`;
  return {
    ...u,
    providerUserInfo: providers,
    ...(u.email ? { passwordHash: `fakeHash:salt=${salt}:password=${DEV_PASSWORD}`, salt, passwordUpdatedAt: Date.now() } : {}),
  };
});
writeFileSync(join(TMP, 'auth_export', 'accounts.json'), JSON.stringify({ kind: 'identitytoolkit#DownloadAccountResponse', users: emuUsers }));
writeFileSync(join(TMP, 'auth_export', 'config.json'), JSON.stringify({ signIn: { allowDuplicateEmails: false } }));

const version = sh('pnpm', ['exec', 'firebase', '--version']).trim();
writeFileSync(
  join(TMP, 'firebase-export-metadata.json'),
  JSON.stringify({
    version,
    firestore: { version, path: 'firestore_export', metadata_file: `firestore_export/${metadataFile}` },
    auth: { version, path: 'auth_export' },
  }),
);

rmSync(OUT, { recursive: true, force: true });
execFileSync('mv', [TMP, OUT]);
console.log(`\nCloned ${users.length} users and Firestore into ${OUT}.\nRun: pnpm dev:local --prod   (sign in as any user with password ${DEV_PASSWORD})`);
