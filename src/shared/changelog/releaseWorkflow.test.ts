import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const projectRoot = resolve(__dirname, '../../..');
const releaseWorkflowPath = resolve(
  projectRoot,
  '.github/workflows/release.yml',
);
const pagesWorkflowPath = resolve(projectRoot, '.github/workflows/pages.yml');

describe('workflows de publicación de Tag + GitHub Release y Pages', () => {
  it('define release.yml sobre push a main con idempotencia por tag, validación --release y notas desde CHANGELOG.md sin --generate-notes', () => {
    expect(existsSync(releaseWorkflowPath)).toBe(true);
    const content = readFileSync(releaseWorkflowPath, 'utf-8');

    expect(content).toMatch(/push:\s*\r?\n\s+branches:\s*\r?\n\s+-\s+main/);
    expect(content).toMatch(/contents:\s*write/);
    expect(content).toContain('fetch-depth: 0');
    expect(content).toContain('TAG="v${VERSION}"');
    expect(content).toContain('refs/tags/${TAG}');
    expect(content).toContain('scripts/check-changelog.ts --release');
    expect(content).toContain('scripts/extract-release-notes.ts');
    expect(content).toContain('gh release create');
    expect(content).toContain('--notes-file');
    expect(content).not.toContain('--generate-notes');
  });

  it('evita despliegues duplicados en pages.yml retirando el trigger redundante release: published', () => {
    expect(existsSync(pagesWorkflowPath)).toBe(true);
    const content = readFileSync(pagesWorkflowPath, 'utf-8');

    expect(content).toMatch(/push:\s*\r?\n\s+branches:\s*\r?\n\s+-\s+main/);
    expect(content).toContain('workflow_dispatch:');
    expect(content).not.toMatch(/^\s+release:\s*$/m);
  });
});
