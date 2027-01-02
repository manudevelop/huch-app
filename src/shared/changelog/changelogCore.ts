export const ALLOWED_CHANGELOG_SECTIONS = [
  'Cambios importantes',
  'Novedades',
  'Mejoras',
  'Correcciones',
] as const;

export type ChangelogSectionTitle = (typeof ALLOWED_CHANGELOG_SECTIONS)[number];
export type SemVerBump = 'major' | 'minor' | 'patch';

export interface ChangelogSection {
  title: ChangelogSectionTitle;
  items: string[];
}

export interface ChangelogRelease {
  version: string;
  date: string;
  sections: ChangelogSection[];
}

export interface ParsedChangelog {
  headerLines: string[];
  unreleased: ChangelogSection[];
  releases: ChangelogRelease[];
}

export interface ValidationIssue {
  line?: number;
  message: string;
}

export interface ValidateChangelogOptions {
  releaseMode?: boolean;
  expectedVersion?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  parsed?: ParsedChangelog;
}

export interface ConsolidateOptions {
  bump?: SemVerBump;
  releaseDate?: string;
  currentVersion: string;
}

export interface ConsolidateResult {
  nextVersion: string;
  releaseDate: string;
  markdown: string;
}

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;
const RELEASE_HEADING_PATTERN = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEV_URL_PATTERN =
  /https?:\/\/[^\s)]*(?:github\.com|\/pull\/|\/issues\/|\/commit\/|\/compare\/)/i;
