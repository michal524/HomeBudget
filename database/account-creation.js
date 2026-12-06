import { profileValues, saveProfile } from './profiles.js';
import { recordCreated, validPassword } from './account-security.js';

export const firstPasswordSchema=`CREATE TABLE IF NOT EXISTS first_password_changes (
  member_id TEXT PRIMARY KEY REFERENCES members(id)
) STRICT`;
export const requiresPasswordChange='SELECT member_id FROM first_password_changes WHERE member_id=?';
export const clearPasswordChange='DELETE FROM first_password_changes WHERE member_id=?';
export const strongPassword=value=>validPassword(value)&&value.length>=12;
export const validLogin=value=>typeof value==='string'&&/^[\p{L}\p{N}_.-]{3,48}$/u.test(value);
export function accountInput(input,id) {
  const login=typeof input?.login==='string'?input.login.trim():'';
  const {password,role,departmentId}=input??{};
  if(!validLogin(login)) throw new Error('Login musi mieć 3–48 znaków (litery, cyfry, kropka, myślnik, podkreślenie).');
  if(!strongPassword(password)) throw new Error('Hasło tymczasowe musi mieć 12–128 znaków.');
  if(!['member','manager','treasurer','admin'].includes(role)||
     (departmentId!==null&&typeof departmentId!=='string')||
     (['member','manager'].includes(role)&&!departmentId))
    throw new Error('Wybierz rolę i wydział (obowiązkowy dla pracownika i kierownika).');
  const profile=profileValues(id,{first_name:input.first_name??'',last_name:input.last_name??'',email:input.email??'',job_title:input.job_title??'',view_budgets:false,view_history:false});
  return {login,password,role,departmentId,profile};
}
export function insertAccount(get,run,id,account,hash) {
  const {login,role,departmentId,profile}=account;
  if(get('SELECT id FROM members WHERE login=?',[login])) throw new Error('Ten login jest już zajęty.');
  if(departmentId!==null&&!get('SELECT id FROM departments WHERE id=?',[departmentId])) throw new Error('Wydział nie istnieje.');
  run('INSERT INTO members(id,login,password_hash,role) VALUES(?,?,?,?)',[id,login,hash,role]);
  run(recordCreated,[id]);
  run('INSERT INTO first_password_changes VALUES(?)',[id]);
  if(departmentId!==null) run('INSERT INTO assignments VALUES(?,?)',[id,departmentId]);
  run(saveProfile,profile);
  return {role,departmentId};
}
export function changeInput(input) {
  const {currentPassword,newPassword}=input??{};
  if(!validPassword(currentPassword)||!strongPassword(newPassword)) throw new Error('Nowe hasło musi mieć 12–128 znaków.');
  if(currentPassword===newPassword) throw new Error('Nowe hasło musi różnić się od dotychczasowego.');
  return {currentPassword,newPassword};
}
