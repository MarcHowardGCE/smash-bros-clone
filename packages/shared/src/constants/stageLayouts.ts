import {STAGE} from './stage.js';
/** Shared collision data. Decorative sprite depth does not add collision surfaces. */
export interface StageLayout {id:string;width:number;height:number;blastTop:number;blastBottom:number;blastLeft:number;blastRight:number;mainPlatform:{id:string;x:number;y:number;width:number;height:number;solid:boolean};platforms:{id:string;x:number;y:number;width:number;height:number;solid:boolean}[];ledges:{id:string;x:number;y:number}[];walls:{id:string;x:number;yTop:number;yBottom:number}[];spawnPositions:{x:number;y:number}[];}
const base:StageLayout={id:'stage1',width:STAGE.WIDTH,height:STAGE.HEIGHT,blastTop:STAGE.BLAST_TOP,blastBottom:STAGE.BLAST_BOTTOM,blastLeft:STAGE.BLAST_LEFT,blastRight:STAGE.BLAST_RIGHT,mainPlatform:{id:'main',...STAGE.MAIN_PLATFORM},platforms:STAGE.PLATFORMS.map(p=>({...p})),ledges:STAGE.LEDGES.map(p=>({...p})),walls:STAGE.WALLS.map(p=>({...p})),spawnPositions:STAGE.SPAWN_POSITIONS.map(p=>({...p}))};
function spacedSpawns(x: number, y: number, width: number) {
  return [0.25, 0.75, 0.38, 0.62].map(t => ({ x: x + width * t, y: y - 100 }));
}

// The Neighborhood's original center seat is safe in a three-player match.
// With four players, use the other worlds' spacing for both entry and respawn.
const neighborhoodFour: StageLayout = {
  ...base,
  spawnPositions: spacedSpawns(base.mainPlatform.x, base.mainPlatform.y, base.mainPlatform.width),
};

function arena(id:string,x:number,y:number,width:number,platforms:number[][]):StageLayout{return {...base,id,mainPlatform:{id:'main',x,y,width,height:20,solid:true},platforms:platforms.map(([px,py,pw],i)=>({id:'platform-'+i,x:px!,y:py!,width:pw!,height:15,solid:false})),ledges:[{id:'left',x,y},{id:'right',x:x+width,y}],spawnPositions:spacedSpawns(x,y,width)};}
export const STAGE_LAYOUTS:Record<string,StageLayout>={
 stage1:base,
 stage2:arena('stage2',230,510,820,[[315,365,170],[565,285,150],[795,365,170]]),
 stage3:arena('stage3',140,510,1000,[[350,340,190],[740,390,190]]),
 stage4:arena('stage4',240,520,800,[[285,355,160],[560,260,160],[835,355,160]]),
 stage5:arena('stage5',170,510,940,[[300,380,240],[740,380,240]]),
 stage6:arena('stage6',240,500,800,[[310,365,170],[550,275,180],[800,365,170]]),
 stage7:arena('stage7',245,516,790,[[310,365,165],[552,258,176],[805,365,165]]),
 stage8:arena('stage8',175,510,930,[[405,377,160],[715,377,160]]),
 stage9:arena('stage9',200,518,880,[[265,390,150],[465,283,140],[675,283,140],[865,390,150]]),
 stage10:arena('stage10',230,510,820,[[300,365,170],[555,275,170],[810,365,170]])
};
export function getStageLayout(id: string = 'stage1', playerCount?: number): StageLayout {
  const layout = STAGE_LAYOUTS[id] ?? base;
  return layout === base && playerCount === 4 ? neighborhoodFour : layout;
}
