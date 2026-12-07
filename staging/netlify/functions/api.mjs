import {pool} from '../../src/db.mjs';
import {createHandler} from '../../src/api.mjs';
const env=k=>Netlify.env.get(k);
export default async (request,context)=>{
 if(!env('STAGING_DATABASE_URL'))return Response.json({error:'מסד הבדיקות הנפרד טרם הוגדר; נתוני האתר הראשי אינם בשימוש.'},{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 return createHandler(pool(),env)(request,context);
};
export const config={path:'/staging/api/*'};
