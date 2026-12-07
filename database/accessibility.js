export const defaultAccessibility=Object.freeze({scale:100,contrast:false,strongFocus:false,reduceMotion:false});
export const textScales=Object.freeze([100,125,150,200]);
export const accessibilitySchema=`
 CREATE TABLE IF NOT EXISTS member_accessibility(
 member_id TEXT PRIMARY KEY REFERENCES members(id),
 scale INTEGER NOT NULL CHECK(scale IN (100,125,150,200)),
 contrast INTEGER NOT NULL CHECK(contrast IN (0,1)),
 strong_focus INTEGER NOT NULL CHECK(strong_focus IN (0,1)),
 reduce_motion INTEGER NOT NULL CHECK(reduce_motion IN (0,1))
 ) STRICT;
`;
export function readAccessibility(get,id){
 const r=get('SELECT scale,contrast,strong_focus,reduce_motion FROM member_accessibility WHERE member_id=?',[id]);
 return r?{scale:r.scale,contrast:!!r.contrast,strongFocus:!!r.strong_focus,reduceMotion:!!r.reduce_motion}:{...defaultAccessibility};
}
export function saveAccessibility(run,id,input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==4||!textScales.includes(input.scale)||!['contrast','strongFocus','reduceMotion'].every(k=>typeof input[k]==='boolean')){
  const error=new Error('Nieprawidłowe ustawienia dostępności.');error.status=400;throw error;
 }
 run('INSERT INTO member_accessibility(member_id,scale,contrast,strong_focus,reduce_motion) VALUES(?,?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET scale=excluded.scale,contrast=excluded.contrast,strong_focus=excluded.strong_focus,reduce_motion=excluded.reduce_motion',[id,input.scale,Number(input.contrast),Number(input.strongFocus),Number(input.reduceMotion)]);
}
