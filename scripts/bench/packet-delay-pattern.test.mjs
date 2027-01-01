import {test} from 'node:test';import assert from 'node:assert/strict';import {makePacketDelay} from './packet-delay-pattern.mjs';
test('server and browser replay the same uplink despite interleaved downstream calls',()=>{const a=makePacketDelay(83,2,.5),b=makePacketDelay(83,2,.5);for(let n=0;n<100;n++){a('down',70);a('down:ack',30);assert.equal(a('up',20),b('up',20));}});
test('keeps scaled delay bounds and zero-scale control',()=>{const a=makePacketDelay(83,0,.5),b=makePacketDelay(83,0,0);for(let n=0;n<100;n++){const ms=a('up',80);assert(ms>=40&&ms<=145);assert.equal(b('up',80),0);}});
test('rejects invalid profiles',()=>{for(const args of [[-1,0,1],[0,-1,1],[0,0,2]])assert.throws(()=>makePacketDelay(...args));});
