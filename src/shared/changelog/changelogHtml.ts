import {
  parseChangelog,
  type ChangelogRelease,
  type ChangelogSectionTitle,
} from './changelogCore.ts';

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(text: string): string {
  const escaped = escapeHtml(text);
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function formatSpanishDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    return escapeHtml(isoDate);
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = SPANISH_MONTHS[monthIndex];
  if (!monthName) {
    return escapeHtml(isoDate);
  }
  return `${day} de ${monthName} de ${year}`;
}

function sectionBadgeClass(title: ChangelogSectionTitle): string {
  switch (title) {
    case 'Cambios importantes':
      return 'badge badge-important';
    case 'Novedades':
      return 'badge badge-feature';
    case 'Mejoras':
      return 'badge badge-improvement';
    case 'Correcciones':
      return 'badge badge-fix';
  }
}

function renderReleaseCard(release: ChangelogRelease, isLatest: boolean): string {
  const sectionsHtml = release.sections
    .map((section) => {
      const itemsHtml = section.items
        .map((item) => `            <li>${formatInlineMarkdown(item)}</li>`)
        .join('\n');
      return `        <section class="change-group">
          <h3><span class="${sectionBadgeClass(section.title)}">${escapeHtml(section.title)}</span></h3>
          <ul>
${itemsHtml}
          </ul>
        </section>`;
    })
    .join('\n');

  const latestBadge = isLatest
    ? ' <span class="version-latest">Actual</span>'
    : '';

  return `      <article class="release-card" id="v${escapeHtml(release.version)}">
        <div class="release-header">
          <h2 class="release-version">v${escapeHtml(release.version)}${latestBadge}</h2>
          <time class="release-date" datetime="${escapeHtml(release.date)}">${formatSpanishDate(release.date)}</time>
        </div>
${sectionsHtml}
      </article>`;
}

