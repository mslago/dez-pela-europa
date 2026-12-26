import assert from 'node:assert/strict';
import { destinationIndex } from '../dist/sortable.js';
const centers=[100,260,420,580];
for(const [current,y,expected] of [
 [0,100,0],[0,259,0],[0,261,1],[0,1000,3],
 [3,421,3],[3,419,2],[3,0,0],[1,420,1],[1,421,2],[1,99,0],
 [2,260,2],[2,259,1],[2,581,3]
]) assert.equal(destinationIndex(centers,current,y),expected);
assert.equal(destinationIndex([100],0,999),0);
console.log('Drag thresholds and ordering tests passed.');
