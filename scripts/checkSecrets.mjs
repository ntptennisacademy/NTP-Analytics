import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const failures = [];

for (const file of tracked) {
  const basename = path.basename(file).toLowerCase();
  if ((basename === '.env' || basename.startsWith('.env.')) &&
      !['.env.example', '.env.template'].includes(basename)) {
    failures.push(`${file}: environment file must not be committed`);
    continue;
  }

  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  const directSecretPatterns = [
    /sb_secret_[A-Za-z0-9_-]{20,}/g,
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
    /\bsk_live_[A-Za-z0-9]{16,}\b/g,
    /\b(BILLPLZ_SECRET_KEY|BILLPLZ_X_SIGNATURE_KEY|SSO_SHARED_SECRET)\s*=\s*(?!<|your-|example|$)[^\s#]{8,}/gim,
  ];
  if (directSecretPatterns.some(pattern => pattern.test(content))) {
    failures.push(`${file}: possible secret value detected`);
  }

  for (const token of content.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? []) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') failures.push(`${file}: service-role JWT detected`);
    } catch {
      // Ignore strings that only resemble a JWT.
    }
  }
}

if (failures.length) {
  console.error(`Secret check failed:\n${[...new Set(failures)].map(item => `- ${item}`).join('\n')}`);
  process.exit(1);
}

console.log(`Secret check passed for ${tracked.length} tracked files.`);
