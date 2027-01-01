import { isPack04FighterId, type CharacterId } from '@smash/shared';
/** The held pose and its grip sockets must advance on the same clock. */
export function grabHoldFrameIndex(age: number, frameCount: number): number {
 const tick = Number.isFinite(age) ? Math.max(0, Math.floor(age)) : 0;
 return Math.min(Math.max(0, frameCount - 1), Math.floor(tick / 12) % 4);
}
export interface ContactFrame {root:number[];scale?:number;offsetY?:number;mirrorSource?:boolean;sockets?:Record<string,number[]>}
export interface ContactClip {scale:number;mirrorSource?:boolean;frames:ContactFrame[]}
export function socketPoint(clip:ContactClip,frame:ContactFrame|undefined,name:string):[number,number]|null{
 const p=frame?.sockets?.[name];if(!frame||!p||p.length<2||frame.root.length<2)return null;
 const scale=frame.scale??clip.scale;
 return [(p[0]!-frame.root[0]!)*scale*(clip.mirrorSource?-1:1)*(frame.mirrorSource?-1:1),(p[1]!-frame.root[1]!)*scale+(frame.offsetY??0)];
}
/** Artwork-only attachment. The simulation's body positions and hitboxes never move here. */
export function solveGrabContact(holder:ContactClip,hi:number,victim:ContactClip,vi:number,deltaX:number,deltaY:number,throwing=false):[number,number]{
 const hand=socketPoint(holder,holder.frames[hi],'grabGrip'),top=socketPoint(victim,victim.frames[vi],'gripTop'),bottom=socketPoint(victim,victim.frames[vi],'gripBottom');
 if(!hand||!top||!bottom)return [0,0];
 // A short contact rail allows a small fighter to hold a tall fighter at the chest,
 // while a tall fighter can lift a smaller opponent without sinking either into the floor.
 const y=throwing?(top[1]!+bottom[1])/2:Math.max(top[1]!,Math.min(bottom[1],hand[1]-deltaY));
 // Recoil rails may slope: choose X on the same rail point as Y.
 // Using top.x with an interior Y pulls the hand off a tilted chest.
 const railHeight=bottom[1]-top[1];
 const fraction=throwing?0.5:Math.abs(railHeight)>1e-6?Math.max(0,Math.min(1,(y-top[1])/railHeight)):0;
 const x=top[0]+(bottom[0]-top[0])*fraction;
 return [hand[0]-deltaX-x,hand[1]-deltaY-y];
}

/**
 * A low hand can catch a tall opponent at the waist. Some of the source
 * sockets cover only the collar. Calibrate from the foot root in world units
 * so packed and source sheets agree. Leave launch and escape sockets alone.
 */
export function heldGripSockets(
 frame: ContactFrame, scale: number, id: CharacterId, clip: 'grabbed' | 'pummel_victim', index: number,
) {
 const { sockets } = frame;
 const top = sockets?.gripTop, bottom = sockets?.gripBottom;
 if (!top || !bottom) return sockets;

 // The lowest standing hand is 38 units up, the high pummel hand is 66.
 // Pack 04 holds its planted pose throughout recoil instead of lifting.
 const foot = frame.root[1]!;
 const planted = isPack04FighterId(id);
 const high = planted ? Math.min(top[1]!, foot - 67 / scale) : top[1]!;
 const low = Math.max(bottom[1]!, foot - 37 / scale);
 // The third Pack 04 hold leans into the grip. Velvet's first recoil
 // bends away from her waist, so follow her torso diagonally.
 const lean = planted && clip === 'grabbed' && index === 2 ? 4 / scale : 0;
 const waist = id === 'velvet-reply' && clip === 'pummel_victim' && index === 0
  ? frame.root[0]! - 4 / scale : bottom[0]!;
 return { ...sockets, gripTop: [top[0]! - lean, high], gripBottom: [waist, low] };
}

// Pack 04's original release drawings omitted sockets. Points are fractions
// of the tight crop (palm on the thrower, near shoulder/torso on the victim).
// Frame order differs because forward throw has one fewer windup drawing.
const releasePoints: Record<string, [number, number, number, number, number]> = {
 //                         frame   Zane X,Y    Velvet X,Y
 forward_throw:                 [2, .87, .28, .88, .24],
 back_throw:                    [3, .12, .29, .13, .25],
 up_throw:                      [3, .75, .08, .80, .07],
 down_throw:                    [3, .85, .55, .87, .48],
 throw_victim:                  [0, .19, .41, .29, .42],
 back_throw_victim_preview:     [0, .72, .61, .68, .55],
 up_throw_victim_preview:       [0, .56, .41, .64, .39],
 down_throw_victim_preview:     [0, .54, .60, .60, .69],
};

export function contactSockets(
 frame: ContactFrame & {rect: number[]}, scale: number, id: CharacterId, clip: string, index: number,
) {
 if (clip === 'grabbed' || clip === 'pummel_victim') return heldGripSockets(frame, scale, id, clip, index);
 const point = releasePoints[clip];
 if (!isPack04FighterId(id) || !point || index !== point[0]) return frame.sockets;
 const [, zx, zy, vx, vy] = point;
 const x = id === 'zane-corvo' ? zx : vx;
 const y = id === 'zane-corvo' ? zy : vy;
 const grip = [x * frame.rect[2]!, y * frame.rect[3]!];
 const defaults = clip.endsWith('_throw') ? {grabGrip: grip} : {gripTop: grip, gripBottom: grip};
 return {...defaults, ...frame.sockets};
}
