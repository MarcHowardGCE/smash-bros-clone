const fighters=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
exports.mainRoster=(seats,value)=>{
 if(![2,3,4].includes(seats))throw Error('Expected 2–4 seats');
 const roster=value===undefined?['zane-corvo','velvet-reply','all-rounder','loopy'].slice(0,seats):value.split(',');
 if(roster.length!==seats||roster.some(id=>!fighters.includes(id)))throw Error('Roster must name one supported fighter per seat');
 return roster;
};
