import fs from 'node:fs';
import path from 'node:path';

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason }));
  process.exit(0);
}

function allow() {
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
  process.exit(0);
}

function isProtectedEnvFile(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const base = path.basename(filePath).toLowerCase();
  if (base === '.env.example' || base === '.dev.vars.example') return false;
  return (
    base === '.env' ||
    base.startsWith('.env.') ||
    base === '.dev.vars' ||
    base.startsWith('.dev.vars.')
  );
}

const raw = readStdin().trim();
if (!raw) {
  allow();
}

let payload;
try {
  payload = JSON.parse(raw);
} catch {
  allow();
}

const toolName = payload?.toolCall?.name || '';
const args = payload?.toolCall?.args || {};

if (toolName === 'write_file' || toolName === 'edit_file') {
  const target = args.Path || args.TargetFile || args.path || '';
  if (isProtectedEnvFile(target)) {
    deny(`Blocked write to protected secret file: ${path.basename(target)}`);
  }
  allow();
}

if (toolName === 'run_command') {
  const cmd = String(args.CommandLine || args.command || '');

  // Block recursive forced deletion (rm -rf, rm -fr, rm -r -f, etc.)
  if (/\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\s+--force|--force\s+--recursive|-r\s+-f|-f\s+-r)\b/i.test(cmd)) {
    deny('Blocked destructive command matching rm -rf.');
  }

  // Block git push --force / -f / --force-with-lease? Block --force and -f explicitly.
  if (/\bgit\s+push\b[^\n]*(\s--force\b|\s-f\b|\s--force-with-lease\b)/i.test(cmd)) {
    deny('Blocked destructive command matching git push --force.');
  }

  // Block shell writes/redirects/copies to .env or .dev.vars
  const envWritePatterns = [
    /(>|>>|\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\btee\b|\bcp\b|\bCopy-Item\b|\bmv\b|\bMove-Item\b|\btouch\b|\bNew-Item\b)[^\n|;]*([\\/\s'"]|^)(\.env(\.(?!example\b)[\w.-]+)?|\.dev\.vars(\.(?!example\b)[\w.-]+)?)(\b|['"]|$)/i,
    /([\\/\s'"]|^)(\.env(\.(?!example\b)[\w.-]+)?|\.dev\.vars(\.(?!example\b)[\w.-]+)?)['"]?\s*\|/i,
  ];
  for (const re of envWritePatterns) {
    if (re.test(cmd)) {
      deny('Blocked shell write to protected .env or .dev.vars file.');
    }
  }

  allow();
}

allow();
