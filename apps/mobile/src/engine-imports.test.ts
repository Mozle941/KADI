import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'assets') return [];
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    return /\.(ts|tsx|js|jsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

describe('engine package import boundary', () => {
  it('allows runtime imports from @street/engine only inside the offline module', () => {
    const appRoot = process.cwd();
    const violations: string[] = [];
    for (const file of sourceFiles(appRoot)) {
      const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node): void => {
        const runtimeEngineImport = (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === '@street/engine' && !node.importClause?.isTypeOnly) ||
          (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === '@street/engine' && !node.isTypeOnly) ||
          (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === '@street/engine');
        if (runtimeEngineImport && !path.relative(appRoot, file).replace(/\\/g, '/').startsWith('src/offline/')) violations.push(path.relative(appRoot, file));
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(violations).toEqual([]);
  });
});
