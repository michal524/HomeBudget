export const themes=Object.freeze(['light','dark','system']);
export const accents=Object.freeze(['green','blue','purple','burgundy','amber','slate']);
export const defaultAppearance=Object.freeze({theme:'light',accent:'green'});
export const appearanceSchema=`
 CREATE TABLE IF NOT EXISTS member_appearance (
   member_id TEXT PRIMARY KEY REFERENCES members(id),
   theme TEXT NOT NULL CHECK(theme IN ('light','dark','system')),
   accent TEXT NOT NULL CHECK(accent IN ('green','blue','purple','burgundy','amber','slate'))
 ) STRICT;
`;
export function readAppearance(get,id){
 const row=get('SELECT theme,accent FROM member_appearance WHERE member_id=?',[id]);
 return row&&themes.includes(row.theme)&&accents.includes(row.accent)?{theme:row.theme,accent:row.accent}:{...defaultAppearance};
}
export function saveAppearance(run,id,input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||!themes.includes(input.theme)||!accents.includes(input.accent)){
  const error=new Error('Wybierz prawidłowy motyw i kolor.');error.status=400;throw error;
 }
 run('INSERT INTO member_appearance(member_id,theme,accent) VALUES(?,?,?) ON CONFLICT(member_id) DO UPDATE SET theme=excluded.theme,accent=excluded.accent',[id,input.theme,input.accent]);
}
