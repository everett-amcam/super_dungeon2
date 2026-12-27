/**
 * Finds anything in engine/ that would break the architecture rules. It reads the syntax tree,
 * so comments and strings cannot fool it.
 */
import { posix } from 'node:path';
import { parseSync } from 'vite';

/** Browser, timer, clock and network globals. The engine must not know that any of these exist. */
const BANNED_GLOBALS = new Set([
  'window', 'document', 'globalThis', 'self', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch',
  'HTMLElement', 'Element', 'Event', 'Image', 'Audio', 'alert', 'requestAnimationFrame', 'setTimeout', 'setInterval', 'queueMicrotask',
  'Date', 'performance', 'crypto', 'process', 'require', 'eval', 'Function',
]);

type Node = { type: string; [key: string]: unknown };
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';

/** `path` is relative to the repository root, for example "engine/rng.ts". */
export function findViolations(path: string, source: string, classNames: ReadonlySet<string>): string[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) return [`${path}: does not parse`];
  const found: string[] = [];
  const report = (node: Node, message: string): void => {
    const line = source.slice(0, Number(node['start'])).split('\n').length;
    found.push(`${path}:${line}: ${message}`);
  };

  const checkImport = (node: Node, from: unknown): void => {
    const specifier = String((from as Node)['value']);
    const target = specifier.startsWith('.') ? posix.normalize(posix.join(posix.dirname(path), specifier)) : undefined;
    if (target?.startsWith('engine/')) return;
    const typeOnly = node['importKind'] === 'type' || node['exportKind'] === 'type';
    if (target?.startsWith('data/') && typeOnly) return;
    report(node, `imports "${specifier}". engine/ may import only from engine/, and only types from data/`);
  };

  const visit = (node: Node, parent?: Node, key?: string): void => {
    switch (node.type) {
      case 'ImportDeclaration': case 'ExportNamedDeclaration': case 'ExportAllDeclaration':
        if (node['source']) checkImport(node, node['source']);
        break;
      case 'ImportExpression': report(node, 'uses a dynamic import'); break;
      case 'Identifier': {
        const name = String(node['name']);
        const isPropertyName = (parent?.type === 'MemberExpression' && key === 'property' && !parent['computed'])
          || (['Property', 'PropertyDefinition', 'MethodDefinition', 'TSPropertySignature'].includes(parent?.type ?? '') && key === 'key' && !parent?.['computed'] && !parent?.['shorthand']);
        if (isPropertyName) break;
        if (BANNED_GLOBALS.has(name)) report(node, `uses ${name}`);
        // Math is allowed only as Math.something, so random cannot be reached through an alias or a computed name.
        if (name === 'Math') {
          const property = parent?.type === 'MemberExpression' && key === 'object' && !parent['computed'] ? String((parent['property'] as Node)['name']) : undefined;
          if (property === 'random') report(node, 'calls Math.random. Use the seeded Rng');
          else if (property === undefined) report(node, 'uses Math indirectly, which could reach Math.random');
        }
        break;
      }
      case 'Literal':
        if (typeof node['value'] === 'string' && classNames.has(node['value'].toLowerCase())) report(node, `names the class "${node['value']}". Class behaviour belongs in data/`);
        break;
    }
    for (const [k, value] of Object.entries(node)) {
      for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) visit(child, node, k);
    }
  };
  visit(program as unknown as Node);
  return found;
}
