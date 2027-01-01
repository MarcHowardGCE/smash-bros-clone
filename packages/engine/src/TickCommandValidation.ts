import type { TickCommand } from './TickInputHistory.js';

const fields=['playerId','tick','seq','held','pressed','released','jumpButtons','smashAttack','faceAttackHeld','faceAttackPressed','rightStickHeld','smashSensitivity','cStickTilt','stickX','stickY','cStickX','cStickY'];
function record(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&Object.getPrototypeOf(value)===Object.prototype&&
    Reflect.ownKeys(value).every(key=>typeof key==='string'&&Object.getOwnPropertyDescriptor(value,key)?.enumerable===true&&'value' in Object.getOwnPropertyDescriptor(value,key)!);
}
/** Validates decoded v2 data. Server-only attackAim is intentionally forbidden. */
export function parseTickCommand(value:unknown):TickCommand|undefined{
  if(!record(value)||Object.keys(value).some(k=>!['version','epoch','playerId','tick','seq','input'].includes(k)))return;
  if(value.version!==2||typeof value.epoch!=='string'||!value.epoch.length||value.epoch.length>128||
    typeof value.playerId!=='string'||!value.playerId.length||value.playerId.length>128)return;
  for(const n of [value.tick,value.seq])if(typeof n!=='number'||!Number.isSafeInteger(n)||n<0)return;
  const input=value.input;
  if(!record(input)||Object.keys(input).some(k=>!fields.includes(k))||input.playerId!==value.playerId||input.tick!==value.tick||input.seq!==value.seq)return;
  for(const key of ['held','pressed','released'])if(typeof input[key]!=='number'||!Number.isInteger(input[key])||input[key]<0||input[key]>0xfff)return;
  for(const key of ['smashAttack','faceAttackHeld','faceAttackPressed','rightStickHeld','cStickTilt'])if(input[key]!==undefined&&typeof input[key]!=='boolean')return;
  for(const key of ['stickX','stickY','cStickX','cStickY'])if(input[key]!==undefined&&(typeof input[key]!=='number'||!Number.isFinite(input[key])||Math.abs(input[key])>1))return;
  if(input.jumpButtons!==undefined&&(!Number.isInteger(input.jumpButtons)||Number(input.jumpButtons)<0||Number(input.jumpButtons)>3))return;
  if(input.smashSensitivity!==undefined&&![-1,0,1].includes(input.smashSensitivity as number))return;
  // Validation above accounts for every InputEvent field permitted from clients.
  const command=structuredClone(value) as unknown as TickCommand;
  for(const key of Object.keys(command.input))if(command.input[key as keyof typeof command.input]===undefined)delete (command.input as unknown as Record<string,unknown>)[key];
  return command;
}
