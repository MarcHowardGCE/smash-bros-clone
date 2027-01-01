import { describe, expect, it } from 'vitest';
import { checkpointFingerprint, decodeCheckpoint, encodeCheckpoint } from './checkpointCodec.js';

describe('lossless checkpoint graph codec', () => {
  it('preserves aliases, cycles, map order, sets and exact numeric edge cases', () => {
    const shared = { optional: undefined, tiny: 1.0000000000000002 };
    const value = { shared, alias: shared, numbers: [-0, NaN, Infinity, -Infinity],
      map: new Map<unknown, unknown>([[shared, new Set([undefined, 2])], ['last', null]]), self: null as unknown };
    value.self = value;
    const encoded = encodeCheckpoint(value);
    const decoded = decodeCheckpoint(encoded) as typeof value;
    expect(decoded).toStrictEqual(value);
    expect(decoded.self).toBe(decoded);
    expect(decoded.alias).toBe(decoded.shared);
    expect([...decoded.map.keys()][0]).toBe(decoded.shared);
    expect(Object.is(decoded.numbers[0], -0)).toBe(true);
    expect(encodeCheckpoint(decoded)).toBe(encoded);
  });
  it('distinguishes undefined, missing fields, negative zero and subpixel differences', () => {
    expect(checkpointFingerprint({})).not.toBe(checkpointFingerprint({ a: undefined }));
    expect(checkpointFingerprint(0)).not.toBe(checkpointFingerprint(-0));
    expect(checkpointFingerprint({x:1})).not.toBe(checkpointFingerprint({x:1+Number.EPSILON}));
    expect(checkpointFingerprint(new Map([['a',1],['b',2]]))).not.toBe(checkpointFingerprint(new Map([['b',2],['a',1]])));
  });
  it('safely represents prototype-named own keys without changing prototypes', () => {
    const original=JSON.parse('{"__proto__":{"polluted":true},"constructor":3}');
    const decoded=decodeCheckpoint(encodeCheckpoint(original));
    expect(decoded).toStrictEqual(original);
    expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype);
    expect(Object.hasOwn({},'polluted')).toBe(false);
  });
  it.each([
    '{}', '{"version":2,"nodes":[]}',
    '{"version":1,"root":["r",1],"nodes":[]}',
    '{"version":1,"root":["n","oops"],"nodes":[]}',
    '{"version":1,"root":null,"nodes":[["unknown",[]]]}',
    '{"version":1,"root":null,"nodes":[["object",[["x",1],["x",2]]]]}',
    '{"version":1,"root":null,"nodes":[["map",[1]]]}',
  ])('rejects malformed format %s', text=>expect(()=>decodeCheckpoint(text)).toThrow());
  it('rejects properties that cannot be represented without loss or side effects',()=>{
    let calls=0;const getter={get value(){calls++;return 1;}};
    expect(()=>encodeCheckpoint(getter)).toThrow('accessor');expect(calls).toBe(0);
    expect(()=>encodeCheckpoint(Object.defineProperty({},'hidden',{value:3}))).toThrow();
    expect(()=>encodeCheckpoint(Object.assign(new Map(),{extra:3}))).toThrow();
    expect(()=>encodeCheckpoint({[Symbol('hidden')]:1})).toThrow();
    const sparse=Array(1);Object.assign(sparse,{extra:1});expect(()=>encodeCheckpoint(sparse)).toThrow();
  });
  it('rejects unsupported runtime values and bounded oversized inputs',()=>{
    for(const value of [()=>0,Symbol('x'),1n,new Date(),new Uint8Array(2),Array(3)])expect(()=>encodeCheckpoint(value)).toThrow();
    expect(()=>decodeCheckpoint(' '.repeat(16*1024*1024+1))).toThrow('limits');
  });
});
