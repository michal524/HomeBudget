import { useClubDb, sessionKey } from './demo-accounts.js';
import { departmentQuery, employeeExpenses, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './club.js';

export function localClub(input, role = 'member') {
  return useClubDb(db => {
    const id = sessionStorage.getItem(sessionKey) || 'local';
    const profile = db.exec('SELECT m.login,a.department_id FROM members m JOIN assignments a ON a.member_id=m.id WHERE m.id=?',[id])[0]?.values[0];
    if (!profile) throw new Error('Nie znaleziono konta w tej przeglądarce.');
    const [login, departmentId] = profile;
    if (input?.decision) {
      const params = decisionParams(input,'local-treasurer',input.decision);
      if (role !== 'treasurer' || !params) throw new Error('Sprawdź decyzję i uzasadnienie.');
      db.run(decideExpense,params);
      if (!db.getRowsModified()) throw new Error('Decyzja została już zapisana lub brakuje środków.');
    } else if (input) {
      if (role !== 'member' || !validRequest(input)) throw new Error('Sprawdź dane zgłoszenia.');
      db.run(addExpense,[crypto.randomUUID(),departmentId,id,input.purpose.trim(),input.cents]);
    }
    function rows(query, params = []) {
      const result = [];
      db.each(query,params,row=>result.push(row));
      return result;
    }
    return { value: {login:role === 'member' ? login : role === 'admin' ? 'Administrator demo' : 'Skarbnik demo',role,
      department:rows(departmentQuery,[departmentId])[0],requests:rows(employeeExpenses,[id]),
      departments:role === 'admin' ? rows('SELECT id,name FROM departments ORDER BY name') : [],
      queue:role === 'treasurer' ? rows(pendingQueue) : [],
      legacy:rows('SELECT purpose,cents,status FROM requests WHERE member_id=?',[id])},
      changed:Boolean(input) };
  });
}
