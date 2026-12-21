import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Règle d'architecture : une section ne dépend jamais d'une autre section.
 * Les sections communiquent par `core/` (instruments, bibliothèque de sons).
 */
const APP = resolve(process.cwd(), 'src/app');
const SECTIONS = join(APP, 'sections');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

const sectionOf = (path: string): string | undefined => {
  const rel = relative(SECTIONS, path);
  return rel.startsWith('..') ? undefined : rel.split(sep)[0];
};

describe('architecture', () => {
  it("aucune section n'importe une autre section", () => {
    const violations: string[] = [];
    for (const file of files(APP)) {
      const own = sectionOf(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
        const target = sectionOf(resolve(dirname(file), match[1]));
        if (target && own && target !== own) {
          violations.push(`${relative(APP, file)} → ${match[1]}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("core/ et music/ n'importent aucune section", () => {
    const violations = [...files(join(APP, 'core')), ...files(join(APP, 'music'))].filter((file) =>
      /from\s*['"][^'"]*sections\//.test(readFileSync(file, 'utf8')),
    );
    expect(violations.map((f) => relative(APP, f))).toEqual([]);
  });
});
