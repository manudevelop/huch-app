import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BRAND_LANDING_URL,
  BRAND_OWNER,
  BRAND_SUPPORT_EMAIL,
} from './legalLinks';

const projectRoot = resolve(__dirname, '../../..');
const privacyPath = resolve(projectRoot, 'public/privacidad/index.html');
const termsPath = resolve(projectRoot, 'public/condiciones/index.html');

describe('Páginas legales estáticas de HuchApp', () => {
  it('publica la Política de privacidad como HTML estático completo y conforme con Google OAuth', () => {
    expect(existsSync(privacyPath), 'Falta public/privacidad/index.html').toBe(true);
    const html = readFileSync(privacyPath, 'utf-8');

    expect(html).toMatch(/<!doctype html>/i);
    expect(html).toContain('<html lang="es">');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).toContain('Política de privacidad');
    expect(html).toContain('HuchApp');
    expect(html).toContain(BRAND_OWNER);
    expect(html).toContain(BRAND_SUPPORT_EMAIL);
    expect(html).toContain(`mailto:${BRAND_SUPPORT_EMAIL}`);

    // Arquitectura de privacidad y datos de Google Drive
    expect(html).toMatch(/SQLite/i);
    expect(html).toMatch(/OPFS/i);
    expect(html).toMatch(/AES-256-GCM/i);
    expect(html).toMatch(/sin estado/i);
    expect(html).toContain('Google API Services User Data Policy');
    expect(html).toMatch(/Limited Use/i);
    expect(html).toContain('drive.file');
    expect(html).toContain('https://myaccount.google.com/permissions');

    // Identidad visual y navegación relativa/externa
    expect(html).toContain('#0f766e');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('href="../"');
    expect(html).toContain('href="../condiciones/"');
    expect(html).toContain(`href="${BRAND_LANDING_URL}"`);
  });

  it('publica las Condiciones del servicio como HTML estático completo y autosuficiente', () => {
    expect(existsSync(termsPath), 'Falta public/condiciones/index.html').toBe(true);
    const html = readFileSync(termsPath, 'utf-8');

    expect(html).toMatch(/<!doctype html>/i);
    expect(html).toContain('<html lang="es">');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).toContain('Condiciones del servicio');
    expect(html).toContain('HuchApp');
    expect(html).toContain(BRAND_OWNER);
    expect(html).toContain(BRAND_SUPPORT_EMAIL);
    expect(html).toContain(`mailto:${BRAND_SUPPORT_EMAIL}`);

    // Alcance doméstico, clave maestra y Google Drive
    expect(html).toMatch(/asesoramiento financiero/i);
    expect(html).toMatch(/clave maestra/i);
    expect(html).toMatch(/irrecuperable|no es recuperable|no puede recuperarse/i);
    expect(html).toMatch(/copias de seguridad/i);
    expect(html).toMatch(/Google Drive/i);
    expect(html).toMatch(/tal cual/i);

    // Identidad visual y navegación relativa/externa
    expect(html).toContain('#0f766e');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('href="../"');
    expect(html).toContain('href="../privacidad/"');
    expect(html).toContain(`href="${BRAND_LANDING_URL}"`);
  });
});
