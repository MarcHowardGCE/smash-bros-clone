/** Shared deterministic fixture delays; up/down counters are independent. */
export function makePacketDelay(seed,seat,scale=1){
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Number.isInteger(seat)||seat<0||!Number.isFinite(scale)||scale<0||scale>1)throw Error('Invalid packet pattern');
 const pattern=[0,35,80,15,120,40],counts=new Map();
 return(name,base)=>{const countName=name.startsWith('down')?'down':'up',count=counts.get(countName)??0;counts.set(countName,count+1);const salt=countName==='up'?0x85ebca6b:0xc2b2ae35;let h=(seed^Math.imul(count+1,0x9e3779b9)^Math.imul(seat+1,salt))>>>0;h^=h>>>16;h=Math.imul(h,0x7feb352d)>>>0;h^=h>>>15;const index=seed===0?(count+seat)%pattern.length:(h>>>0)%pattern.length;return(base+pattern[index]+((count+seed%43)%43===42?90:0))*scale;};
}
