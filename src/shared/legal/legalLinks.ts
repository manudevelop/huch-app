export const BRAND_OWNER = 'Manuel David Ruiz Rubio';
export const BRAND_SUPPORT_EMAIL = 'manolo.developer@gmail.com';
export const BRAND_LANDING_URL = 'https://manudev.es/huchapp/';
export const BRAND_APP_URL = 'https://huchapp.manudev.es/';

export interface LegalLinks {
  landingUrl: string;
  privacyUrl: string;
  termsUrl: string;
  supportEmail: string;
}

function normalizeLegalBasePath(basePath = '/'): string {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

export function getLegalLinks(
  basePath: string = import.meta.env.BASE_URL ?? '/',
): LegalLinks {
  const base = normalizeLegalBasePath(basePath);
  return {
    landingUrl: BRAND_LANDING_URL,
    privacyUrl: `${base}privacidad/`,
    termsUrl: `${base}condiciones/`,
    supportEmail: BRAND_SUPPORT_EMAIL,
  };
}
