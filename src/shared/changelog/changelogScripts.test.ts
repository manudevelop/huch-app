import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const projectRoot = resolve(__dirname, '../../..');
const checkScriptPath = resolve(projectRoot, 'scripts/check-changelog.ts');
const releaseScriptPath = resolve(projectRoot, 'scripts/release-changelog.ts');
const notesScriptPath = resolve(projectRoot, 'scripts/extract-release-notes.ts');

const tempDirs: string[] = [];

function createTempRepo(options: {
  version?: string;
  changelog: string;
}): string {
  const dir = mkdtempSync(join(tmpdir(), 'huchapp-changelog-'));
  tempDirs.push(dir);
  const version = options.version ?? '0.1.0';

  writeFileSync(
    join(dir, 'package.json'),
    `${JSON.stringify({ name: 'huch-app', version }, null, 2)}\n`,
    'utf-8',
  );
  writeFileSync(
    join(dir, 'package-lock.json'),
    `${JSON.stringify(
      {
        name: 'huch-app',
        version,
        lockfileVersion: 3,
        packages: {
          '': {
            name: 'huch-app',
            version,
          },
        },
      },
      null,
      2,
    )}\n`,
    'utf-8',
  );
  writeFileSync(join(dir, 'CHANGELOG.md'), options.changelog, 'utf-8');
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('scripts CLI de changelog y release', () => {
  it('check-changelog acepta [Unreleased] en modo normal pero falla en modo --release', () => {
    const dir = createTempRepo({
      version: '0.1.0',
      changelog: `# Historial de cambios

## [Unreleased]

### Novedades
- Se añadió la consulta del historial de cambios.

## [0.1.0] - 2027-01-02

### Novedades
- Lanzamiento inicial de HuchApp.
`,
    });

    const normalRun = spawnSync(process.execPath, [checkScriptPath], {
      cwd: dir,
      encoding: 'utf-8',
    });
    expect(normalRun.status).toBe(0);

    const releaseRun = spawnSync(
      process.execPath,
      [checkScriptPath, '--release'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(releaseRun.status).toBe(1);
    expect(releaseRun.stderr).toContain('[Unreleased]');
  });

  it('release-changelog consolida [Unreleased], actualiza package.json y package-lock.json, y luego supera --release', () => {
    const dir = createTempRepo({
      version: '0.1.0',
      changelog: `# Historial de cambios

## [Unreleased]

### Mejoras
- Carga más rápida del listado de movimientos.

## [0.1.0] - 2027-01-02

### Novedades
- Lanzamiento inicial de HuchApp.
`,
    });

    const releaseRun = spawnSync(
      process.execPath,
      [releaseScriptPath, '--date', '2027-01-15'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(releaseRun.status, releaseRun.stderr).toBe(0);

    const updatedPkg = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf-8'),
    ) as { version: string };
    const updatedLock = JSON.parse(
      readFileSync(join(dir, 'package-lock.json'), 'utf-8'),
    ) as { version: string; packages: { '': { version: string } } };
    const updatedChangelog = readFileSync(join(dir, 'CHANGELOG.md'), 'utf-8');

    expect(updatedPkg.version).toBe('0.2.0');
    expect(updatedLock.version).toBe('0.2.0');
    expect(updatedLock.packages[''].version).toBe('0.2.0');
    expect(updatedChangelog).toContain('## [Unreleased]\n\n## [0.2.0] - 2027-01-15');

    const checkAfter = spawnSync(
      process.execPath,
      [checkScriptPath, '--release'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(checkAfter.status, checkAfter.stderr).toBe(0);
  });

  it('release-changelog acepta override manual (major/minor/patch) y falla si [Unreleased] está vacío', () => {
    const dir = createTempRepo({
      version: '0.1.0',
      changelog: `# Historial de cambios

## [Unreleased]

### Correcciones
- Ajuste de contraste en botones secundarios.

## [0.1.0] - 2027-01-02

### Novedades
- Lanzamiento inicial de HuchApp.
`,
    });

    const majorRun = spawnSync(
      process.execPath,
      [releaseScriptPath, 'major', '--date', '2027-02-01'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(majorRun.status, majorRun.stderr).toBe(0);

    const pkgAfterMajor = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf-8'),
    ) as { version: string };
    expect(pkgAfterMajor.version).toBe('1.0.0');

    const emptyRun = spawnSync(process.execPath, [releaseScriptPath], {
      cwd: dir,
      encoding: 'utf-8',
    });
    expect(emptyRun.status).toBe(1);
    expect(emptyRun.stderr).toMatch(/no hay cambios pendientes/i);
  });

  it('extract-release-notes imprime el bloque de package.json por defecto, acepta versión explícita y falla si no existe', () => {
    const dir = createTempRepo({
      version: '0.2.0',
      changelog: `# Historial de cambios

## [Unreleased]

### Novedades
- Cambio pendiente en desarrollo.

## [0.2.0] - 2027-01-15

### Mejoras
- Carga más rápida del resumen mensual.

## [0.1.0] - 2027-01-02

### Novedades
- Versión inicial de HuchApp.
`,
    });

    const defaultRun = spawnSync(process.execPath, [notesScriptPath], {
      cwd: dir,
      encoding: 'utf-8',
    });
    expect(defaultRun.status, defaultRun.stderr).toBe(0);
    expect(defaultRun.stdout.trim()).toBe(
      '### Mejoras\n- Carga más rápida del resumen mensual.',
    );

    const explicitRun = spawnSync(
      process.execPath,
      [notesScriptPath, '0.1.0'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(explicitRun.status, explicitRun.stderr).toBe(0);
    expect(explicitRun.stdout.trim()).toBe(
      '### Novedades\n- Versión inicial de HuchApp.',
    );

    const missingRun = spawnSync(
      process.execPath,
      [notesScriptPath, '9.9.9'],
      {
        cwd: dir,
        encoding: 'utf-8',
      },
    );
    expect(missingRun.status).toBe(1);
    expect(missingRun.stderr).toContain('9.9.9');
  });
});
