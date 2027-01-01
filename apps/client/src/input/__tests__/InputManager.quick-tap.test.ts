import {it,expect,vi} from 'vitest';
import {InputManager} from '../InputManager';
import {INPUT_BITS as B} from '@smash/shared';
for(const [code,bit]of [['Space',B.JUMP],['KeyZ',B.ATTACK],['ShiftLeft',B.SHIELD]]as const)it('retains '+code+' down/up between render polls exactly once',()=>{const m=new InputManager(undefined,'a');try{window.dispatchEvent(new KeyboardEvent('keydown',{code}));window.dispatchEvent(new KeyboardEvent('keyup',{code}));expect(m.pollInput()).toMatchObject({held:0,pressed:bit,released:bit});expect(m.pollInput()).toBeNull();}finally{m.destroy();}});
it('expires old menu taps and clears queued edges on focus loss',()=>{const m=new InputManager(undefined,'a');let now=0;vi.spyOn(m as any,'getCurrentTime').mockImplementation(()=>now);try{window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}));now=300;expect(m.pollInput()).toBeNull();window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));window.dispatchEvent(new Event('blur'));expect(m.pollInput()).toBeNull();}finally{m.destroy();vi.restoreAllMocks();}});


for(const [code,bit]of [['ArrowLeft',B.LEFT],['ArrowRight',B.RIGHT],['ArrowUp',B.UP],['ArrowDown',B.DOWN]]as const)it('preserves canonical '+code+' tap as a held tick followed by a release',()=>{
 const m=new InputManager(undefined,'a',{preserveShortTaps:true});try{
  window.dispatchEvent(new KeyboardEvent('keydown',{code}));window.dispatchEvent(new KeyboardEvent('keyup',{code}));
  expect(m.pollInput()).toMatchObject({held:bit,pressed:bit,released:0});
  expect(m.pollInput()).toMatchObject({held:0,pressed:0,released:bit});expect(m.pollInput()).toBeNull();
 }finally{m.destroy();}
});
it('keeps legacy direction tap behavior unchanged without the canonical option',()=>{
 const m=new InputManager(undefined,'a');try{window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));expect(m.pollInput()).toMatchObject({held:0,pressed:B.RIGHT,released:B.RIGHT});expect(m.pollInput()).toBeNull();}finally{m.destroy();}
});
it('does not manufacture a release while a gamepad still holds the tapped direction',()=>{
 let held:number=B.RIGHT;const m=new InputManager(undefined,'a',{getHeldBits:()=>held} as any,{preserveShortTaps:true});try{
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));
  expect(m.pollInput()).toMatchObject({held:B.RIGHT,pressed:B.RIGHT,released:0});
  expect(m.pollInput()).toMatchObject({held:B.RIGHT,pressed:0,released:0});held=0;
  expect(m.pollInput()).toMatchObject({held:0,pressed:0,released:B.RIGHT});
 }finally{m.destroy();}
});
it('discards a pending canonical direction tap on blur or menu expiry',()=>{
 const m=new InputManager(undefined,'a',{preserveShortTaps:true});let now=0;vi.spyOn(m as any,'getCurrentTime').mockImplementation(()=>now);try{
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));window.dispatchEvent(new Event('blur'));expect(m.pollInput()).toBeNull();
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));now=300;expect(m.pollInput()).toBeNull();
 }finally{m.destroy();vi.restoreAllMocks();}
});

it('preserves gamepad analog axes unless a physical or completed keyboard direction overrides them',()=>{
 const source={getHeldBits:()=>B.RIGHT,sampleInput:()=>({held:B.RIGHT,stickX:.65,stickY:.1,connected:true})} as any;
 const m=new InputManager(undefined,'a',source,{preserveShortTaps:true});try{
  expect(m.pollInput()).toMatchObject({held:B.RIGHT,stickX:.65,stickY:.1});
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowLeft'}));
  const tap=m.pollInput();expect(tap).toMatchObject({held:B.LEFT|B.RIGHT,pressed:B.LEFT,released:0});expect(tap?.stickX).toBeUndefined();
  expect(m.pollInput()).toMatchObject({held:B.RIGHT,released:B.LEFT,stickX:.65,stickY:.1});
 }finally{m.destroy();}
});
for(const [code,bit]of [['Space',B.JUMP],['KeyZ',B.ATTACK],['ShiftLeft',B.SHIELD]]as const)it('retains canonical '+code+' short tap as separate held and release samples',()=>{
 const m=new InputManager(undefined,'a',{preserveShortTaps:true});try{
  window.dispatchEvent(new KeyboardEvent('keydown',{code}));window.dispatchEvent(new KeyboardEvent('keyup',{code}));
  const down=m.pollInput();expect(down).toMatchObject({held:bit,pressed:bit,released:0});
  if(bit===B.ATTACK)expect(down).toMatchObject({faceAttackHeld:true,faceAttackPressed:true,rightStickHeld:false});
  expect(m.pollInput()).toMatchObject({held:0,pressed:0,released:bit,faceAttackHeld:false});expect(m.pollInput()).toBeNull();
 }finally{m.destroy();}
});
