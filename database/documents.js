import {documentAccess,canModule} from './modules.js';
import { effectiveCents, correctionRevision } from './corrections.js';
export const maxDocumentBytes=3*1024*1024;
export const maxDocuments=6;
const maxStorage=64*1024*1024;
const proofKinds=['invoice','receipt','payment','proof'];
const types={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png'};
export const documentSchema=`
  CREATE TABLE IF NOT EXISTS expense_documents (
    id TEXT PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES expenses(id),
    uploader_id TEXT NOT NULL REFERENCES members(id),
    kind TEXT NOT NULL CHECK(kind IN ('quote','invoice','receipt','payment','proof')),
    name TEXT NOT NULL, mime TEXT NOT NULL CHECK(mime IN ('application/pdf','image/jpeg','image/png')),
    size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 3145728),
    content TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX IF NOT EXISTS expense_documents_expense ON expense_documents(expense_id);
  CREATE TABLE IF NOT EXISTS expense_settlements (
    id INTEGER PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES expenses(id),
    revision INTEGER NOT NULL, proof_count INTEGER NOT NULL CHECK(proof_count>0),
    actual_cents INTEGER NOT NULL CHECK(actual_cents BETWEEN 0 AND 99999999999),
    reviewer_id TEXT NOT NULL REFERENCES members(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(expense_id,revision,proof_count)
  ) STRICT;
`;
export class DocumentError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
const fail=(message,status)=>{throw new DocumentError(message,status);};
const metadata='d.id,d.expense_id,d.kind,d.name,d.mime,d.size_bytes,d.created_at';
const canRead=(expense,actor)=>(!actor.modules||documentAccess(actor,expense)) && actor.role!=='manager' && (expense.member_id===actor.id ||
  actor.role==='treasurer' && (expense.status!=='pending'||actor.permissions.decide_expenses));
const proofCount=expense=>`(SELECT COUNT(*) FROM expense_documents doc WHERE doc.expense_id=${expense}.id AND doc.kind<>'quote')`;
export function expenseDocumentState(get,rows,actor,expenseId) {
  const expense=get(`SELECT e.id,e.member_id,e.status,${effectiveCents('e')} cents,
    ${correctionRevision('e')} revision,${proofCount('e')} proof_count FROM expenses e WHERE e.id=?`,[expenseId]);
  if(!expense||!canRead(expense,actor)) fail('Nie znaleziono dokumentów zgłoszenia.',404);
  const documents=rows(`SELECT ${metadata} FROM expense_documents d WHERE d.expense_id=? ORDER BY d.created_at,d.rowid`,[expenseId]);
  const reviews=rows(`SELECT s.id,s.revision,s.proof_count,s.actual_cents,s.created_at,m.login reviewer
    FROM expense_settlements s JOIN members m ON m.id=s.reviewer_id WHERE s.expense_id=? ORDER BY s.id DESC`,[expenseId]);
  const settled=reviews.some(r=>r.revision===expense.revision&&r.proof_count===expense.proof_count);
  return {documents,reviews,revision:expense.revision,proof_count:expense.proof_count,
    status:expense.status!=='approved'?null:settled?'settled':expense.proof_count?'review':'awaiting',
    canUpload:(!actor.modules||canModule(actor,'my-expenses'))&&expense.member_id===actor.id&&['pending','approved'].includes(expense.status)&&documents.length<maxDocuments,
    canSettle:(!actor.modules||canModule(actor,'decision-history'))&&expense.status==='approved'&&actor.role==='treasurer'&&actor.permissions.decide_expenses&&expense.member_id!==actor.id&&expense.proof_count>0&&!settled};
}
export function attachDocument(get,run,actor,expenseId,id,input) {
  const expense=get('SELECT id,member_id,status FROM expenses WHERE id=?',[expenseId]);
  if(actor.role==='manager'||!expense||expense.member_id!==actor.id) fail('Nie znaleziono własnego zgłoszenia.',404);
  const {kind,mime,content}=input??{};
  if(expense.status==='pending'?kind!=='quote':expense.status==='approved'?!proofKinds.includes(kind):true)
    fail('Rodzaj dokumentu nie pasuje do etapu zgłoszenia.',409);
  if(!Object.hasOwn(types,mime)||typeof content!=='string'||content.length>4*Math.ceil(maxDocumentBytes/3)||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content))
    fail('Dozwolone są pliki PDF, JPG i PNG do 3 MB.');
  let bytes;
  try {bytes=atob(content);} catch {fail('Nieprawidłowy plik.');}
  if(!bytes.length||bytes.length>maxDocumentBytes||btoa(bytes)!==content) fail('Nieprawidłowy rozmiar lub kodowanie pliku.');
  const signature= mime==='application/pdf'?bytes.startsWith('%PDF-'):
    mime==='image/png'?bytes.startsWith(String.fromCharCode(137,80,78,71,13,10,26,10)):
    bytes.startsWith(String.fromCharCode(255,216,255));
  if(!signature) fail('Zawartość pliku nie odpowiada jego formatowi.');
  const raw=typeof input.name==='string'?input.name.normalize('NFC').replace(/[\x00-\x1f\x7f/\\:*?"<>|\u202a-\u202e\u2066-\u2069]/g,'_').trim():'';
  const base=raw.replace(/\.[^.]*$/,'').replace(/^\.+/,'').trim().slice(0,100)||'dokument';
  const name=base+types[mime];
  if(get('SELECT COUNT(*) n FROM expense_documents WHERE expense_id=?',[expenseId]).n>=maxDocuments)
    fail('Maksymalnie 6 dokumentów do jednego zgłoszenia.',409);
  if(get('SELECT COALESCE(SUM(size_bytes),0) n FROM expense_documents',[]).n+bytes.length>maxStorage)
    fail('Osiągnięto limit miejsca na dokumenty (64 MB).',409);
  run('INSERT INTO expense_documents(id,expense_id,uploader_id,kind,name,mime,size_bytes,content) VALUES(?,?,?,?,?,?,?,?)',
    [id,expenseId,actor.id,kind,name,mime,bytes.length,content]);
  return {expenseId,documentId:id,kind,sizeBytes:bytes.length};
}
export function readDocument(get,actor,id) {
  const doc=get(`SELECT ${metadata},d.content,e.member_id,e.status FROM expense_documents d JOIN expenses e ON e.id=d.expense_id WHERE d.id=?`,[id]);
  const linked=doc&&actor.modules&&actor.role==='treasurer'&&canModule(actor,'invoices')&&doc.status==='approved'&&get('SELECT id FROM registered_invoices WHERE document_id=? AND void_at IS NULL',[id]);
  if(!doc||(!canRead(doc,actor)&&!linked)) fail('Nie znaleziono dokumentu.',404);
  return {name:doc.name,mime:doc.mime,content:doc.content};
}
export function settleExpense(get,run,actor,id,input) {
  if(actor.role!=='treasurer'||!actor.permissions.decide_expenses) fail('Wymagane uprawnienie skarbnika.',403);
  const expense=get(`SELECT e.id,e.member_id,e.status,${effectiveCents('e')} cents,${correctionRevision('e')} revision,
    ${proofCount('e')} proof_count FROM expenses e WHERE e.id=?`,[id]);
  if(!expense||expense.status!=='approved') fail('Rozliczyć można tylko zatwierdzony wydatek.',409);
  if(expense.member_id===actor.id) fail('Nie możesz rozliczyć własnego wydatku.',403);
  const {actualCents,expectedRevision,expectedProofCount}=input??{};
  if(!Number.isSafeInteger(actualCents)||actualCents<0||!Number.isSafeInteger(expectedRevision)||!Number.isSafeInteger(expectedProofCount))
    fail('Podaj faktyczną kwotę i aktualną wersję dokumentów.');
  if(expectedRevision!==expense.revision||expectedProofCount!==expense.proof_count) fail('Dane zostały zmienione. Odśwież panel.',409);
  if(!expense.proof_count) fail('Najpierw dołącz dokument potwierdzający zakup lub zwrot.',409);
  if(actualCents!==expense.cents) fail('Kwota dokumentów różni się od zatwierdzonej. Najpierw wykonaj korektę finansową.',409);
  if(get('SELECT id FROM expense_settlements WHERE expense_id=? AND revision=? AND proof_count=?',[id,expense.revision,expense.proof_count]))
    fail('Wydatek został już rozliczony.',409);
  run('INSERT INTO expense_settlements(expense_id,revision,proof_count,actual_cents,reviewer_id) VALUES(?,?,?,?,?)',
    [id,expense.revision,expense.proof_count,actualCents,actor.id]);
  return {expenseId:id,revision:expense.revision,proofCount:expense.proof_count,actualCents};
}
export function enrichDocumentState(get,rows,actor,result) {
  const unique=new Map();
  for(const list of [result.requests,result.history,result.queue]) for(const row of list||[]) unique.set(row.id,row);
  const states=new Map();
  for(const row of unique.values()){
    const expense=get('SELECT member_id,status FROM expenses WHERE id=?',[row.id]);
    if(expense&&canRead(expense,actor)) states.set(row.id,expenseDocumentState(get,rows,actor,row.id));
  }
  for(const list of [result.requests,result.history,result.queue]) for(const row of list||[]) if(states.has(row.id)) row.documentState=states.get(row.id);
  return result;
}
