import assert from 'node:assert/strict';
import {hasMapPixels,vectorCamera,zoomAt,MIN_ZOOM,MAX_ZOOM} from '../dist/map.js';
const pixels=(f)=>new Uint8ClampedArray(Array.from({length:24*16},(_,i)=>f(i)).flat());
assert.equal(hasMapPixels(pixels(()=>[0,0,0,0])),false);
assert.equal(hasMapPixels(pixels(()=>[30,30,30,255])),false);
assert.equal(hasMapPixels(pixels(i=>i%2?[27,30,36,255]:[110,130,148,255])),true);
assert.equal(hasMapPixels(pixels(i=>i%2?[110,130,148,255]:[0,0,0,0])),false);
for(let z=1;z<=9;z++){const c=vectorCamera([128*2**z,128*2**z],z);assert.equal(c.zoom,z-1);assert.deepEqual(c.center,[0,0]);}
// The world coordinate beneath the cursor remains fixed on screen when zooming.
const initial=[1000,800],offset=[90,-30];
const closer=zoomAt(initial,3,4,offset);
assert.equal(closer.zoom,4);
assert.deepEqual(closer.center,[2090,1570]);
assert.deepEqual(zoomAt(closer.center,4,3,offset),{center:initial,zoom:3});
assert.deepEqual(zoomAt(initial,MAX_ZOOM,MAX_ZOOM+1,offset),{center:initial,zoom:MAX_ZOOM});
assert.deepEqual(zoomAt(initial,MIN_ZOOM,MIN_ZOOM-1,offset),{center:initial,zoom:MIN_ZOOM});
console.log('Map readiness, projection and cursor-anchored zoom tests passed.');

