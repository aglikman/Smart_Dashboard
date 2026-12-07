import {JWT} from 'google-auth-library';
import {tx} from './db.mjs';
export const tabs=[
 {id:101,title:'סדנאות',keys:['id','name','branch','starts_at','capacity'],headers:['מזהה','סדנה','סניף','פתיחה','מקומות']},
 {id:102,title:'רישומים',keys:['id','workshop_id','parent','child','phone','price_cents'],headers:['מזהה','מזהה סדנה','שם ההורה','שם הילד','טלפון','מחיר באגורות']},
 {id:103,title:'תשלומים',keys:['id','enrollment_id','amount_cents','method','reference','created_at'],headers:['מזהה','מזהה רישום','סכום באגורות','אמצעי','אסמכתא','מועד']},
 {id:104,title:'משימות',keys:['id','title','owner','due','done'],headers:['מזהה','משימה','אחראית','תאריך יעד','בוצע']},
 {id:105,title:'יומן שינויים',keys:['id','action','entity_id','created_at'],headers:['מזהה','פעולה','מזהה רשומה','מועד']},
 {id:106,title:'יהוד',keys:['workshop_id','name','starts_at','parent','child','phone','price','paid','balance'],headers:['מזהה סדנה','סדנה','פתיחה','שם ההורה','שם הילד','טלפון','מחיר ₪','שולם ₪','יתרה ₪']},
 {id:107,title:'הרצליה',keys:['workshop_id','name','starts_at','parent','child','phone','price','paid','balance'],headers:['מזהה סדנה','סדנה','פתיחה','שם ההורה','שם הילד','טלפון','מחיר ₪','שולם ₪','יתרה ₪']},
 {id:108,title:'צפון תל אביב',keys:['workshop_id','name','starts_at','parent','child','phone','price','paid','balance'],headers:['מזהה סדנה','סדנה','פתיחה','שם ההורה','שם הילד','טלפון','מחיר ₪','שולם ₪','יתרה ₪']},
 {id:109,title:'מצב גיבוי',keys:['environment','revision','exported_at'],headers:['סביבה','גרסה','מועד יצוא']}
];
const tables=['workshops','enrollments','payments','tasks','audit'];
export async function snapshot(c,revision){let sets=[];for(const table of tables){sets.push((await c.query(`SELECT * FROM ${table} ORDER BY id`)).rows);}
 const [w,enroll,pay]=sets;
 for(const branch of ['יהוד','הרצליה','צפון תל אביב'])sets.push(enroll.flatMap(e=>{const g=w.find(g=>g.id===e.workshop_id);if(g.branch!==branch)return [];const paid=pay.filter(p=>p.enrollment_id===e.id).reduce((n,p)=>n+p.amount_cents,0);return [{...e,workshop_id:g.id,name:g.name,starts_at:g.starts_at,price:e.price_cents/100,paid:paid/100,balance:(e.price_cents-paid)/100}];}));
 sets.push([{environment:'staging — נתוני בדיקה בלבד',revision,exported_at:new Date().toISOString()}]);return sets;
}
function cell(v){if(v===null||v===undefined)return {};if(typeof v==='number')return {userEnteredValue:{numberValue:v}};if(typeof v==='boolean')return {userEnteredValue:{boolValue:v}};return {userEnteredValue:{stringValue:v instanceof Date?v.toISOString():(typeof v==='object'?JSON.stringify(v):String(v))}};}
export function sheetRequests(sets){return tabs.flatMap((tab,i)=>{const values=[tab.headers,...sets[i].map(row=>tab.keys.map(k=>row[k]))];const size=Math.max(1000,values.length+100);return [
 {updateSheetProperties:{properties:{sheetId:tab.id,gridProperties:{rowCount:size,columnCount:26,frozenRowCount:1},rightToLeft:true},fields:'gridProperties,rightToLeft'}},
 {updateCells:{range:{sheetId:tab.id,startRowIndex:0,endRowIndex:size,startColumnIndex:0,endColumnIndex:26},rows:values.map(r=>({values:r.map(cell)})),fields:'userEnteredValue'}}];});}
export function configured(env){return !!(env('GOOGLE_SHEET_ID')&&env('GOOGLE_SERVICE_ACCOUNT_EMAIL')&&env('GOOGLE_PRIVATE_KEY'));}
export async function sendSheets(sets,env){const auth=new JWT({email:env('GOOGLE_SERVICE_ACCOUNT_EMAIL'),key:env('GOOGLE_PRIVATE_KEY').replace(/\\n/g,'\n'),scopes:['https://www.googleapis.com/auth/spreadsheets']});
 const response=await auth.request({url:`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env('GOOGLE_SHEET_ID'))}:batchUpdate`,method:'POST',data:{requests:sheetRequests(sets)},timeout:10000,retry:false});if(response.status!==200)throw new Error('Google write failed');}
export async function flushBackup(pool,env,send=sendSheets){if(!configured(env))return {status:'not_configured'};
 try{return await tx(pool,async c=>{
  // A row lock serializes snapshots with every mutation. A Google timeout aborts this transaction.
  const row=(await c.query('SELECT * FROM backup_state WHERE id=1 FOR UPDATE')).rows[0];
  if(row.revision===row.synced_revision)return {status:'current',revision:row.revision};
  const sets=await snapshot(c,row.revision);await send(sets,env);
  await c.query('UPDATE backup_state SET synced_revision=$1,last_success=now(),last_error=NULL,attempts=0 WHERE id=1',[row.revision]);
  return {status:'synced',revision:row.revision};
 });}catch(e){await pool.query("UPDATE backup_state SET attempts=attempts+1,last_error='הכתיבה ל-Google נכשלה; השינויים נשמרו במסד וממתינים לניסיון חוזר' WHERE id=1");return {status:'pending'};}}
