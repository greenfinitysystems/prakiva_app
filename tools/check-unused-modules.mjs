/** Check the app import graph before keeping abandoned pages/helpers in src. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(root, 'src') + path.sep;
const configuration = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
if (configuration.error) throw new Error(ts.flattenDiagnosticMessageText(configuration.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(configuration.config, ts.sys, root);
if (parsed.errors.length) throw new Error(ts.flattenDiagnosticMessageText(parsed.errors[0].messageText, '\n'));
const files = parsed.fileNames.filter(file => !file.endsWith('.d.ts')).map(file => path.resolve(file));
const graph = new Map();
for (const file of files) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const imports = new Set();
    const resolve = specifier => {
        const module = ts.resolveModuleName(specifier, file, parsed.options, ts.sys).resolvedModule;
        if (module) {
            const target = path.resolve(module.resolvedFileName);
            if (target.startsWith(sourceRoot)) imports.add(target);
        }
    };
    const visit = node => {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) resolve(node.moduleSpecifier.text);
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) resolve(node.arguments[0].text);
        if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) resolve(node.argument.literal.text);
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL' && node.arguments?.[0] && ts.isStringLiteral(node.arguments[0])) resolve(node.arguments[0].text);
        ts.forEachChild(node, visit);
    };
    visit(source);
    graph.set(file, imports);
}
const reachable = new Set();
const walk = file => {
    if (reachable.has(file)) return;
    reachable.add(file);
    for (const imported of graph.get(file) ?? []) walk(imported);
};
// Add independently launched TS entry points here if the app gains workers.
walk(path.join(root, 'src/main.tsx'));
const unused = files.filter(file => !reachable.has(file));
if (unused.length) {
    console.error('Modules not reached from the app entry point:\n' + unused.map(file => path.relative(root, file)).join('\n'));
    process.exitCode = 1;
} else console.log(`App import graph passed: all ${files.length} TypeScript modules are reachable.`);
