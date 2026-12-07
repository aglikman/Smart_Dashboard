import {pool} from '../../src/db.mjs';
import {createHandler} from '../../src/api.mjs';
const env=k=>Netlify.env.get(k);
export default async (request,context)=>createHandler(pool(),env)(request,context);
export const config={path:'/api/*'};
