import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateChangelog } from '../src/shared/changelog/changelogCore.ts';

const args = process.argv.slice(2);
const releaseMode = args.includes('--release');

for (const arg of args) {
  if (arg !== '--release') {
    console.error(`Argumento no reconocido: ${arg}`);
    process.exit(1);
  }
}

const cwd = process.cwd();
const changelogPath = resolve(cwd, 'CHANGELOG.md');
const packageJsonPath = resolve(cwd, 'package.json');

if (!existsSync(changelogPath)) {
  console.error('No se encontró CHANGELOG.md en la raíz del proyecto.');
  process.exit(1);
}

if (!existsSync(packageJsonPath)) {
  console.error('No se encontró package.json en la raíz del proyecto.');
  process.exit(1);
}

const changelogContent = readFileSync(changelogPath, 'utf-8');
const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf-8')) as {
  version?: string;
};

if (!pkg.version) {
  console.error('El archivo package.json no define el campo "version".');
  process.exit(1);
}

const result = validateChangelog(changelogContent, {
  releaseMode,
  expectedVersion: pkg.version,
});

if (!result.valid) {
  console.error('Error al validar CHANGELOG.md:');
  for (const issue of result.issues) {
    const prefix = issue.line ? `  - Línea ${issue.line}: ` : '  - ';
    console.error(`${prefix}${issue.message}`);
  }
  process.exit(1);
}

const latestVersion = result.parsed?.releases[0]?.version ?? 'sin versiones';
const modeLabel = releaseMode ? 'modo release (main)' : 'modo estándar';
console.log(
  `CHANGELOG.md válido (${modeLabel}; última versión publicada: ${latestVersion}).`,
);