const ISSUE_REF_PATTERN = /(?:^|[\s([,])#\d+\b/;
const HEX_TOKEN_PATTERN = /(?<![#\w/])[0-9a-f]{7,40}(?!\w)/gi;

function isAllowedSectionTitle(value: string): value is ChangelogSectionTitle {
  return (ALLOWED_CHANGELOG_SECTIONS as readonly string[]).includes(value);
}

function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_PATTERN.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function findForbiddenDevNoise(line: string): string | null {
  if (DEV_URL_PATTERN.test(line)) {
    return 'Contiene un enlace interno de desarrollo (GitHub, PR, issue o commit).';
  }
  if (ISSUE_REF_PATTERN.test(line)) {
    return 'Contiene una referencia interna tipo #<número> (PR o issue).';
  }
  const hexMatches = line.match(HEX_TOKEN_PATTERN);
  if (hexMatches) {
    for (const token of hexMatches) {
      const hasDigit = /\d/.test(token);
      const hasHexLetter = /[a-f]/i.test(token);
      if (token.length === 40 || (hasDigit && hasHexLetter)) {
        return `Contiene un posible hash de commit (${token}).`;
      }
    }
  }
  return null;
}

export function parseSemVer(version: string): {
  major: number;
  minor: number;
  patch: number;
} {
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) {
    throw new Error(`Versión SemVer no válida: "${version}".`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareSemVer(a: string, b: string): number {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  return pa.patch - pb.patch;
}

export function bumpSemVer(version: string, bump: SemVerBump): string {
  const { major, minor, patch } = parseSemVer(version);
  if (bump === 'major') {
    return `${major + 1}.0.0`;
  }
  if (bump === 'minor') {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

export function inferSemVerBump(
  unreleasedSections: readonly ChangelogSection[],
): SemVerBump {
  const nonEmptySections = unreleasedSections.filter(
    (section) => section.items.length > 0,
  );
  if (nonEmptySections.length === 0) {
    throw new Error(
      'No hay cambios pendientes en [Unreleased] para consolidar una versión.',
    );
  }
  if (nonEmptySections.some((section) => section.title === 'Cambios importantes')) {
    return 'major';
  }
  if (
    nonEmptySections.some(
      (section) => section.title === 'Novedades' || section.title === 'Mejoras',
    )
  ) {
    return 'minor';
  }
  return 'patch';
}

function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function sortSectionsCanonically(
  sections: readonly ChangelogSection[],
): ChangelogSection[] {
  const order = new Map<ChangelogSectionTitle, number>(
    ALLOWED_CHANGELOG_SECTIONS.map((title, index) => [title, index]),
  );
  return sections
    .filter((section) => section.items.length > 0)
    .map((section) => ({
      title: section.title,
      items: [...section.items],
    }))
    .sort((a, b) => (order.get(a.title) ?? 99) - (order.get(b.title) ?? 99));
}

export function parseChangelog(markdown: string): {
  parsed: ParsedChangelog;
  issues: ValidationIssue[];
} {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const issues: ValidationIssue[] = [];
  const headerLines: string[] = [];
  const unreleased: ChangelogSection[] = [];
  const releases: ChangelogRelease[] = [];

  let mode: 'header' | 'unreleased' | 'release' = 'header';
  let foundUnreleased = false;
  let currentRelease: ChangelogRelease | null = null;
  let currentSection: ChangelogSection | null = null;
  const seenVersions = new Set<string>();
  let seenSectionsInBlock = new Set<string>();

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const rawLine = lines[index];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('## ')) {
      currentSection = null;
      seenSectionsInBlock = new Set<string>();

      if (trimmed === '## [Unreleased]') {
        if (foundUnreleased) {
          issues.push({
            line: lineNumber,
            message: 'La sección "## [Unreleased]" aparece duplicada.',
          });
        } else if (releases.length > 0) {
          issues.push({
            line: lineNumber,
            message: 'La sección "## [Unreleased]" debe aparecer antes de las versiones publicadas.',
          });
        }
        foundUnreleased = true;
        mode = 'unreleased';
        currentRelease = null;
        continue;
      }

      const match = RELEASE_HEADING_PATTERN.exec(trimmed);
      if (!match) {
        issues.push({
          line: lineNumber,
          message: `Encabezado de versión no válido: "${trimmed}". Usa el formato "## [X.Y.Z] - YYYY-MM-DD".`,
        });
        mode = 'release';
        currentRelease = null;
        continue;
      }

      const [, version, date] = match;
      if (!isValidIsoDate(date)) {
        issues.push({
          line: lineNumber,
          message: `Fecha de publicación no válida en "${trimmed}".`,
        });
      }
      if (seenVersions.has(version)) {
        issues.push({
          line: lineNumber,
          message: `La versión ${version} está duplicada en CHANGELOG.md.`,
        });
      } else if (releases.length > 0) {
        const previousVersion = releases[releases.length - 1].version;
        if (compareSemVer(version, previousVersion) >= 0) {
          issues.push({
            line: lineNumber,
            message: `Las versiones deben estar en orden SemVer estrictamente descendente (${version} no puede ir después de ${previousVersion}).`,
          });
        }
      }

      seenVersions.add(version);
      const release: ChangelogRelease = {
        version,
        date,
        sections: [],
      };
      releases.push(release);
      currentRelease = release;
      mode = 'release';
      continue;
    }

    if (mode === 'header') {
      headerLines.push(rawLine);
      continue;
    }

    if (trimmed === '') {
      continue;
    }

    const noise = findForbiddenDevNoise(rawLine);
    if (noise) {
      issues.push({
        line: lineNumber,
        message: noise,
      });
    }

    if (trimmed.startsWith('### ')) {
      const sectionTitle = trimmed.slice(4).trim();
      if (!isAllowedSectionTitle(sectionTitle)) {
        issues.push({
          line: lineNumber,
          message: `Sección no permitida para usuarios finales: "${sectionTitle}". Usa solo: ${ALLOWED_CHANGELOG_SECTIONS.join(', ')}.`,
        });
        currentSection = null;
        continue;
      }
      if (seenSectionsInBlock.has(sectionTitle)) {
        issues.push({
          line: lineNumber,
          message: `La sección "### ${sectionTitle}" está duplicada dentro del mismo bloque.`,
        });
        currentSection = null;
        continue;
      }
      seenSectionsInBlock.add(sectionTitle);
      const section: ChangelogSection = { title: sectionTitle, items: [] };
      if (mode === 'unreleased') {
        unreleased.push(section);
      } else if (currentRelease) {
        currentRelease.sections.push(section);
      }
      currentSection = section;
      continue;
    }

    if (trimmed.startsWith('- ')) {
      const itemText = trimmed.slice(2).trim();
      if (!currentSection) {
        issues.push({
          line: lineNumber,
          message: 'Cada elemento de la lista debe pertenecer a una sección permitida (### Novedades, ### Mejoras, ### Correcciones o ### Cambios importantes).',
        });
        continue;
      }
      if (!itemText) {
        issues.push({
          line: lineNumber,
          message: 'No se permiten elementos de lista vacíos.',
        });
        continue;
      }
      currentSection.items.push(itemText);
      continue;
    }

    issues.push({
      line: lineNumber,
      message: `Línea no reconocida dentro del historial: "${trimmed}". Usa encabezados de sección "###" y elementos "- ".`,
    });
  }

  if (!foundUnreleased) {
    issues.push({
      message: 'Falta la sección obligatoria "## [Unreleased]" en CHANGELOG.md.',
    });
  }

  for (const release of releases) {
    const totalItems = release.sections.reduce(
      (sum, section) => sum + section.items.length,
      0,
    );
    if (totalItems === 0) {
      issues.push({
        message: `La versión ${release.version} no contiene ninguna entrada publicada.`,
      });
    }
    for (const section of release.sections) {
      if (section.items.length === 0) {
        issues.push({
          message: `La sección "${section.title}" de la versión ${release.version} está vacía.`,
        });
      }
    }
  }

  for (const section of unreleased) {
    if (section.items.length === 0) {
      issues.push({
        message: `La sección "${section.title}" dentro de [Unreleased] está vacía.`,
      });
    }
  }

  while (headerLines.length > 0 && headerLines[headerLines.length - 1].trim() === '') {
    headerLines.pop();
  }

  return {
    parsed: {
      headerLines,
      unreleased,
      releases,
    },
    issues,
  };
}

export function validateChangelog(
  markdown: string,
  options: ValidateChangelogOptions = {},
): ValidationResult {
  const { parsed, issues } = parseChangelog(markdown);

  if (options.releaseMode) {
    const unreleasedCount = parsed.unreleased.reduce(
      (sum, section) => sum + section.items.length,
      0,
    );
    if (unreleasedCount > 0) {
      issues.push({
        message:
          'La sección [Unreleased] debe estar vacía antes de publicar en main. Ejecuta "npm run release" para consolidar la versión.',
      });
    }
    if (parsed.releases.length === 0) {
      issues.push({
        message: 'Debe existir al menos una versión publicada en CHANGELOG.md.',
      });
    } else if (
      options.expectedVersion &&
      parsed.releases[0].version !== options.expectedVersion
    ) {
      issues.push({
        message: `La versión de package.json (${options.expectedVersion}) no coincide con la última versión publicada en CHANGELOG.md (${parsed.releases[0].version}).`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    parsed,
  };
}

export function formatChangelog(parsed: ParsedChangelog): string {
  const lines: string[] = [];

  if (parsed.headerLines.length > 0) {
    lines.push(...parsed.headerLines, '');
  } else {
    lines.push('# Historial de cambios', '');
  }

  lines.push('## [Unreleased]');
  const formattedUnreleased = sortSectionsCanonically(parsed.unreleased);
  for (const section of formattedUnreleased) {
    lines.push('', `### ${section.title}`);
    for (const item of section.items) {
      lines.push(`- ${item}`);
    }
  }

  for (const release of parsed.releases) {
    lines.push('', `## [${release.version}] - ${release.date}`);
    const formattedSections = sortSectionsCanonically(release.sections);
    for (const section of formattedSections) {
      lines.push('', `### ${section.title}`);
      for (const item of section.items) {
        lines.push(`- ${item}`);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

export function consolidateUnreleased(
  markdown: string,
  options: ConsolidateOptions,
): ConsolidateResult {
  const validation = validateChangelog(markdown);
  if (!validation.valid || !validation.parsed) {
    const details = validation.issues
      .map((issue) =>
        issue.line ? `Línea ${issue.line}: ${issue.message}` : issue.message,
      )
      .join('\n');
    throw new Error(`CHANGELOG.md contiene errores:\n${details}`);
  }

  const parsed = validation.parsed;
  const bump = options.bump ?? inferSemVerBump(parsed.unreleased);
  const nextVersion = bumpSemVer(options.currentVersion, bump);
  const releaseDate = options.releaseDate ?? getTodayIso();

  if (!isValidIsoDate(releaseDate)) {
    throw new Error(`Fecha de publicación no válida: "${releaseDate}".`);
  }

  if (
    parsed.releases.length > 0 &&
    compareSemVer(nextVersion, parsed.releases[0].version) <= 0
  ) {
    throw new Error(
      `La nueva versión (${nextVersion}) debe ser mayor que la última publicada (${parsed.releases[0].version}).`,
    );
  }

  const newRelease: ChangelogRelease = {
    version: nextVersion,
    date: releaseDate,
    sections: sortSectionsCanonically(parsed.unreleased),
  };

  const nextParsed: ParsedChangelog = {
    headerLines: parsed.headerLines,
    unreleased: [],
    releases: [newRelease, ...parsed.releases],
  };

  return {
    nextVersion,
    releaseDate,
    markdown: formatChangelog(nextParsed),
  };
}

export function extractReleaseNotes(markdown: string, version: string): string {
  const normalizedVersion = version.trim().replace(/^v/, '');
  parseSemVer(normalizedVersion);

  const validation = validateChangelog(markdown);
  if (!validation.valid || !validation.parsed) {
    const details = validation.issues
      .map((issue) =>
        issue.line ? `Línea ${issue.line}: ${issue.message}` : issue.message,
      )
      .join('\n');
    throw new Error(`CHANGELOG.md contiene errores:\n${details}`);
  }

  const release = validation.parsed.releases.find(
    (item) => item.version === normalizedVersion,
  );
  if (!release) {
    throw new Error(
      `No se encontró la versión ${normalizedVersion} publicada en CHANGELOG.md.`,
    );
  }

  const blocks = sortSectionsCanonically(release.sections).map((section) => {
    const items = section.items.map((item) => `- ${item}`).join('\n');
    return `### ${section.title}\n${items}`;
  });

  return `${blocks.join('\n\n')}\n`;
}
