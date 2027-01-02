import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  consolidateUnreleased,
  type SemVerBump,
} from '../src/shared/changelog/changelogCore.ts';

function isSemVerBump(value: string): value is SemVerBump {
  return value === 'major' || value === 'minor' || value === 'patch';
}

function writeJsonPreservingEol(
  filePath: string,
  originalRaw: string,
  data: unknown,
): void {
  const eol = originalRaw.includes('\r\n') ? '\r\n' : '\n';
  const serialized = `${JSON.stringify(data, null, 2)}\n`.replace(/\n/g, eol);
  writeFileSync(filePath, serialized, 'utf-8');
}

const args = process.argv.slice(2);
let bump: SemVerBump | undefined;
let releaseDate: string | undefined;

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--date') {
    const value = args[i + 1];
    if (!value) {
      console.error('Falta el valor YYYY-MM-DD después de --date.');
      process.exit(1);
    }
    releaseDate = value;
    i += 1;
    continue;
  }
  if (isSemVerBump(arg) && !bump) {
    bump = arg;
    continue;
  }
  console.error(
    `Argumento no válido: "${arg}". Uso: npm run release -- [patch|minor|major] [--date YYYY-MM-DD]`,
  );
  process.exit(1);
}

const cwd = process.cwd();
const changelogPath = resolve(cwd, 'CHANGELOG.md');
const packageJsonPath = resolve(cwd, 'package.json');
const packageLockPath = resolve(cwd, 'package-lock.json');

if (!existsSync(changelogPath) || !existsSync(packageJsonPath)) {
  console.error('Se requieren CHANGELOG.md y package.json en la raíz del proyecto.');
  process.exit(1);
}

const changelogRaw = readFileSync(changelogPath, 'utf-8');
const packageJsonRaw = readFileSync(packageJsonPath, 'utf-8');
const pkg = JSON.parse(packageJsonRaw) as { version?: string; [key: string]: unknown };

if (!pkg.version) {
  console.error('El archivo package.json no define el campo "version".');
  process.exit(1);
}

try {
  const consolidated = consolidateUnreleased(changelogRaw, {
    currentVersion: pkg.version,
    bump,
    releaseDate,
  });

  writeFileSync(changelogPath, consolidated.markdown, 'utf-8');

  pkg.version = consolidated.nextVersion;
  writeJsonPreservingEol(packageJsonPath, packageJsonRaw, pkg);

  if (existsSync(packageLockPath)) {
    const lockRaw = readFileSync(packageLockPath, 'utf-8');
    const lock = JSON.parse(lockRaw) as {
      version?: string;
      packages?: Record<string, { version?: string; [key: string]: unknown }>;
      [key: string]: unknown;
    };
    lock.version = consolidated.nextVersion;
    if (lock.packages && lock.packages['']) {
      lock.packages[''].version = consolidated.nextVersion;
    }
    writeJsonPreservingEol(packageLockPath, lockRaw, lock);
  }

  console.log(
    `Versión ${consolidated.nextVersion} (${consolidated.releaseDate}) consolidada en CHANGELOG.md, package.json y package-lock.json.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
