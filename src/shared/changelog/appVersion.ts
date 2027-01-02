function normalizeChangelogBasePath(basePath = '/'): string {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

export function getAppVersion(): string {
  return typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
    ? __APP_VERSION__.trim()
    : '0.0.0';
}

export function formatAppVersion(version: string = getAppVersion()): string {
  const trimmed = version.trim();
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}

export function getChangelogUrl(
  basePath: string = import.meta.env.BASE_URL ?? '/',
): string {
  const base = normalizeChangelogBasePath(basePath);
  return `${base}changelog/`;
}
