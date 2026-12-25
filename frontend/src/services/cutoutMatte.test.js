import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCutoutPixels,alphaFromLogits,applyCutoutAlpha,decontaminateCutoutEdges,refineCutoutMatte} from './cutoutMatte.js';
test('cutout normalization uses planar RGB with ImageNet mean and standard deviation',()=>{
  const result=normalizeCutoutPixels(Uint8Array.from([255,0,128,0,255,0]));
  assert.equal(result.length,6);
  assert.ok(Math.abs(result[0]-(1-.485)/.229)<1e-6);
  assert.ok(Math.abs(result[1]-(0-.485)/.229)<1e-6);
  assert.ok(Math.abs(result[2]-(0-.456)/.224)<1e-6);
  assert.ok(Math.abs(result[3]-(1-.456)/.224)<1e-6);
  assert.throws(()=>normalizeCutoutPixels([1,2]),/Invalid/);
});
test('guided matte follows a high-contrast edge and preserves flat foreground/transparency',()=>{
  const rgb=Uint8Array.from([0,0,0,0,0,0,0,0,0,255,255,255,255,255,255,255,255,255]);
  const refined=refineCutoutMatte(rgb,Uint8Array.from([255,255,179,76,0,0]),6,1,1);
  assert.ok(refined[2]>179);assert.ok(refined[3]<76);
  assert.ok([...refineCutoutMatte(rgb,new Uint8Array(6).fill(255),6,1,1)].every(a=>a===255));
  assert.ok([...refineCutoutMatte(rgb,new Uint8Array(6),6,1,1)].every(a=>a===0));
  const hole=refineCutoutMatte(new Uint8Array(27),Uint8Array.from([255,255,255,255,0,255,255,255,255]),3,3,2);
  assert.equal(hole[4],0);assert.equal(hole[0],255);
});
test('edge cleanup removes background color spill while preserving alpha and opaque pixels',()=>{
  const pixels=Uint8Array.from([0,0,255,255,128,0,127,255,255,0,0,255]);
  const mask=Uint8Array.from([0,128,255]);
  assert.deepEqual([...decontaminateCutoutEdges(pixels,mask,3,1)],[0,0,255,255,255,0,0,255,255,0,0,255]);
  assert.deepEqual([...mask],[0,128,255]);
  const transparent=Uint8Array.from([0,0,255,255,100,50,20,0]);
  decontaminateCutoutEdges(transparent,Uint8Array.from([0,128]),2,1);
  assert.deepEqual([...transparent.slice(4)],[100,50,20,0]);
});
test('mask conversion applies sigmoid once and preserves soft edges',()=>{
  assert.deepEqual([...alphaFromLogits([-100,0,100,NaN])],[0,128,255,0]);
});
test('cutout composition preserves existing transparency and does not change RGB',()=>{
  const pixels=Uint8Array.from([10,20,30,0,40,50,60,128,70,80,90,255]);
  assert.deepEqual([...applyCutoutAlpha(pixels,Uint8Array.from([255,255,128]))],[10,20,30,0,40,50,60,128,70,80,90,128]);
  assert.throws(()=>applyCutoutAlpha(pixels,[255]),/size/);
});