export function renderChangelogHtml(markdown: string): string {
  const { parsed } = parseChangelog(markdown);
  const introLines = parsed.headerLines
    .filter((line) => !line.trim().startsWith('# '))
    .map((line) => line.trim())
    .filter(Boolean);
  const introText =
    introLines.join(' ') ||
    'Consulta aquí las novedades, mejoras y correcciones publicadas en HuchApp.';

  const releasesHtml =
    parsed.releases.length > 0
      ? parsed.releases
          .map((release, index) => renderReleaseCard(release, index === 0))
          .join('\n\n')
      : `      <article class="release-card">
        <p>Todavía no hay versiones publicadas en el historial de cambios.</p>
      </article>`;

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0f766e" />
    <meta
      name="description"
      content="Historial de cambios de HuchApp: novedades, mejoras y correcciones publicadas para los usuarios del hogar."
    />
    <link rel="icon" type="image/svg+xml" href="../favicon.svg" />
    <link rel="apple-touch-icon" href="../icons/icon-192.png" />
    <title>Historial de cambios — HuchApp</title>
    <style>
      :root {
        color-scheme: light dark;
        --brand-primary: #0f766e;
        --brand-primary-dark: #115e59;
        --brand-accent: #14b8a6;
        --brand-soft: #f0fdfa;
        --brand-soft-border: #99f6e4;
        --canvas: #f8fafc;
        --card: #ffffff;
        --border: #e2e8f0;
        --ink: #0f172a;
        --ink-secondary: #334155;
        --ink-muted: #64748b;
        --badge-feature-bg: #f0fdfa;
        --badge-feature-ink: #115e59;
        --badge-improvement-bg: #eff6ff;
        --badge-improvement-ink: #1d4ed8;
        --badge-fix-bg: #fefce8;
        --badge-fix-ink: #854d0e;
        --badge-important-bg: #fef2f2;
        --badge-important-ink: #991b1b;
      }

      @media (prefers-color-scheme: dark) {
        :root {
          --brand-primary: #14b8a6;
          --brand-primary-dark: #5eead4;
          --brand-soft: #042f2e;
          --brand-soft-border: #115e59;
          --canvas: #020617;
          --card: #0f172a;
          --border: #1e293b;
          --ink: #f8fafc;
          --ink-secondary: #cbd5e1;
          --ink-muted: #94a3b8;
          --badge-feature-bg: #042f2e;
          --badge-feature-ink: #5eead4;
          --badge-improvement-bg: #172554;
          --badge-improvement-ink: #93c5fd;
          --badge-fix-bg: #422006;
          --badge-fix-ink: #fde047;
          --badge-important-bg: #450a0a;
          --badge-important-ink: #fca5a5;
        }
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.65;
        background: var(--canvas);
        color: var(--ink);
        -webkit-font-smoothing: antialiased;
      }

      header {
        border-bottom: 1px solid var(--border);
        background: var(--card);
      }

      .header-inner {
        max-width: 52rem;
        margin: 0 auto;
        padding: 1rem 1.25rem;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
      }

      .brand {
        display: inline-flex;
        align-items: center;
        gap: 0.75rem;
        text-decoration: none;
        color: inherit;
      }

      .brand img {
        width: 40px;
        height: 40px;
        border-radius: 0.75rem;
        display: block;
      }

      .brand-title {
        font-size: 1.125rem;
        font-weight: 700;
        color: var(--brand-primary-dark);
        margin: 0;
        line-height: 1.2;
      }

      .brand-sub {
        font-size: 0.75rem;
        color: var(--ink-muted);
        margin: 0;
      }

      .top-nav {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
      }

      .nav-link {
        display: inline-flex;
        align-items: center;
        padding: 0.45rem 0.85rem;
        border-radius: 0.65rem;
        border: 1px solid var(--border);
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--ink-secondary);
        text-decoration: none;
      }

      .nav-link:hover {
        border-color: var(--brand-accent);
        color: var(--brand-primary-dark);
      }

      .nav-link-primary {
        background: #0f766e;
        border-color: #0f766e;
        color: #ffffff;
      }

      .nav-link-primary:hover {
        background: #115e59;
        color: #ffffff;
      }

      main {
        max-width: 52rem;
        margin: 0 auto;
        padding: 2rem 1.25rem 3rem;
      }

      .page-intro {
        margin-bottom: 1.75rem;
      }

      h1 {
        margin: 0 0 0.5rem;
        font-size: 1.75rem;
        line-height: 1.25;
        color: var(--ink);
      }

      .intro-text {
        margin: 0;
        color: var(--ink-secondary);
        font-size: 0.96875rem;
      }

      .releases-list {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
      }

      .release-card {
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 1rem;
        padding: 1.5rem;
      }

      @media (min-width: 640px) {
        .release-card {
          padding: 2rem;
        }
      }

      .release-header {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 0.5rem 1rem;
        padding-bottom: 0.85rem;
        border-bottom: 1px solid var(--border);
      }

      .release-version {
        margin: 0;
        font-size: 1.25rem;
        font-weight: 700;
        color: var(--brand-primary-dark);
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
      }

      .version-latest {
        font-size: 0.75rem;
        font-weight: 600;
        padding: 0.15rem 0.55rem;
        border-radius: 9999px;
        background: var(--brand-soft);
        border: 1px solid var(--brand-soft-border);
        color: var(--brand-primary-dark);
      }

      .release-date {
        font-size: 0.875rem;
        color: var(--ink-muted);
      }

      .change-group {
        margin-top: 1.15rem;
      }

      .change-group h3 {
        margin: 0 0 0.5rem;
        font-size: 0.875rem;
      }

      .badge {
        display: inline-block;
        padding: 0.15rem 0.6rem;
        border-radius: 9999px;
        font-size: 0.75rem;
        font-weight: 600;
      }

      .badge-feature {
        background: var(--badge-feature-bg);
        color: var(--badge-feature-ink);
      }

      .badge-improvement {
        background: var(--badge-improvement-bg);
        color: var(--badge-improvement-ink);
      }

      .badge-fix {
        background: var(--badge-fix-bg);
        color: var(--badge-fix-ink);
      }

      .badge-important {
        background: var(--badge-important-bg);
        color: var(--badge-important-ink);
      }

      ul {
        padding-left: 1.25rem;
        margin: 0.4rem 0 0;
      }

      li {
        color: var(--ink-secondary);
        font-size: 0.96875rem;
        margin-bottom: 0.45rem;
      }

      a {
        color: var(--brand-primary);
        text-underline-offset: 2px;
      }

      footer {
        max-width: 52rem;
        margin: 1.75rem auto 0;
        padding: 0 0.25rem;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 0.75rem;
        font-size: 0.8125rem;
        color: var(--ink-muted);
      }

      footer nav {
        display: flex;
        flex-wrap: wrap;
        gap: 1rem;
      }
    </style>
  </head>
  <body>
    <header>
      <div class="header-inner">
        <a class="brand" href="../">
          <img src="../icons/icon-192.png" alt="Logotipo de HuchApp" width="40" height="40" />
          <div>
            <p class="brand-title">HuchApp</p>
            <p class="brand-sub">Economía doméstica compartida y privada</p>
          </div>
        </a>
        <nav class="top-nav" aria-label="Navegación principal">
          <a class="nav-link" href="../privacidad/">Privacidad</a>
          <a class="nav-link" href="../condiciones/">Condiciones</a>
          <a class="nav-link nav-link-primary" href="../">Abrir HuchApp</a>
        </nav>
      </div>
    </header>

    <main>
      <section class="page-intro">
        <h1>Historial de cambios</h1>
        <p class="intro-text">${formatInlineMarkdown(introText)}</p>
      </section>

      <div class="releases-list">
${releasesHtml}
      </div>

      <footer>
        <span>HuchApp · Economía doméstica compartida y privada</span>
        <nav aria-label="Enlaces del pie">
          <a href="../">Volver a HuchApp</a>
          <a href="../privacidad/">Política de privacidad</a>
          <a href="../condiciones/">Condiciones del servicio</a>
          <a href="https://manudev.es/huchapp/" rel="noopener noreferrer">Web de HuchApp</a>
        </nav>
      </footer>
    </main>
  </body>
</html>
`;
}
