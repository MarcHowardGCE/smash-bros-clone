/** Stable stored launch-angle metadata across runtime atan2 implementations.
 * Maximum grid error is 5e-13 radians. This does not quantize launch velocities.
 */
export function canonicalLaunchAngle(radians:number):number{
  if(!Number.isFinite(radians))throw Error('Invalid launch angle');
  const turn=2*Math.PI,normalized=((radians%turn)+turn)%turn;
  const angle=Math.round(normalized*1e12)/1e12;
  return angle>=turn||angle===0?0:angle;
}
