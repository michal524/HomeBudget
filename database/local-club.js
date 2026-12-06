import { withDeviceFile } from './device-file.js';
import { schema, departmentSchema, departmentQuery, employeeExpenses, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './club.js';

export function localClub(input, role = 'member') {
  return withDeviceFile('club.sqlite', (db, fresh) => {
    db.run('PRAGMA foreign_keys = ON');
    if (fresh) {
      db.run(schema);
      db.run("INSERT INTO members(id, login) VALUES('local', 'Anna')");
    }
    const migrate = !db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='expenses'").length;
    if (migrate) {
      db.run(departmentSchema);
      db.run("INSERT INTO assignments VALUES('local','it')");
      db.run("INSERT INTO members(id,login,role) VALUES('local-treasurer','Skarbnik demo','treasurer')");
    }
    if (input?.decision) {
      const params = decisionParams(input,'local-treasurer',input.decision);
      if (role !== 'treasurer' || !params) throw new Error('Sprawdź decyzję i uzasadnienie.');
      db.run(decideExpense,params);
      if (!db.getRowsModified()) throw new Error('Decyzja została już zapisana lub brakuje środków.');
    } else if (input) {
      if (role !== 'member' || !validRequest(input)) throw new Error('Sprawdź dane zgłoszenia.');
      db.run(addExpense,[crypto.randomUUID(),'it','local',input.purpose.trim(),input.cents]);
    }
    function rows(query, params = []) {
      const result = [];
      db.each(query,params,row=>result.push(row));
      return result;
    }
    return { value: {login:role === 'member' ? 'Anna' : 'Skarbnik demo',role,
      department:rows(departmentQuery,['it'])[0],requests:rows(employeeExpenses,['local']),
      queue:role === 'treasurer' ? rows(pendingQueue) : [],
      legacy:rows('SELECT purpose,cents,status FROM requests WHERE member_id=?',['local'])},
      changed:fresh || migrate || Boolean(input) };
  });
}
