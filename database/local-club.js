import {changeAccessRequest} from './access-workflow.js';
import {moduleState,requireModule,saveModules,restrictWorkspace} from './modules.js';
import { saveAccessibility } from './accessibility.js';
import { saveAppearance } from './appearance.js';
import { changeInvoice } from './invoices.js';
import { localToday, saveEvent, saveOwnProfile, enrichWorkspace, markNotifications } from './workspace.js';
import { requiresPasswordChange } from './account-creation.js';
import { facultyDashboard } from './faculty-dashboard.js';
import { attachDocument, readDocument, settleExpense, enrichDocumentState } from './documents.js';
import { correctExpense, allCorrections, ownCorrections, scopedCorrections, departmentCorrections } from './corrections.js';
import { catalogQuery, allCategoryTotals, departmentCategoryTotals, resolveCategory, setExpenseCategory, createCategory, changeCategoryLimit } from './categories.js';
import { activePeriod, allArchives, departmentArchives, checkPeriod, openPeriod } from './periods.js';
import { permissionQuery, permissionValues, savePermissions, effectivePermissions } from './permissions.js';
import { changeBlocked, auditInsert, auditQuery, consumeReset } from './account-security.js';
import { directoryQuery, profileValues, saveProfile } from './profiles.js';
import { useClubDb, currentMember, demoAccounts } from './demo-accounts.js';
import { departmentChange, departmentQuery, employeeExpenses, allBudgets, decisionHistory, departmentHistory, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './club.js';

export function localClub(input) {
  return useClubDb(db => {
    const id = currentMember(db,true);
    if (!id) { if(input) throw new Error('Zaloguj się ponownie.'); return {value:null}; }
    const profile = db.exec('SELECT m.login,a.department_id,m.role FROM members m LEFT JOIN assignments a ON a.member_id=m.id WHERE m.id=?',[id])[0]?.values[0];
    if (!profile) throw new Error('Nie znaleziono konta w tej przeglądarce.');
    const [login, departmentId, role] = profile;
    if(db.exec(requiresPasswordChange,[id]).length) {
      if(input) throw new Error('Najpierw zmień hasło tymczasowe.');
      return {value:{id,login,mustChangePassword:true}};
    }
    function rows(query, params = []) {
      const result = [];
      db.each(query,params,row=>result.push(row));
      return result;
    }
    const own = rows('SELECT * FROM member_profiles WHERE member_id=?',[id])[0];
    const permissions = effectivePermissions(role,departmentId,own,rows(permissionQuery,[id])[0]);
    const audit = (target,action,details) => db.run(auditInsert,[id,target,action,JSON.stringify(details)]);
    const get=(sql,params)=>rows(sql,params)[0];
    const run=(sql,params)=>db.run(sql,params);
    const actor={id,role,permissions,departmentId:departmentId??null,modules:moduleState(get,rows,id,role)};
    if(input){const checks=[['invoice',String(input.invoice?.action||'').startsWith('supplier_')?'suppliers':'invoices'],['calendar','calendar'],['notificationRead','notifications'],['document','my-expenses'],['settlement','decision-history'],['correction','corrections'],['category','category-settings'],['categoryLimit','category-settings'],['period','periods'],['accountStatus','users'],['assignment','users'],['moduleAccess','users'],['department','departments'],['decision','decision-queue']];for(const [field,key] of checks)if(input[field])requireModule(actor,key);if(input.correction)requireModule(actor,'decision-history');}
    if(input?.downloadDocument) return {value:readDocument(get,actor,input.downloadDocument)};
    if(input?.accessWorkflow){
      const change=changeAccessRequest(get,rows,run,actor,crypto.randomUUID(),input.accessWorkflow);
      audit(change.targetId,'access_'+change.action,{requestId:change.id,departmentId:change.departmentId,status:change.status});if(change.change)audit(change.targetId,'modules_changed',change.change);
    }else if(input?.moduleAccess){
      const {id:target,...change}=input.moduleAccess;const details=saveModules(get,rows,run,target,change);audit(target,'modules_changed',details);
    }else if(input?.invoice){
      const change=changeInvoice(get,run,actor,crypto.randomUUID(),input.invoice,localToday());
      audit(null,change.action,change);
    }else if(input?.calendar){
      const change=saveEvent(get,run,actor,crypto.randomUUID(),input.calendar);
      if(change.scope!=='personal')audit(null,'calendar_'+change.action,{scope:change.scope,departmentId:change.departmentId});
    }else if(input?.accessibility){
      saveAccessibility(run,id,input.accessibility);
    }else if(input?.appearance){
      saveAppearance(run,id,input.appearance);
    }else if(input?.profile){
      saveOwnProfile(get,run,id,input.profile);audit(id,'profile_updated',{});
    }else if(input?.notificationRead){
      // Mark only keys from the same authorized snapshot (below).
    }else if(input?.document) {
      audit(null,'document_attached',attachDocument(get,run,actor,input.document.expenseId,crypto.randomUUID(),input.document));
    } else if(input?.settlement) {
      audit(null,'expense_settled',settleExpense(get,run,actor,input.settlement.expenseId,input.settlement));
    } else if (input?.correction) {
      if(!permissions.decide_expenses) throw new Error('Wymagane uprawnienie skarbnika do podejmowania decyzji.');
      audit(null,'expense_corrected',correctExpense(get,run,input.correction.id,id,input.correction));
    } else if (input?.category) {
      if(role!=='admin') throw new Error('Zaloguj się jako administrator.');
      audit(null,'category_created',createCategory(get,run,input.category));
    } else if (input?.categoryLimit) {
      if(role!=='admin') throw new Error('Zaloguj się jako administrator.');
      audit(null,'category_limit_changed',changeCategoryLimit(get,run,input.categoryLimit));
    } else if (input?.period) {
      if (role!=='admin') throw new Error('Zaloguj się jako administrator.');
      const change=openPeriod(get,run,input.period);
      audit(null,'period_opened',change);
    } else if (input?.accountStatus) {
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
      checkPeriod(get,input.department.expectedPeriod);
      const change = departmentChange(input.department,input.department.id);
      db.run(change.sql,change.params);
      if (!db.getRowsModified()) throw new Error(change.conflict);
      audit(null,'department_change',{id:input.department.id ?? null,name:input.department.name ?? null,budgetCents:input.department.budgetCents});
    } else if (input?.assignment) {
      const edit = input.assignment;
      if (role !== 'admin') throw new Error('Zaloguj się jako administrator.');
      if ((edit.id === id && edit.role !== 'admin') || !['member','treasurer','admin','manager'].includes(edit.role) || (edit.role==='manager'&&!edit.departmentId) ||
          (edit.departmentId !== null && !db.exec('SELECT id FROM departments WHERE id=?',[edit.departmentId]).length) ||
          !db.exec('SELECT id FROM members WHERE id=?',[edit.id]).length)
        throw new Error('Sprawdź konto, rolę i wydział.');
      const grants = edit.permissions === undefined ? null : permissionValues(edit.id,edit.permissions);
      db.run('UPDATE members SET role=? WHERE id=?',[edit.role,edit.id]);
      if (edit.profile !== undefined) db.run(saveProfile,profileValues(edit.id,edit.profile));
      if (grants) db.run(savePermissions,grants);
      if (edit.departmentId === null) db.run('DELETE FROM assignments WHERE member_id=?',[edit.id]);
      else db.run('INSERT INTO assignments VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET department_id=excluded.department_id',
        [edit.id,edit.departmentId]);
      audit(edit.id,'user_updated',{role:edit.role,departmentId:edit.departmentId,profileChanged:Boolean(edit.profile),viewBudgets:edit.profile?.view_budgets,viewHistory:edit.profile?.view_history,permissions:grants ? edit.permissions : undefined});
    } else if (input?.decision) {
      const params = decisionParams(input,id,input.decision);
      if (!permissions.decide_expenses || !params) throw new Error('Sprawdź decyzję i uzasadnienie.');
      if (get('SELECT member_id FROM expenses WHERE id=?',[input.decision])?.member_id===id) throw new Error('Nie możesz rozpatrzyć własnego zgłoszenia.');
      db.run(decideExpense,params);
      if (!db.getRowsModified()) throw new Error('Decyzja została już zapisana lub brakuje środków w budżecie albo limicie kategorii.');
    } else if (input) {
      requireModule(actor,'my-expenses');
      if (!permissions.submit_expenses || !validRequest(input)) throw new Error('Sprawdź dane zgłoszenia.');
      checkPeriod(get,input.expectedPeriod);
      const category=resolveCategory(get,input.categoryId),expenseId=crypto.randomUUID();
      db.run(addExpense,[expenseId,departmentId,id,input.purpose.trim(),input.cents]);
      db.run(setExpenseCategory,[category,expenseId]);
    }
    const updatedOwn = rows('SELECT * FROM member_profiles WHERE member_id=?',[id])[0];
    const updatedDept = rows('SELECT department_id FROM assignments WHERE member_id=?',[id])[0]?.department_id;
    const updatedPermissions = effectivePermissions(role,updatedDept,updatedOwn,rows(permissionQuery,[id])[0]);
    const updatedActor={id,role,permissions:updatedPermissions,modules:moduleState(get,rows,id,role)};
    const result=restrictWorkspace(enrichWorkspace(get,rows,updatedActor,enrichDocumentState(get,rows,updatedActor,{login,role,id,own:updatedOwn,permissions:updatedPermissions,period:get(activePeriod,[]),categories:rows(catalogQuery),
      dashboard:facultyDashboard(rows,role,updatedDept),
      corrections:role==='manager'?(updatedDept?rows(departmentCorrections,[updatedDept]):[]):role==='admin'||updatedPermissions.history==='all'?rows(allCorrections):updatedPermissions.history==='department'&&updatedDept?rows(scopedCorrections,[id,updatedDept]):rows(ownCorrections,[id]),
      categoryTotals:role==='admin'||updatedPermissions.budgets==='all'?rows(allCategoryTotals):updatedDept&&(role==='member'||updatedPermissions.budgets==='department')?rows(departmentCategoryTotals,[updatedDept]):undefined,
      archives:role==='admin' || updatedPermissions.budgets==='all' ? rows(allArchives) : updatedDept && (role==='member' || updatedPermissions.budgets==='department') ? rows(departmentArchives,[updatedDept]) : undefined,
      department:rows(departmentQuery,[updatedDept ?? null])[0],requests:role==='manager'?[]:rows(employeeExpenses,[id]),
      departments:role === 'admin' ? rows('SELECT id,name,budget_cents FROM departments ORDER BY name') : [],
      users:role === 'admin' ? rows(directoryQuery)
        .map(user=>({...user, alias:demoAccounts.find(account=>account.id===user.id)?.login,declared_department_id:get('SELECT department_id FROM department_declarations WHERE member_id=?',[user.id])?.department_id,modules:moduleState(get,rows,user.id,user.role)})) : [],
      audit:role === 'admin' ? rows(auditQuery) : undefined,
      budgets:updatedPermissions.budgets === 'all' ? rows(allBudgets) : updatedPermissions.budgets === 'department' ? rows(departmentQuery,[updatedDept]) : undefined,
      history:updatedPermissions.history === 'all' ? rows(decisionHistory) : updatedPermissions.history === 'department' ? rows(departmentHistory,[updatedDept]) : undefined,
      queue:updatedPermissions.decide_expenses ? rows(pendingQueue) : undefined,
      legacy:role==='manager'?[]:rows('SELECT purpose,cents,status FROM requests WHERE member_id=?',[id])})),updatedActor);
    if(input?.notificationRead){markNotifications(run,actor,result.notifications,input.notificationRead);for(const item of result.notifications)if(input.notificationRead.key==='all'||item.key===input.notificationRead.key)item.read=true;}
    return {value:result,changed:Boolean(input)};
  });
}
