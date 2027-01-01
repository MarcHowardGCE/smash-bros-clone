import { grabHoldFrameIndex, heldGripSockets, contactSockets } from './contactPose.js';
import {describe,it,expect}from 'vitest';import{solveGrabContact,socketPoint}from './contactPose.js';
describe('visual grab contact',()=>{
 const holder={scale:1,frames:[{root:[0,0],offsetY:0,sockets:{grabGrip:[30,-50]}}]};
 const victim={scale:1,frames:[{root:[0,0],offsetY:0,sockets:{gripTop:[-5,-70],gripBottom:[-5,-30]}}]};
 it('keeps a taller held fighter grounded when the hand meets its chest',()=>{expect(solveGrabContact(holder,0,victim,0,40,0)).toEqual([-5,0]);});
 it('lifts a small victim rather than sinking the holder or moving simulation bodies',()=>{const small={scale:1,frames:[{root:[0,0],sockets:{gripTop:[-5,-40],gripBottom:[-5,-20]}}]};expect(solveGrabContact(holder,0,small,0,40,0)).toEqual([-5,-10]);});
 it('follows the hand vertically during throw windup',()=>{expect(solveGrabContact(holder,0,victim,0,40,0,true)).toEqual([-5,0]);const lifted={...holder,frames:[{...holder.frames[0]!,sockets:{grabGrip:[15,-90]}}]};expect(solveGrabContact(lifted,0,victim,0,40,0,true)).toEqual([-20,-40]);});
 it('respects source mirrors and fails safely on missing metadata',()=>{expect(socketPoint({...holder,mirrorSource:true},holder.frames[0],'grabGrip')).toEqual([-30,-50]);expect(solveGrabContact(holder,3,victim,0,40,0)).toEqual([0,0]);});
});
it('advances four hold poses and clamps to the available grip frame', () => {
 const ages = [0, 11, 12, 24, 36, 47, 48];
 expect(ages.map(age => grabHoldFrameIndex(age, 4))).toEqual([0, 0, 1, 2, 3, 3, 0]);
 expect(ages.map(age => grabHoldFrameIndex(age, 1))).toEqual([0, 0, 0, 0, 0, 0, 0]);
});
it('registers a sloped chest rail at the hand height without moving grounded feet',()=>{
 const holder={scale:1,frames:[{root:[0,0],sockets:{grabGrip:[30,-50]}}]};
 const victim={scale:1,frames:[{root:[0,0],sockets:{gripTop:[-10,-70],gripBottom:[10,-30]}}]};
 const [x,y]=solveGrabContact(holder,0,victim,0,40,0);
 expect(y).toBe(0);expect(40+x).toBe(30);
 const mirrored={...victim,mirrorSource:true};
 expect(solveGrabContact(holder,0,mirrored,0,40,0)).toEqual([x,y]);
 const lowHand={...holder,frames:[{root:[0,0],sockets:{grabGrip:[30,-10]}}]};
 expect(solveGrabContact(lowHand,0,victim,0,40,0)).toEqual([-20,20]);
});

describe('grounded grip calibration', () => {
 it.each([0.25, 0.5, 1])('keeps a low grip on Velvet at scale %s without moving the feet', scale => {
  const frame = {root:[20/scale,74/scale], sockets:{
   gripTop:[38/scale,17/scale], gripBottom:[39/scale,21/scale],
  }};
  const sockets = heldGripSockets(frame,scale,'velvet-reply','pummel_victim',0);
  const receiver = {scale,frames:[{...frame,sockets}]};
  for (const height of [38,43,66]) {
   const holder = {scale:1,frames:[{root:[0,0],sockets:{grabGrip:[30,-height]}}]};
   const [x,y] = solveGrabContact(holder,0,receiver,0,40,0);
   expect(y).toBeCloseTo(0);
   if (height===43) expect(x).toBeCloseTo(-10.4);
  }
  expect(frame.sockets.gripBottom[0]).toBe(39/scale);
 });
 it('leaves an incomplete pair alone', () => {
  expect(heldGripSockets({root:[0,0]},1,'swift','grabbed',0)).toBeUndefined();
 });
});

it.each(['zane-corvo','velvet-reply'] as const)('registers %s at both sides of a back throw', id => {
 const frame = {root:[100,200],rect:[200,0,200,200]};
 const palm = contactSockets(frame,.5,id,'back_throw',3);
 const body = contactSockets(frame,.5,id,'back_throw_victim_preview',0);
 expect(palm?.grabGrip?.[0]).toBeLessThan(100);
 expect(body?.gripTop?.[0]).toBeGreaterThan(100);
 expect(body?.gripTop).toEqual(body?.gripBottom);
 expect(contactSockets(frame,.5,id,'back_throw',4)).toBeUndefined();
 const authored = { ...frame, sockets: { grabGrip:[2,3] } };
 expect(contactSockets(authored,.5,id,'back_throw',3)?.grabGrip).toEqual([2,3]);
});
