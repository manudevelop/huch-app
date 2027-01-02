import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatAppVersion,
  getAppVersion,
  getChangelogUrl,
} from './appVersion.ts';

const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, '../../../package.json'), 'utf-8'),
) as { version: string };

describe('appVersion', () => {
  it('devuelve la versión actual alineada con package.json y la formatea con prefijo v', () => {
    expect(getAppVersion()).toBe(packageJson.version);
    expect(formatAppVersion('0.2.1')).toBe('v0.2.1');
    expect(formatAppVersion('v1.0.0')).toBe('v1.0.0');
  });

  it('construye la URL del changelog respetando la ruta base de despliegue', () => {
    expect(getChangelogUrl('/')).toBe('/changelog/');
    expect(getChangelogUrl('')).toBe('/changelog/');
    expect(getChangelogUrl('/huch-app/')).toBe('/huch-app/changelog/');
    expect(getChangelogUrl('huch-app')).toBe('/huch-app/changelog/');
  });
});
