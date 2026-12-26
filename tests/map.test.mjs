import assert from 'node:assert/strict';
import {hasMapPixels,vectorCamera} from '../dist/map.js';
const pixels=(f)=>new Uint8ClampedArray(Array.from({length:24*16},(_,i)=>f(i)).flat());
assert.equal(hasMapPixels(pixels(()=>[0,0,0,0])),false);
assert.equal(hasMapPixels(pixels(()=>[30,30,30,255])),false);
assert.equal(hasMapPixels(pixels(i=>i%2?[27,30,36,255]:[110,130,148,255])),true);
assert.equal(hasMapPixels(pixels(i=>i%2?[110,130,148,255]:[0,0,0,0])),false);
for(let z=1;z<=9;z++){const c=vectorCamera([128*2**z,128*2**z],z);assert.equal(c.zoom,z-1);assert.deepEqual(c.center,[0,0]);}
console.log('Map readiness and projection tests passed.');
