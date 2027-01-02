import { describe, expect, it } from 'vitest';
import {
  ALLOWED_CHANGELOG_SECTIONS,
  bumpSemVer,
  consolidateUnreleased,
  extractReleaseNotes,
  inferSemVerBump,
  validateChangelog,
} from './changelogCore.ts';

const VALID_BASE_CHANGELOG = `# Historial de cambios

Aquí puedes consultar las novedades, mejoras y correcciones de HuchApp pensadas para el día a día del hogar.

## [Unreleased]

## [0.1.0] - 2027-01-02

### Novedades
- Registro de gastos, ingresos y transferencias entre cuentas compartidas y personales.
- Copias de seguridad cifradas y sincronización opcional con Google Drive.
`;

describe('changelogCore', () => {
  it('expone exactamente las cuatro secciones permitidas para usuarios finales', () => {
    expect(ALLOWED_CHANGELOG_SECTIONS).toEqual([
      'Cambios importantes',
      'Novedades',
      'Mejoras',
      'Correcciones',
    ]);
  });

  it('valida un CHANGELOG.md correcto en modo normal y modo release', () => {
    const result = validateChangelog(VALID_BASE_CHANGELOG, {
      releaseMode: true,
      expectedVersion: '0.1.0',
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.parsed?.unreleased).toEqual([]);
    expect(result.parsed?.releases).toHaveLength(1);
    expect(result.parsed?.releases[0]).toEqual({
      version: '0.1.0',
      date: '2027-01-02',
      sections: [
        {
          title: 'Novedades',
          items: [
            'Registro de gastos, ingresos y transferencias entre cuentas compartidas y personales.',
            'Copias de seguridad cifradas y sincronización opcional con Google Drive.',
          ],
        },
      ],
    });
  });

  it('rechaza secciones técnicas o fuera de las permitidas para usuarios finales', () => {
    const markdown = `# Historial de cambios

## [Unreleased]

### Refactor interno
- Se movieron utilidades de TypeScript.

## [0.1.0] - 2027-01-02

### Novedades
- Primera versión lista para usar.
`;

    const result = validateChangelog(markdown);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes('Refactor interno'))).toBe(true);
  });

  it('rechaza enlaces a PRs, issues, commits, referencias #123 y hashes de commit', () => {
    const cases = [
      '- Nueva función (ver https://github.com/manudevelop/huch-app/pull/42).',
      '- Arreglado problema en https://github.com/manudevelop/huch-app/issues/12.',
      '- Detalle en https://github.com/manudevelop/huch-app/commit/9417f0b.',
      '- Mejora visual (#48).',
      '- Ajuste aplicado en 9417f0b para el pie de página.',
      '- Revisión técnica e8da750a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e.',
    ];

    for (const badLine of cases) {
      const markdown = `# Historial de cambios

## [Unreleased]

### Mejoras
${badLine}

## [0.1.0] - 2027-01-02

### Novedades
- Versión inicial.
`;
      const result = validateChangelog(markdown);
      expect(result.valid, `Debía rechazar: ${badLine}`).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });

  it('permite entradas en [Unreleased] en modo normal (PR a develop), pero las bloquea en modo release (PR a main)', () => {
    const withUnreleased = `# Historial de cambios

## [Unreleased]

### Correcciones
- Corregido el orden de los movimientos del mismo día.

## [0.1.0] - 2027-01-02

### Novedades
- Primera versión pública de HuchApp.
`;

    const developCheck = validateChangelog(withUnreleased);
    expect(developCheck.valid).toBe(true);

    const releaseCheck = validateChangelog(withUnreleased, {
      releaseMode: true,
      expectedVersion: '0.1.0',
    });
    expect(releaseCheck.valid).toBe(false);
    expect(releaseCheck.issues.some((issue) => issue.message.includes('[Unreleased]'))).toBe(true);
  });

  it('falla en modo release cuando package.json no coincide con la última versión de CHANGELOG.md', () => {
    const releaseCheck = validateChangelog(VALID_BASE_CHANGELOG, {
      releaseMode: true,
      expectedVersion: '0.2.0',
    });

    expect(releaseCheck.valid).toBe(false);
    expect(
      releaseCheck.issues.some(
        (issue) => issue.message.includes('0.2.0') && issue.message.includes('0.1.0'),
      ),
    ).toBe(true);
  });

  it('exige orden SemVer estrictamente descendente entre versiones publicadas', () => {
    const unordered = `# Historial de cambios

## [Unreleased]

## [0.1.0] - 2027-01-01

### Novedades
- Lanzamiento inicial.

## [0.2.0] - 2027-01-05

### Mejoras
- Orden incorrecto.
`;

    const result = validateChangelog(unordered);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message.toLowerCase().includes('orden'))).toBe(true);
  });

  it('infiere correctamente el salto SemVer según las secciones de [Unreleased]', () => {
    expect(
      inferSemVerBump([{ title: 'Correcciones', items: ['Arreglo puntual.'] }]),
    ).toBe('patch');

    expect(
      inferSemVerBump([
        { title: 'Novedades', items: ['Nueva pantalla.'] },
        { title: 'Correcciones', items: ['Arreglo puntual.'] },
      ]),
    ).toBe('minor');

    expect(
      inferSemVerBump([{ title: 'Mejoras', items: ['Carga más rápida.'] }]),
    ).toBe('minor');

    expect(
      inferSemVerBump([
        { title: 'Cambios importantes', items: ['Nuevo formato de copia de seguridad.'] },
        { title: 'Novedades', items: ['Nueva opción.'] },
      ]),
    ).toBe('major');
  });

  it('calcula correctamente incrementos SemVer', () => {
    expect(bumpSemVer('0.1.0', 'patch')).toBe('0.1.1');
    expect(bumpSemVer('0.1.4', 'minor')).toBe('0.2.0');
    expect(bumpSemVer('0.9.3', 'major')).toBe('1.0.0');
  });

  it('consolida [Unreleased] en una nueva versión inferida (minor) y deja [Unreleased] vacío', () => {
    const markdown = `# Historial de cambios

Aquí puedes consultar las novedades de HuchApp.

## [Unreleased]

### Novedades
- Nuevo filtro rápido por categoría en Movimientos.

### Correcciones
- Mejorada la lectura de importes largos en pantallas pequeñas.

## [0.1.0] - 2027-01-02

### Novedades
- Versión inicial de HuchApp.
`;

    const consolidated = consolidateUnreleased(markdown, {
      currentVersion: '0.1.0',
      releaseDate: '2027-01-10',
    });

    expect(consolidated.nextVersion).toBe('0.2.0');
    expect(consolidated.releaseDate).toBe('2027-01-10');
    expect(consolidated.markdown).toContain('## [Unreleased]\n\n## [0.2.0] - 2027-01-10');
    expect(consolidated.markdown).toContain('### Novedades\n- Nuevo filtro rápido por categoría en Movimientos.');
    expect(consolidated.markdown).toContain('### Correcciones\n- Mejorada la lectura de importes largos en pantallas pequeñas.');

    const check = validateChangelog(consolidated.markdown, {
      releaseMode: true,
      expectedVersion: '0.2.0',
    });
    expect(check.valid).toBe(true);
  });

  it('consolida [Unreleased] como patch cuando solo hay correcciones y permite override manual a major', () => {
    const markdown = `# Historial de cambios

## [Unreleased]

### Correcciones
- Corregido el redondeo en presupuestos compartidos.

## [0.1.0] - 2027-01-02

### Novedades
- Versión inicial.
`;

    const patchResult = consolidateUnreleased(markdown, {
      currentVersion: '0.1.0',
      releaseDate: '2027-01-08',
    });
    expect(patchResult.nextVersion).toBe('0.1.1');

    const majorResult = consolidateUnreleased(markdown, {
      currentVersion: '0.1.0',
      bump: 'major',
      releaseDate: '2027-01-08',
    });
    expect(majorResult.nextVersion).toBe('1.0.0');
    expect(majorResult.markdown).toContain('## [1.0.0] - 2027-01-08');
  });

  it('falla al intentar consolidar si [Unreleased] está vacío', () => {
    expect(() =>
      consolidateUnreleased(VALID_BASE_CHANGELOG, {
        currentVersion: '0.1.0',
        releaseDate: '2027-01-10',
      }),
    ).toThrow(/no hay cambios pendientes/i);
  });

  it('extrae únicamente el bloque de notas de la versión solicitada sin [Unreleased] ni otras versiones', () => {
    const multiVersion = `# Historial de cambios

## [Unreleased]

### Novedades
- Borrador aún no publicado.

## [0.2.0] - 2027-01-15

### Correcciones
- Ajuste en totales de presupuestos.

### Novedades
- Nueva búsqueda rápida por categoría.

## [0.1.0] - 2027-01-02

### Novedades
- Versión inicial de HuchApp.
`;

    const notes020 = extractReleaseNotes(multiVersion, '0.2.0');
    expect(notes020).toBe(
      '### Novedades\n- Nueva búsqueda rápida por categoría.\n\n### Correcciones\n- Ajuste en totales de presupuestos.\n',
    );
    expect(notes020).not.toContain('Unreleased');
    expect(notes020).not.toContain('Versión inicial');

    const notes010 = extractReleaseNotes(multiVersion, 'v0.1.0');
    expect(notes010).toBe('### Novedades\n- Versión inicial de HuchApp.\n');
  });

  it('falla al extraer notas de una versión inexistente o de un changelog con errores', () => {
    expect(() => extractReleaseNotes(VALID_BASE_CHANGELOG, '9.9.9')).toThrow(
      /9\.9\.9/,
    );
  });
});
