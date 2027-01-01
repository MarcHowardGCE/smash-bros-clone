/** Lossless diagnostic/checkpoint graph format. Not a trusted gameplay message.
 * Keeps insertion order because simulation iteration order can affect outcomes.
 * No clocks, crypto, Node imports, numeric rounding, or prototype construction.
 */
type Token = null | boolean | string | number | ['u'] | ['n', string] | ['r', number];
type Node = ['object', [string, Token][]] | ['array', Token[]] |
  ['map', [Token, Token][]] | ['set', Token[]];
const MAX_CHARS = 16 * 1024 * 1024;
const MAX_NODES = 100000;
const MAX_ITEMS = 1000000;

export function encodeCheckpointGraph(value: unknown) {
  const nodes: Node[] = [], seen = new Map<object, number>();
  let items = 0;
  function visit(v: unknown, depth = 0): Token {
    if (++items > MAX_ITEMS || depth > 128) throw new Error('Checkpoint exceeds limits');
    if (v === undefined) return ['u'];
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') {
      if (Object.is(v, -0)) return ['n', '-0'];
      if (!Number.isFinite(v)) return ['n', String(v)];
      return v;
    }
    if (typeof v !== 'object') throw new Error('Unsupported checkpoint value');
    if (Object.getOwnPropertySymbols(v).length) throw new Error('Unsupported checkpoint symbol');
    const descriptors = Object.getOwnPropertyDescriptors(v);
    if (Object.values(descriptors).some(d => !('value' in d))) throw new Error('Unsupported checkpoint accessor');
    if ((v instanceof Map || v instanceof Set) && Object.keys(descriptors).length) throw new Error('Decorated checkpoint collection');
    const previous = seen.get(v);
    if (previous !== undefined) return ['r', previous];
    const id = nodes.length;
    if (id >= MAX_NODES) throw new Error('Checkpoint exceeds limits');
    seen.set(v, id);
    nodes.push(['array', []]);
    const next = (x: unknown) => visit(x, depth + 1);
    if (v instanceof Map) nodes[id] = ['map', [...v].map(([k, x]) => [next(k), next(x)])];
    else if (v instanceof Set) nodes[id] = ['set', [...v].map(next)];
    else if (Array.isArray(v)) {
      if (Object.keys(v).length !== v.length || Object.getOwnPropertyNames(v).length !== v.length + 1 || Array.from({length:v.length}, (_, i) => Object.hasOwn(v, i)).some(present => !present)) throw new Error('Sparse/decorated checkpoint array');
      nodes[id] = ['array', v.map(next)];
    } else {
      if (Object.getPrototypeOf(v) !== Object.prototype || Object.values(descriptors).some(d => !d.enumerable)) {
        throw new Error('Unsupported checkpoint object');
      }
      nodes[id] = ['object', Object.keys(v).map(k => [k, next((v as Record<string, unknown>)[k])])];
    }
    return ['r', id];
  }
  const root = visit(value);
  return { version: 1 as const, root, nodes };
}

export function encodeCheckpoint(value: unknown): string {
  const text = JSON.stringify(encodeCheckpointGraph(value));
  if (text.length > MAX_CHARS) throw new Error('Checkpoint exceeds limits');
  return text;
}

/** Returns unknown deliberately: callers must validate the simulation schema. */
export function decodeCheckpoint(text: string): unknown {
  if (text.length > MAX_CHARS) throw new Error('Checkpoint exceeds limits');
  return decodeCheckpointGraph(JSON.parse(text));
}

export function decodeCheckpointGraph(value: unknown): unknown {
  const data = value as { version?: unknown; root?: unknown; nodes?: unknown };
  if (!data || data.version !== 1 || !Array.isArray(data.nodes) || data.nodes.length > MAX_NODES) {
    throw new Error('Invalid checkpoint envelope');
  }
  const nodes: unknown[][] = data.nodes;
  let items = 0;
  const values: unknown[] = nodes.map(node => {
    if (!Array.isArray(node) || node.length !== 2 || !Array.isArray(node[1])) throw new Error('Invalid checkpoint node');
    switch (node[0]) {
      case 'object': return {};
      case 'array': return [];
      case 'map': return new Map();
      case 'set': return new Set();
      default: throw new Error('Invalid checkpoint node kind');
    }
  });
  function read(token: unknown): unknown {
    if (++items > MAX_ITEMS) throw new Error('Checkpoint exceeds limits');
    if (token === null || typeof token === 'string' || typeof token === 'boolean') return token;
    if (typeof token === 'number' && Number.isFinite(token)) return token;
    if (!Array.isArray(token)) throw new Error('Invalid checkpoint token');
    if (token.length === 1 && token[0] === 'u') return undefined;
    if (token.length === 2 && token[0] === 'n') {
      switch (token[1]) {
        case '-0': return -0;
        case 'NaN': return NaN;
        case 'Infinity': return Infinity;
        case '-Infinity': return -Infinity;
      }
    }
    if (token.length === 2 && token[0] === 'r' && Number.isInteger(token[1]) && token[1] >= 0 && token[1] < values.length) {
      return values[token[1]];
    }
    throw new Error('Invalid checkpoint token');
  }
  nodes.forEach((node, i) => {
    const entries = node[1] as unknown[];
    if (entries.length > MAX_ITEMS) throw new Error('Checkpoint exceeds limits');
    const target = values[i];
    for (const entry of entries) {
      if (node[0] === 'array') (target as unknown[]).push(read(entry));
      else if (node[0] === 'set') (target as Set<unknown>).add(read(entry));
      else {
        if (!Array.isArray(entry) || entry.length !== 2) throw new Error('Invalid checkpoint entry');
        if (node[0] === 'map') (target as Map<unknown, unknown>).set(read(entry[0]), read(entry[1]));
        else {
          if (typeof entry[0] !== 'string' || Object.hasOwn(target as object, entry[0])) throw new Error('Invalid checkpoint key');
          Object.defineProperty(target, entry[0], { value: read(entry[1]), writable: true, enumerable: true, configurable: true });
        }
      }
    }
  });
  return read(data.root);
}

/** Exact representation, not a short collision-prone or security hash. */
export const checkpointFingerprint = encodeCheckpoint;
