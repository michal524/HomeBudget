import { changeBlocked, auditInsert, auditQuery, consumeReset } from './account-security.js';
import { directoryQuery, profileValues, saveProfile } from './profiles.js';
import { useClubDb, currentMember, demoAccounts } from './demo-accounts.js';
import { departmentChange, departmentQuery, employeeExpenses, allBudgets, decisionHistory, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './club.js';

export function localClub(input) {
  return useClubDb(db => {
    const id = currentMember(db);
    if (!id) return {value:null};
    const profile = db.exec('SELECT m.login,a.department_id,m.role FROM members m LEFT JOIN assignments a ON a.member_id=m.id WHERE m.id=?',[id])[0]?.values[0];
    if (!profile) throw new Error('Nie znaleziono konta w tej przeglądarce.');
    const [login, departmentId, role] = profile;
    const audit = (target,action,details) => db.run(auditInsert,[id,target,action,JSON.stringify(details)]);
    if (input?.accountStatus) {
      const {id:target,blocked} = input.accountStatus;
      if (role !== 'admin' || target === id || typeof blocked !== 'boolean' || !db.exec('SELECT id FROM members WHERE id=?',[target]).length)
        throw new Error('Nie można zmienić statusu tego konta.');
      db.run(changeBlocked,[target,Number(blocked)]);
      if (blocked) {
        db.run('DELETE FROM demo_sessions WHERE member_id=?',[target]);
        db.run(consumeReset,[target]);
      }
      audit(target,blocked?'account_blocked':'account_unblocked',{});
    } else if (input?.department) {
      if (role !== 'admin') throw new Error('Zaloguj się jako administrator.');
      const change = departmentChange(input.department,input.department.id);
      db.run(change.sql,change.params);
      if (!db.getRowsModified()) throw new Error(change.conflict);
      audit(null,'department_change',{id:input.department.id ?? null,name:input.department.name ?? null,budgetCents:input.department.budgetCents});
    } else if (input?.assignment) {
      const edit = input.assignment;
      if (role !== 'admin') throw new Error('Zaloguj się jako administrator.');
      if ((edit.id === id && edit.role !== 'admin') || !['member','treasurer','admin'].includes(edit.role) ||
          (edit.departmentId !== null && !db.exec('SELECT id FROM departments WHERE id=?',[edit.departmentId]).length) ||
          !db.exec('SELECT id FROM members WHERE id=?',[edit.id]).length)
        throw new Error('Sprawdź konto, rolę i wydział.');
      db.run('UPDATE members SET role=? WHERE id=?',[edit.role,edit.id]);
      if (edit.profile !== undefined) db.run(saveProfile,profileValues(edit.id,edit.profile));
      if (edit.departmentId === null) db.run('DELETE FROM assignments WHERE member_id=?',[edit.id]);
      else db.run('INSERT INTO assignments VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET department_id=excluded.department_id',
        [edit.id,edit.departmentId]);
      audit(edit.id,'user_updated',{role:edit.role,departmentId:edit.departmentId,profileChanged:Boolean(edit.profile),viewBudgets:edit.profile?.view_budgets,viewHistory:edit.profile?.view_history});
    } else if (input?.decision) {
      const params = decisionParams(input,id,input.decision);
      if (role !== 'treasurer' || !params) throw new Error('Sprawdź decyzję i uzasadnienie.');
      db.run(decideExpense,params);
      if (!db.getRowsModified()) throw new Error('Decyzja została już zapisana lub brakuje środków.');
    } else if (input) {
      if (role !== 'member' || !departmentId || !validRequest(input)) throw new Error('Sprawdź dane zgłoszenia.');
      db.run(addExpense,[crypto.randomUUID(),departmentId,id,input.purpose.trim(),input.cents]);
    }
    function rows(query, params = []) {
      const result = [];
      db.each(query,params,row=>result.push(row));
      return result;
    }
    const own = rows('SELECT * FROM member_profiles WHERE member_id=?',[id])[0];
    return { value: {login,role,id,own,
      department:rows(departmentQuery,[departmentId])[0],requests:rows(employeeExpenses,[id]),
      departments:role === 'admin' ? rows('SELECT id,name,budget_cents FROM departments ORDER BY name') : [],
      users:role === 'admin' ? rows(directoryQuery)
        .map(user=>({...user, alias:demoAccounts.find(account=>account.id===user.id)?.login})) : [],
      audit:role === 'admin' ? rows(auditQuery) : undefined,
      budgets:role === 'treasurer' || own?.view_budgets ? rows(allBudgets) : undefined,
      history:role === 'treasurer' || own?.view_history ? rows(decisionHistory) : undefined,
      queue:role === 'treasurer' ? rows(pendingQueue) : [],
      legacy:rows('SELECT purpose,cents,status FROM requests WHERE member_id=?',[id])},
      changed:Boolean(input) };
  });
}
