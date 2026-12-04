import fs from 'node:fs';
import path from 'node:path';

const sourceRoot = path.resolve(__dirname, '../..');
const themeFile = path.resolve(sourceRoot, 'components/design/theme.ts');
const colorLiteralPatterns = [
  /#[\da-f]{3,8}\b/gi,
  /\b(?:rgba?|hsla?)\s*\(/gi,
  /\b(?:color|backgroundColor|borderColor|shadowColor|tintColor)\s*:\s*['"](?:transparent|[a-z]{3,20})['"]/gi,
  /\b(?:color|backgroundColor|borderColor|shadowColor|tintColor)\s*=\s*['"][a-z]{3,20}['"]/gi,
];

function findColorLiterals(source: string): Array<{ index: number; value: string }> {
  return colorLiteralPatterns.flatMap((pattern) => {
    const freshPattern = new RegExp(pattern.source, pattern.flags);
    return [...source.matchAll(freshPattern)].map((match) => ({ index: match.index ?? 0, value: match[0] }));
  });
}

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(filePath);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.[jt]sx?$/.test(entry.name)) return [];
    return [filePath];
  });
}

describe('mobile theme token guard', () => {
  it('keeps literal color values in the canonical theme file only', () => {
    const violations: string[] = [];
    for (const filePath of sourceFiles(sourceRoot)) {
      if (filePath === themeFile) continue;
      const source = fs.readFileSync(filePath, 'utf8');
      for (const match of findColorLiterals(source)) {
        const line = source.slice(0, match.index).split('\n').length;
        violations.push(`${path.relative(sourceRoot, filePath)}:${line}: ${match.value}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('detects hex, functional, style-object, and JSX color literals', () => {
    const sample = "backgroundColor: '#123';\nrgb(1, 2, 3)\ncolor: 'red'\ncolor=\"blue\"";
    expect(findColorLiterals(sample).map(({ value }) => value)).toEqual([
      '#123',
      'rgb(',
      "color: 'red'",
      'color="blue"',
    ]);
  });
});
