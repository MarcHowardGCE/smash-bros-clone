export const contactObservationKey=(epoch,tick,ordinal,h)=>JSON.stringify([epoch,tick,ordinal,h.attackerId,h.defenderId,h.moveId,h.damage,h.knockbackMagnitude,h.worldX,h.worldY]);
/** Retain actual first-model evidence across render gaps; never invent a frozen frame. */
export function unseenRetainedContacts(contacts,seen,epoch,head){
 return contacts.filter(c=>c.epoch===epoch&&c.tick<=head&&head-c.tick<=120&&c.head<=head&&!seen.has(contactObservationKey(epoch,c.tick,c.ordinal,c)));
}
