import { describe, expect, it } from 'vitest';
import { renderChangelogHtml } from './changelogHtml.ts';

const SAMPLE_CHANGELOG = `# Historial de cambios

Novedades y mejoras de HuchApp para el hogar.

## [Unreleased]

### Novedades
- Borrador secreto que nunca debe aparecer en la página pública.

## [0.2.0] - 2027-01-15

### Novedades
- Nuevo filtro rápido de **gastos mensuales** en Movimientos.

### Correcciones
- Mejorada la lectura de textos con <script>alert("xss")</script> escapados.

## [0.1.0] - 2027-01-02

### Novedades
- Lanzamiento inicial de HuchApp.
`;

describe('renderChangelogHtml', () => {
  it('renderiza todas las versiones publicadas en orden descendente y omite siempre [Unreleased]', () => {
    const html = renderChangelogHtml(SAMPLE_CHANGELOG);

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Historial de cambios — HuchApp');

    const idx020 = html.indexOf('v0.2.0');
    const idx010 = html.indexOf('v0.1.0');
    expect(idx020).toBeGreaterThan(-1);
    expect(idx010).toBeGreaterThan(idx020);

    expect(html).not.toContain('Unreleased');
    expect(html).not.toContain('Borrador secreto');
  });

  it('escapa HTML potencialmente inseguro y soporta negritas básicas en las entradas', () => {
    const html = renderChangelogHtml(SAMPLE_CHANGELOG);

    expect(html).toContain('<strong>gastos mensuales</strong>');
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  it('incluye soporte claro/oscuro y enlaces relativos coherentes con /privacidad/ y /condiciones/', () => {
    const html = renderChangelogHtml(SAMPLE_CHANGELOG);

    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('href="../"');
    expect(html).toContain('src="../icons/icon-192.png"');
    expect(html).toContain('href="../favicon.svg"');
    expect(html).toContain('href="../privacidad/"');
    expect(html).toContain('href="../condiciones/"');
  });
});
