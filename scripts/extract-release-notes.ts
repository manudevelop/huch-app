import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractReleaseNotes } from '../src/shared/changelog/changelogCore.ts';

const args = process.argv.slice(2);
if (args.length > 1) {
  console.error('Uso: npm run changelog:notes -- [X.Y.Z]');
  process.exit(1);
}

const cwd = process.cwd();
const changelogPath = resolve(cwd, 'CHANGELOG.md');
const packageJsonPath = resolve(cwd, 'package.json');

if (!existsSync(changelogPath)) {
  console.error('No se encontró CHANGELOG.md en la raíz del proyecto.');
  process.exit(1);
}

let targetVersion = args[0];
if (!targetVersion) {
  if (!existsSync(packageJsonPath)) {
    console.error(
      'No se especificó versión y no se encontró package.json en la raíz del proyecto.',
    );
    process.exit(1);
  }
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf-8')) as {
    version?: string;
  };
  if (!pkg.version) {
    console.error('El archivo package.json no define el campo "version".');
    process.exit(1);
  }
  targetVersion = pkg.version;
}

try {
  const markdown = readFileSync(changelogPath, 'utf-8');
  const notes = extractReleaseNotes(markdown, targetVersion);
  process.stdout.write(notes);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
