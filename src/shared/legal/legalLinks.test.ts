import { describe, expect, it } from 'vitest';
import {
  BRAND_APP_URL,
  BRAND_LANDING_URL,
  BRAND_OWNER,
  BRAND_SUPPORT_EMAIL,
  getLegalLinks,
} from './legalLinks';

describe('legalLinks', () => {
  it('expone los metadatos oficiales de marca y contacto de HuchApp', () => {
    expect(BRAND_OWNER).toBe('Manuel David Ruiz Rubio');
    expect(BRAND_SUPPORT_EMAIL).toBe('manolo.developer@gmail.com');
    expect(BRAND_LANDING_URL).toBe('https://manudev.es/huchapp/');
    expect(BRAND_APP_URL).toBe('https://huchapp.manudev.es/');
  });

  it('resuelve rutas legales en la raíz por defecto', () => {
    expect(getLegalLinks('/')).toEqual({
      landingUrl: 'https://manudev.es/huchapp/',
      privacyUrl: '/privacidad/',
      termsUrl: '/condiciones/',
      supportEmail: 'manolo.developer@gmail.com',
    });
  });

  it('normaliza subrutas personalizadas al resolver enlaces legales', () => {
    expect(getLegalLinks('huch-app')).toEqual({
      landingUrl: 'https://manudev.es/huchapp/',
      privacyUrl: '/huch-app/privacidad/',
      termsUrl: '/huch-app/condiciones/',
      supportEmail: 'manolo.developer@gmail.com',
    });

    expect(getLegalLinks('/huch-app/')).toEqual({
      landingUrl: 'https://manudev.es/huchapp/',
      privacyUrl: '/huch-app/privacidad/',
      termsUrl: '/huch-app/condiciones/',
      supportEmail: 'manolo.developer@gmail.com',
    });
  });
});
