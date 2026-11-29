import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import multer from 'multer';
import { pool } from '../db/pool.js';
import { validateExercise } from '../src/chess/exercise.js';
import { projectBookForViewer } from '../src/courses/access.js';
import { isExactReorder } from '../src/courses/order.js';
import { canIncludeCourseDrafts, canManageCourse } from '../src/courses/authorization.js';
import { uploadTypeMatches } from '../src/security/media.js';
import { normalizeCategories, normalizeHours, normalizeObjectives } from '../src/courses/metadata.js';
import { normalizeStepMedia } from '../src/courses/stepMedia.js';
import { normalizeSupport } from '../src/branding/support.js';
import { normalizePricing } from '../src/commerce/discount.js';
import { normalizeAppearance, normalizeFooter } from '../src/branding/site.js';
import { runMigrations } from '../db/migrate.js';
import { awardBadgeIfEarned, googleEnabled, handleFeatureRoute, track } from './features.js';
import { flattenLessonPages, normalizeLessonPages } from '../src/courses/pages.js';
import { DEFAULT_BRAND, normalizeBrand } from '../src/branding/brand.js';
import { DEFAULT_HOME, normalizeHome } from '../src/branding/home.js';
import { normalizePages } from '../src/branding/pages.js';
import { normalizeCoverDesign } from '../src/courses/cover.js';
import { normalizeBadgeSettings } from '../src/courses/badge.js';
import { validateQuizShape } from '../src/courses/quiz.js';
import { parseBookText } from '../src/import/bookText.js';
import { pagesFromSteps } from '../src/courses/steps.js';
import { normalizeCurrency } from '../src/commerce/money.js';
import { handleBotRoute } from './bots/routes.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const port=Number(process.env.API_PORT||3001);
const host=process.env.API_HOST||'127.0.0.1';
const scrypt=promisify(scryptCallback);
const mediaDir=path.resolve(root,process.env.MEDIA_DIR||'uploads');
const mediaUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:25*1024*1024},fileFilter(_req,file,done){if(/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm))$/.test(file.mimetype))return done(null,true);done(new Error('Upload a JPG, PNG, WebP, GIF, MP4, or WebM file.'))}});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};

function send(res,status,data,headers={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>6_000_000)throw new Error('Request body too large')}return s?JSON.parse(s):{}}
function sessionToken(req){const raw=req.headers.cookie||'';const value=raw.split(';').map(part=>part.trim()).find(part=>part.startsWith('cbp_session='))?.slice('cbp_session='.length);return value?decodeURIComponent(value):''}
function digestToken(token){return createHash('sha256').update(token).digest('hex')}
async function currentUser(req){const token=sessionToken(req);if(!token)return null;const {rows}=await pool.query('SELECT u.id,u.display_name AS name,u.email,u.role,u.avatar FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()',[digestToken(token)]);return rows[0]||null}
async function requireUser(req,res){const user=await currentUser(req);if(!user)send(res,401,{error:'Sign in required.'});return user}
async function requireAdmin(req,res){const user=await requireUser(req,res);if(user&&user.role!=='admin')send(res,403,{error:'Admin access required.'});return user?.role==='admin'?user:null}
async function requireCourseManager(req,res){const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in required.'});if(user.role!=='admin')return send(res,403,{error:'Admin access required.'});return user}
async function requireBookManager(req,res,bookId){const user=await requireCourseManager(req,res);if(!user)return null;if(user.role==='admin')return user;const {rows}=await pool.query('SELECT created_by FROM books WHERE id=$1',[bookId]);if(!rows.length){send(res,404,{error:'Course not found.'});return null}if(!canManageCourse(user,rows[0].created_by)){send(res,403,{error:'You can only manage courses you created.'});return null}return user}
function userCartKey(user,clientId){return user?`user:${user.id}`:`guest:${clientId}`}
async function mergeGuestCart(user,clientId){if(!clientId)return;const guestKey=`guest:${clientId}`,userKey=userCartKey(user,clientId),client=await pool.connect();try{await client.query('BEGIN');await client.query(`INSERT INTO cart_items(user_id,client_key,book_id) SELECT $1,$2,book_id FROM cart_items WHERE client_key=$3 ON CONFLICT(client_key,book_id) DO NOTHING`,[user.id,userKey,guestKey]);await client.query('DELETE FROM cart_items WHERE client_key=$1',[guestKey]);await client.query('COMMIT')}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}}
async function readCart(key){const {rows}=await pool.query('SELECT book_id AS id FROM cart_items WHERE client_key=$1 ORDER BY created_at',[key]);return rows.map(row=>row.id)}
async function issueSession(userId,res){const token=randomBytes(32).toString('base64url');const expires=new Date(Date.now()+30*24*60*60*1000);await pool.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES ($1,$2,$3)',[userId,digestToken(token),expires]);const secure=process.env.COOKIE_SECURE==='true'?'; Secure':'';res.setHeader('set-cookie',`cbp_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${secure}`)}
async function booksList(includeDrafts=false,clientKey='',userId=null,isAdmin=false){
 const {rows:bookRows}=await pool.query(`SELECT b.*,COUNT(DISTINCT c.id)::int AS chapter_count,(EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND (($3::uuid IS NOT NULL AND p.user_id=$3::uuid) OR ($3::uuid IS NULL AND p.user_id IS NULL AND p.client_key=$2))) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE $3::uuid IS NOT NULL AND e.user_id=$3::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))) AS is_owned FROM books b LEFT JOIN chapters c ON c.book_id=b.id WHERE b.status <> 'archived' AND ($1::boolean OR b.status='published') AND (NOT $1::boolean OR b.status='published' OR $4::boolean OR b.created_by=$3::uuid) GROUP BY b.id ORDER BY b.created_at,b.id`,[includeDrafts,clientKey,userId,isAdmin]);
 const {rows:lessonRows}=await pool.query(`SELECT c.id AS chapter_id,c.book_id,c.title AS chapter_title,c.position AS chapter_position,l.id AS lesson_id,l.title AS lesson_title,l.body,l.pgn,l.starting_fen,l.key_idea,l.content,l.is_preview,l.position AS lesson_position FROM chapters c LEFT JOIN lessons l ON l.chapter_id=c.id ORDER BY c.book_id,c.position,l.position`);
 const {rows:pageRows}=await pool.query('SELECT id,lesson_id,title,position,schema_version,blocks FROM lesson_pages ORDER BY lesson_id,position');
 const books=bookRows.map(b=>{const ls=lessonRows.filter(l=>l.book_id===b.id);const chapters=[...new Map(ls.map(x=>[x.chapter_position,{id:x.chapter_id,title:x.chapter_title,position:x.chapter_position,lessons:[]}])).values()];for(const row of ls)if(row.lesson_id){const pages=pageRows.filter(page=>page.lesson_id===row.lesson_id).map(page=>({id:page.id,title:page.title,position:page.position,schemaVersion:page.schema_version,blocks:page.blocks}));const content=pages.length?flattenLessonPages(pages):row.content||[];const item={id:row.lesson_id,title:row.lesson_title,text:row.body,moves:row.pgn,note:row.key_idea,fen:row.starting_fen,content,pages,isPreview:row.is_preview===true};chapters.find(c=>c.position===row.chapter_position)?.lessons.push(item)}const book={id:b.id,title:b.title,author:b.author,language:b.language||'en',description:b.description,category:b.category,categories:b.categories?.length?b.categories:[b.category].filter(Boolean),expectedHours:b.expected_hours==null?null:Number(b.expected_hours),editionGroup:b.edition_group||null,badge:b.badge||null,level:b.level,price:Number(b.price),was:b.list_price==null?null:Number(b.list_price),cover:b.cover,coverImage:b.cover_image,coverType:b.cover_media_type||'image',coverDesign:b.cover_design||null,duration:b.duration,rating:b.rating,reviews:b.review_count,objectives:b.objectives||[],chapters:Number(b.chapter_count),owned:b.is_owned,progress:0,status:b.status,lessons:chapters.flatMap(c=>c.lessons),chapterList:chapters.map(c=>({id:c.id,title:c.title,lessons:c.lessons}))};return projectBookForViewer(book,{isAdmin,isCreator:!isAdmin&&Boolean(userId)&&b.created_by===userId})});
 return books.map(book=>({...book,editions:book.editionGroup?books.filter(other=>other.editionGroup===book.editionGroup&&other.id!==book.id).map(other=>({id:other.id,language:other.language,title:other.title,status:other.status})):[]}));
}
function validBookInput(input){return typeof input.title==='string'&&input.title.trim().length>0&&input.title.length<=180}
function validateLessonContent(content){if(!Array.isArray(content))throw new Error('Lesson content must be a list.');if(content.length>200)throw new Error('A lesson cannot contain more than 200 content blocks.');for(const block of content){if(block?.type==='exercise')validateExercise(block.exercise);if(block?.type==='quiz')validateQuizShape(block);if(block?.media!==undefined)block.media=normalizeStepMedia(block.media)}}
async function persistLessonPages(database,lessonId,pages){const ids=pages.map(page=>page.id).filter(Boolean),{rows:removed}=await database.query('SELECT id FROM lesson_pages WHERE lesson_id=$1 AND NOT(id=ANY($2::uuid[]))',[lessonId,ids]),removedIds=removed.map(page=>page.id);if(removedIds.length)await database.query('UPDATE lesson_progress SET page_id=NULL,page_index=0 WHERE page_id=ANY($1::uuid[])',[removedIds]);await database.query('DELETE FROM lesson_pages WHERE lesson_id=$1 AND NOT(id=ANY($2::uuid[]))',[lessonId,ids]);await database.query('UPDATE lesson_pages SET position=position+200 WHERE lesson_id=$1',[lessonId]);for(const page of pages){const pageId=page.id||randomUUID(),{rowCount}=await database.query('INSERT INTO lesson_pages(id,lesson_id,title,position,schema_version,blocks) VALUES($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,position=EXCLUDED.position,schema_version=EXCLUDED.schema_version,blocks=EXCLUDED.blocks,updated_at=NOW() WHERE lesson_pages.lesson_id=EXCLUDED.lesson_id',[pageId,lessonId,page.title,page.position,page.schemaVersion,JSON.stringify(page.blocks)]);if(!rowCount)throw new Error('A lesson page ID is already used by another lesson.')}}
/** Parse and validate a template book file into what the importer inserts. Returns the plan or { error, problems }. */
function planImportedBook(source,label=''){
 const parsed=parseBookText(source);
 if(parsed.errors.length)return{error:`${label}The book was not created: ${parsed.errors.length} problem${parsed.errors.length===1?'':'s'} need fixing in the text.`,problems:parsed.errors.slice(0,200)};
 try{
  if(parsed.book.title.length>180)throw new Error('The book title must be at most 180 characters.');
  const objectives=normalizeObjectives(parsed.book.objectives.slice(0,20));
  const categories=normalizeCategories(parsed.book.categories||[parsed.book.category]);
  const hours=normalizeHours(parsed.book.expectedHours);
  const chapters=parsed.chapters.map(chapter=>{if(chapter.title.length>180)throw new Error(`Chapter title “${chapter.title.slice(0,40)}…” is longer than 180 characters.`);return{title:chapter.title,lessons:chapter.lessons.map(lesson=>{if(lesson.title.length>180)throw new Error(`Lesson title “${lesson.title.slice(0,40)}…” is longer than 180 characters.`);const pages=normalizeLessonPages({pages:pagesFromSteps(lesson.steps)}),content=flattenLessonPages(pages);validateLessonContent(content);return{title:lesson.title,intro:lesson.intro,pages,content}})}});
  return{book:parsed.book,objectives,categories:categories.length?categories:['Openings'],hours,chapters,stats:parsed.stats};
 }catch(error){return{error:`${label}${error.message}`}}
}
async function insertImportedChapters(client,bookId,chapters){
 for(const [c,chapter] of chapters.entries()){
  const {rows:[chapterRow]}=await client.query('INSERT INTO chapters(book_id,title,position) VALUES($1,$2,$3) RETURNING id',[bookId,chapter.title,c]);
  for(const [l,lesson] of chapter.lessons.entries()){
   const {rows:[lessonRow]}=await client.query("INSERT INTO lessons (chapter_id,title,body,pgn,starting_fen,key_idea,content,position) VALUES ($1,$2,$3,'',NULL,'',$4::jsonb,$5) RETURNING id",[chapterRow.id,lesson.title,lesson.intro||'',JSON.stringify(lesson.content),l]);
   await persistLessonPages(client,lessonRow.id,lesson.pages);
  }
 }
}
async function api(req,res,url){
 try{
  if(await handleFeatureRoute(req,res,url,{pool,send,body,currentUser,requireUser,requireAdmin,issueSession,scrypt,userCartKey}))return;
  if(await handleBotRoute(req,res,url,{pool,send,body,requireUser,requireAdmin}))return;
  if(req.method==='GET'&&url.pathname==='/api/settings'){const {rows}=await pool.query("SELECT key,value FROM app_settings WHERE key IN ('hero_image','brand','home','support','appearance','footer','currency','pages')");const stored=Object.fromEntries(rows.map(row=>[row.key,row.value]));let home=DEFAULT_HOME;try{if(stored.home)home=normalizeHome(stored.home)}catch{}let support=normalizeSupport({});try{support=normalizeSupport(stored.support||{})}catch{}let appearance=normalizeAppearance({});try{appearance=normalizeAppearance(stored.appearance||{})}catch{}let footer=normalizeFooter(undefined);try{footer=normalizeFooter(stored.footer)}catch{}let currency=normalizeCurrency(null);try{currency=normalizeCurrency(stored.currency)}catch{}let pages={};try{pages=normalizePages(stored.pages)}catch{}return send(res,200,{heroImage:stored.hero_image?.url||'',brand:stored.brand?normalizeBrand(stored.brand):DEFAULT_BRAND,home,support,appearance,footer,currency,pages,googleAuth:googleEnabled()})}
  if(req.method==='GET'&&url.pathname==='/api/categories'){const {rows}=await pool.query('SELECT name FROM course_categories UNION SELECT DISTINCT category AS name FROM books WHERE category <> \'\' UNION SELECT DISTINCT unnest(categories) AS name FROM books ORDER BY name');return send(res,200,rows.map(row=>row.name))}
  if(req.method==='POST'&&url.pathname==='/api/categories'){if(!await requireCourseManager(req,res))return;const data=await body(req),name=String(data.name||'').trim();if(!name||name.length>80)return send(res,400,{error:'Category name is required (max 80 characters).'});const {rows}=await pool.query('INSERT INTO course_categories(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING name',[name]);return send(res,201,{name:rows[0].name})}
  if(req.method==='PUT'&&url.pathname==='/api/settings'){if(!await requireAdmin(req,res))return;const data=await body(req);if(data.heroImage!==undefined&&(typeof data.heroImage!=='string'||data.heroImage.length>2000))return send(res,400,{error:'Hero image URL must be text up to 2000 characters.'});let brand;if(data.brand!==undefined){try{brand=normalizeBrand(data.brand)}catch(error){return send(res,400,{error:error.message})}}let home;if(data.home!==undefined){try{home=normalizeHome(data.home)}catch(error){return send(res,400,{error:error.message})}}let support;if(data.support!==undefined){try{support=normalizeSupport(data.support)}catch(error){return send(res,400,{error:error.message})}}let appearance,footer,currency,pages;try{if(data.pages!==undefined)pages=normalizePages(data.pages);if(data.appearance!==undefined)appearance=normalizeAppearance(data.appearance);if(data.footer!==undefined)footer=normalizeFooter(data.footer??{});if(data.currency!==undefined)currency=normalizeCurrency(data.currency)}catch(error){return send(res,400,{error:error.message})}const {rows}=await pool.query("SELECT key,value FROM app_settings WHERE key IN ('hero_image','brand','home')");const previous=Object.fromEntries(rows.map(row=>[row.key,row.value]));const heroImage=data.heroImage===undefined?previous.hero_image?.url||'':data.heroImage.trim(),nextBrand=brand|| (previous.brand?normalizeBrand(previous.brand):DEFAULT_BRAND),client=await pool.connect();try{await client.query('BEGIN');if(data.heroImage!==undefined)await client.query("INSERT INTO app_settings(key,value) VALUES ('hero_image',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify({url:heroImage})]);if(brand)await client.query("INSERT INTO app_settings(key,value) VALUES ('brand',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify(brand)]);if(home)await client.query("INSERT INTO app_settings(key,value) VALUES ('home',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",[JSON.stringify(home)]);if(support)await client.query("INSERT INTO app_settings(key,value) VALUES ('support',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",[JSON.stringify(support)]);for(const [key,value] of [['appearance',appearance],['footer',footer],['currency',currency],['pages',pages]])if(value)await client.query("INSERT INTO app_settings(key,value) VALUES ($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",[key,JSON.stringify(value)]);await client.query('COMMIT');let nextHome=home||DEFAULT_HOME;if(!home&&previous.home){try{nextHome=normalizeHome(previous.home)}catch{}}return send(res,200,{heroImage,brand:nextBrand,home:nextHome,...(support?{support}:{}),...(appearance?{appearance}:{}),...(footer?{footer}:{}),...(currency?{currency}:{}),...(pages?{pages}:{})})}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}}
  if(req.method==='GET'&&url.pathname==='/api/admin/users'){if(!await requireAdmin(req,res))return;const {rows}=await pool.query('SELECT id,display_name AS name,email,role,created_at AS "createdAt" FROM users ORDER BY created_at DESC');return send(res,200,rows)}
  const adminUserMatch=url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
  if(req.method==='PATCH'&&adminUserMatch){if(!await requireAdmin(req,res))return;const data=await body(req);if(!['student','admin'].includes(data.role))return send(res,400,{error:'Invalid role.'});const result=await pool.query('UPDATE users SET role=$1 WHERE id=$2 RETURNING id,display_name AS name,email,role,created_at AS "createdAt"',[data.role,adminUserMatch[1]]);return result.rowCount?send(res,200,result.rows[0]):send(res,404,{error:'User not found.'})}
  if(req.method==='GET'&&url.pathname==='/api/line-folders'){const user=await requireUser(req,res);if(!user)return;const {rows}=await pool.query(`SELECT f.id,f.name,f.created_at AS "createdAt",COALESCE(json_agg(json_build_object('id',l.id,'title',l.title,'pgn',l.pgn,'userColor',l.user_color,'reviewCount',l.review_count,'lastReviewedAt',l.last_reviewed_at,'nextReviewAt',l.next_review_at) ORDER BY l.created_at) FILTER(WHERE l.id IS NOT NULL),'[]') AS lines FROM line_folders f LEFT JOIN study_lines l ON l.folder_id=f.id WHERE f.user_id=$1 GROUP BY f.id ORDER BY f.created_at DESC`,[user.id]);return send(res,200,rows)}
  if(req.method==='POST'&&url.pathname==='/api/line-folders'){const user=await requireUser(req,res);if(!user)return;const data=await body(req);const name=String(data.name||'').trim();if(!name||name.length>100)return send(res,400,{error:'Folder name is required (max 100 characters).'});const {rows}=await pool.query('INSERT INTO line_folders(user_id,name) VALUES($1,$2) RETURNING id,name,created_at AS "createdAt"',[user.id,name]);return send(res,201,{...rows[0],lines:[]})}
  const lineFolderMatch=url.pathname.match(/^\/api\/line-folders\/([^/]+)$/);
  if(req.method==='DELETE'&&lineFolderMatch){const user=await requireUser(req,res);if(!user)return;const result=await pool.query('DELETE FROM line_folders WHERE id=$1 AND user_id=$2',[lineFolderMatch[1],user.id]);return result.rowCount?send(res,200,{ok:true}):send(res,404,{error:'Folder not found.'})}
  const folderLinesMatch=url.pathname.match(/^\/api\/line-folders\/([^/]+)\/lines$/);
  if(req.method==='POST'&&folderLinesMatch){const user=await requireUser(req,res);if(!user)return;const data=await body(req);const title=String(data.title||'').trim(),pgn=String(data.pgn||'').trim(),userColor=data.userColor==='b'?'b':'w';if(!title||title.length>180)return send(res,400,{error:'Line title is required (max 180 characters).'});if(!pgn||pgn.length>20000)return send(res,400,{error:'Enter a valid chess line.'});const valid=await pool.query('SELECT id FROM line_folders WHERE id=$1 AND user_id=$2',[folderLinesMatch[1],user.id]);if(!valid.rowCount)return send(res,404,{error:'Folder not found.'});const {rows}=await pool.query('INSERT INTO study_lines(user_id,folder_id,title,pgn,user_color) VALUES($1,$2,$3,$4,$5) RETURNING id,title,pgn,user_color AS "userColor",review_count AS "reviewCount",last_reviewed_at AS "lastReviewedAt",next_review_at AS "nextReviewAt"',[user.id,folderLinesMatch[1],title,pgn,userColor]);return send(res,201,rows[0])}
  const studyLineMatch=url.pathname.match(/^\/api\/study-lines\/([^/]+)$/);
  if(req.method==='DELETE'&&studyLineMatch){const user=await requireUser(req,res);if(!user)return;const result=await pool.query('DELETE FROM study_lines WHERE id=$1 AND user_id=$2',[studyLineMatch[1],user.id]);return result.rowCount?send(res,200,{ok:true}):send(res,404,{error:'Line not found.'})}
  const lineReviewMatch=url.pathname.match(/^\/api\/study-lines\/([^/]+)\/review$/);
  if(req.method==='POST'&&lineReviewMatch){const user=await requireUser(req,res);if(!user)return;const {rows}=await pool.query(`UPDATE study_lines SET review_count=review_count+1,last_reviewed_at=NOW(),next_review_at=NOW()+INTERVAL '1 day' WHERE id=$1 AND user_id=$2 RETURNING id,review_count AS "reviewCount",last_reviewed_at AS "lastReviewedAt",next_review_at AS "nextReviewAt"`,[lineReviewMatch[1],user.id]);return rows.length?send(res,200,rows[0]):send(res,404,{error:'Line not found.'})}
  if(req.method==='POST'&&url.pathname==='/api/auth/signup'){
   const data=await body(req);const name=String(data.name||'').trim();const email=String(data.email||'').trim().toLowerCase();const password=String(data.password||'');if(name.length<2||name.length>100)return send(res,400,{error:'Name must be between 2 and 100 characters.'});if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return send(res,400,{error:'Enter a valid email address.'});if(password.length<8||password.length>200)return send(res,400,{error:'Password must be at least 8 characters.'});const taken=await pool.query('SELECT 1 FROM users WHERE LOWER(email)=$1',[email]);if(taken.rowCount)return send(res,409,{error:'An account with this email already exists. Sign in instead.'});const salt=randomBytes(16).toString('hex');const hash=(await scrypt(password,salt,64)).toString('hex');const {rows}=await pool.query('INSERT INTO users (display_name,email,password_salt,password_hash) VALUES ($1,$2,$3,$4) RETURNING id,display_name AS name,email,role,avatar',[name,email,salt,hash]);await issueSession(rows[0].id,res);await track(pool,'signup_complete',{userId:rows[0].id,clientId:data.clientId});return send(res,201,{user:rows[0]})
  }
  if(req.method==='POST'&&url.pathname==='/api/auth/signin'){
   const data=await body(req);const email=String(data.email||'').trim().toLowerCase(),password=String(data.password||'');if(password.length>200)return send(res,401,{error:'Email or password is incorrect.'});const {rows}=await pool.query('SELECT id,display_name AS name,email,role,avatar,password_salt,password_hash FROM users WHERE LOWER(email)=$1',[email]);if(!rows.length)return send(res,401,{error:'Email or password is incorrect.'});const candidate=Buffer.from(await scrypt(password,rows[0].password_salt,64));const stored=Buffer.from(rows[0].password_hash,'hex');if(candidate.length!==stored.length||!timingSafeEqual(candidate,stored))return send(res,401,{error:'Email or password is incorrect.'});const user={id:rows[0].id,name:rows[0].name,email:rows[0].email,role:rows[0].role,avatar:rows[0].avatar};await issueSession(user.id,res);await track(pool,'signin_complete',{userId:user.id,clientId:data.clientId});return send(res,200,{user})
  }
  if(req.method==='GET'&&url.pathname==='/api/auth/me'){const user=await currentUser(req);return user?send(res,200,{user}):send(res,401,{error:'Sign in required.'})}
  if(req.method==='POST'&&url.pathname==='/api/auth/signout'){const token=sessionToken(req);if(token)await pool.query('DELETE FROM user_sessions WHERE token_hash=$1',[digestToken(token)]);return send(res,200,{ok:true},{'set-cookie':'cbp_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'})}
  if(req.method==='GET'&&url.pathname==='/api/health'){await pool.query('SELECT 1');return send(res,200,{ok:true,database:'connected'})}
  if(req.method==='GET'&&url.pathname==='/api/books'){const user=await currentUser(req);return send(res,200,await booksList(url.searchParams.get('includeDrafts')==='1'&&canIncludeCourseDrafts(user),url.searchParams.get('clientId')||'',user?.id||null,user?.role==='admin'))}
  const enrollmentMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/enroll$/);
  if(req.method==='POST'&&enrollmentMatch){const user=await requireUser(req,res);if(!user)return;const {rows}=await pool.query(`SELECT b.id,b.price,EXISTS(SELECT 1 FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=b.id) AS has_content FROM books b WHERE b.id=$1 AND b.status='published'`,[enrollmentMatch[1]]);if(!rows.length)return send(res,404,{error:'Course not found.'});if(Number(rows[0].price)>0)return send(res,409,{error:'This course requires purchase before enrollment.'});if(!rows[0].has_content)return send(res,409,{error:'This course is still being prepared.'});await pool.query('INSERT INTO course_enrollments(user_id,book_id) VALUES($1,$2) ON CONFLICT(user_id,book_id) DO NOTHING',[user.id,rows[0].id]);await track(pool,'enroll',{userId:user.id,clientId:url.searchParams.get('clientId')||'',bookId:rows[0].id});await pool.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=$2',[userCartKey(user,url.searchParams.get('clientId')||''),rows[0].id]);return send(res,200,{ok:true,bookId:rows[0].id,enrolled:true})}
  if(url.pathname==='/api/progress'&&req.method==='GET'){const user=await requireUser(req,res);if(!user)return;const {rows}=await pool.query(`SELECT cp.book_id AS "bookId",cp.lesson_index AS "lessonIndex",CASE WHEN totals.lesson_count=0 THEN 0 ELSE ROUND((COALESCE(done.completed_count,0)::numeric/totals.lesson_count)*100)::int END AS progress,cp.updated_at AS "lastOpenedAt",cp.last_lesson_id AS "lessonId",cp.last_page_index AS "pageIndex",COALESCE(done.completed_ids,ARRAY[]::uuid[]) AS "completedLessonIds",COALESCE(done.page_indices,'{}'::jsonb) AS "lessonPages",COALESCE(done.page_ids,'{}'::jsonb) AS "lessonPageIds",COALESCE(done.exercise_ids,'{}'::jsonb) AS "lessonExercises" FROM course_progress cp CROSS JOIN LATERAL(SELECT COUNT(l.id)::int AS lesson_count FROM chapters c LEFT JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=cp.book_id) totals LEFT JOIN LATERAL(SELECT COUNT(*) FILTER(WHERE completed_at IS NOT NULL)::int AS completed_count,array_agg(lesson_id) FILTER(WHERE completed_at IS NOT NULL) AS completed_ids,jsonb_object_agg(lesson_id::text,page_index) AS page_indices,jsonb_object_agg(lesson_id::text,page_id) AS page_ids,jsonb_object_agg(lesson_id::text,completed_exercises) AS exercise_ids FROM lesson_progress WHERE user_id=cp.user_id AND book_id=cp.book_id) done ON TRUE WHERE cp.user_id=$1`,[user.id]);return send(res,200,Object.fromEntries(rows.map(row=>[row.bookId,row]))) }
  const progressMatch=url.pathname.match(/^\/api\/progress\/([^/]+)$/);
  if(progressMatch&&req.method==='PUT'){
   const user=await requireUser(req,res);if(!user)return;const data=await body(req),lessonIndex=Number(data.lessonIndex),pageIndex=Number(data.pageIndex??0),completed=data.completed??false;
   if(!Number.isInteger(lessonIndex)||lessonIndex<0)return send(res,400,{error:'Lesson index must be a non-negative integer.'});
   if(!Number.isInteger(pageIndex)||pageIndex<0)return send(res,400,{error:'Page index must be a non-negative integer.'});
   if(typeof completed!=='boolean')return send(res,400,{error:'Lesson completion must be true or false.'});
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
   const {rows:lessons}=await client.query(`SELECT l.id,l.content,ARRAY(SELECT p.id FROM lesson_pages p WHERE p.lesson_id=l.id ORDER BY p.position) AS page_ids,CASE WHEN EXISTS(SELECT 1 FROM lesson_pages p WHERE p.lesson_id=l.id) THEN (SELECT COUNT(*)::int FROM lesson_pages p WHERE p.lesson_id=l.id) WHEN jsonb_typeof(l.content)='array' THEN GREATEST(1,jsonb_array_length(l.content)) ELSE 1 END AS page_count FROM books b JOIN chapters c ON c.book_id=b.id JOIN lessons l ON l.chapter_id=c.id WHERE b.id=$1 AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND p.user_id=$2) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND e.user_id=$2)) ORDER BY c.position,l.position`,[progressMatch[1],user.id]);
    if(!lessons.length){await client.query('ROLLBACK');return send(res,403,{error:'Only enrolled courses with lessons can save study progress.'})}
    const resolvedIndex=data.lessonId?lessons.findIndex(item=>item.id===data.lessonId):lessonIndex;
    if(resolvedIndex<0||resolvedIndex>=lessons.length){await client.query('ROLLBACK');return send(res,403,{error:'That lesson is not part of an enrolled course.'})}
    if(data.lessonId&&resolvedIndex!==lessonIndex){await client.query('ROLLBACK');return send(res,400,{error:'Lesson index does not match course order.'})}
    const target=lessons[resolvedIndex];
    if(pageIndex>=target.page_count){await client.query('ROLLBACK');return send(res,400,{error:'Page index is outside this lesson.'})}
    if(data.pageId!==undefined&&data.pageId!==null&&(typeof data.pageId!=='string'||!(target.page_ids||[]).includes(data.pageId))){await client.query('ROLLBACK');return send(res,400,{error:'That page is not part of this lesson.'})}
    const pageId=data.pageId||null;let exerciseId=null;
    const {rows:[before]}=await client.query('SELECT progress FROM course_progress WHERE user_id=$1 AND book_id=$2',[user.id,progressMatch[1]]);
    if(data.exerciseCompleted!==undefined&&typeof data.exerciseCompleted!=='boolean'){await client.query('ROLLBACK');return send(res,400,{error:'Exercise completion must be true or false.'})}
    if(data.exerciseCompleted===true){
     if(typeof data.exerciseId!=='string'||!data.exerciseId.trim()){await client.query('ROLLBACK');return send(res,400,{error:'A lesson exercise is required.'})}
     const block=(Array.isArray(target.content)?target.content:[]).find(item=>item?.id===data.exerciseId&&(item?.type==='exercise'||item?.type==='quiz'||(item?.type==='position'&&item?.expectedMove)));
     if(!block){await client.query('ROLLBACK');return send(res,400,{error:'That exercise is not part of this lesson.'})}
     exerciseId=data.exerciseId;
    }
    await client.query(`INSERT INTO lesson_progress(user_id,book_id,lesson_id,page_index,page_id,completed_exercises,completed_at,last_opened_at) VALUES($1,$2,$3,$4,$7::uuid,CASE WHEN $6::text IS NULL THEN '[]'::jsonb ELSE jsonb_build_array($6::text) END,CASE WHEN $5::boolean THEN NOW() ELSE NULL END,NOW()) ON CONFLICT(user_id,lesson_id) DO UPDATE SET page_index=EXCLUDED.page_index,page_id=CASE WHEN $7::uuid IS NULL THEN lesson_progress.page_id ELSE EXCLUDED.page_id END,last_opened_at=NOW(),completed_at=CASE WHEN $5::boolean THEN COALESCE(lesson_progress.completed_at,NOW()) ELSE lesson_progress.completed_at END,completed_exercises=CASE WHEN $6::text IS NULL OR lesson_progress.completed_exercises ? $6::text THEN lesson_progress.completed_exercises ELSE lesson_progress.completed_exercises || jsonb_build_array($6::text) END`,[user.id,progressMatch[1],target.id,pageIndex,completed,exerciseId,pageId]);
    const {rows:[summary]}=await client.query(`SELECT COUNT(*) FILTER(WHERE completed_at IS NOT NULL)::int AS completed_count,COALESCE(array_agg(lesson_id) FILTER(WHERE completed_at IS NOT NULL),ARRAY[]::uuid[]) AS completed_ids,COALESCE(jsonb_object_agg(lesson_id::text,page_index),'{}'::jsonb) AS page_indices,COALESCE(jsonb_object_agg(lesson_id::text,page_id),'{}'::jsonb) AS page_ids,COALESCE(jsonb_object_agg(lesson_id::text,completed_exercises),'{}'::jsonb) AS exercise_ids FROM lesson_progress WHERE user_id=$1 AND book_id=$2`,[user.id,progressMatch[1]]);
    const progress=Math.round(summary.completed_count/lessons.length*100);
    const {rows:[saved]}=await client.query(`INSERT INTO course_progress(user_id,book_id,lesson_index,progress,updated_at,last_lesson_id,last_page_index) VALUES($1,$2,$3,$4,NOW(),$5,$6) ON CONFLICT(user_id,book_id) DO UPDATE SET lesson_index=EXCLUDED.lesson_index,progress=EXCLUDED.progress,updated_at=NOW(),last_lesson_id=EXCLUDED.last_lesson_id,last_page_index=EXCLUDED.last_page_index RETURNING lesson_index AS "lessonIndex",progress,updated_at AS "lastOpenedAt",last_lesson_id AS "lessonId",last_page_index AS "pageIndex"`,[user.id,progressMatch[1],resolvedIndex,progress,target.id,pageIndex]);
    const badge=await awardBadgeIfEarned(client,user.id,progressMatch[1]);
    await client.query('COMMIT');
    if(completed)await track(pool,'lesson_complete',{userId:user.id,bookId:progressMatch[1],lessonId:target.id});
    if(progress===100&&(before?.progress??0)<100)await track(pool,'course_complete',{userId:user.id,bookId:progressMatch[1]});
    if(badge)await track(pool,'badge_earned',{userId:user.id,bookId:progressMatch[1]});
    return send(res,200,{...saved,badge,completedLessonIds:summary.completed_ids,lessonPages:summary.page_indices,lessonPageIds:summary.page_ids,lessonExercises:summary.exercise_ids});
   }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  if(url.pathname==='/api/cart'&&req.method==='GET'){const user=await currentUser(req),clientId=url.searchParams.get('clientId')||'';if(clientId.length<8||clientId.length>100)return send(res,400,{error:'A valid cart session is required.'});if(user)await mergeGuestCart(user,clientId);const key=userCartKey(user,clientId);await pool.query('DELETE FROM cart_items ci USING purchases p WHERE ci.client_key=$1 AND p.book_id=ci.book_id AND ((p.user_id IS NOT NULL AND p.user_id=$2) OR p.client_key=$3)',[key,user?.id||null,clientId]);if(user)await pool.query('DELETE FROM cart_items ci USING course_enrollments e WHERE ci.client_key=$1 AND e.user_id=$2 AND e.book_id=ci.book_id',[key,user.id]);const {rows}=await pool.query('SELECT book_id AS id FROM cart_items WHERE client_key=$1 ORDER BY created_at',[key]);return send(res,200,rows.map(row=>row.id)) }
  if(url.pathname==='/api/cart'&&req.method==='POST'){const user=await currentUser(req),data=await body(req),clientId=String(data.clientId||''),bookId=String(data.bookId||'');if(clientId.length<8||clientId.length>100)return send(res,400,{error:'A valid cart session is required.'});if(user)await mergeGuestCart(user,clientId);const book=await pool.query(`SELECT id FROM books WHERE id=$1 AND price>0 AND status='published' AND EXISTS(SELECT 1 FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=books.id) AND NOT EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=books.id OR f.edition_group=books.edition_group) AND (($2::uuid IS NOT NULL AND p.user_id=$2) OR ($2::uuid IS NULL AND p.client_key=$3))) AND NOT EXISTS(SELECT 1 FROM course_enrollments e WHERE $2::uuid IS NOT NULL AND e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=books.id OR f.edition_group=books.edition_group))`,[bookId,user?.id||null,clientId]);if(!book.rowCount)return send(res,409,{error:'This paid course is unavailable, incomplete, already owned, or free to enroll in.'});const key=userCartKey(user,clientId);await pool.query('INSERT INTO cart_items(user_id,client_key,book_id) VALUES($1,$2,$3) ON CONFLICT(client_key,book_id) DO NOTHING',[user?.id||null,key,bookId]);return send(res,200,{ok:true,items:await readCart(key)}) }
  const cartItemMatch=url.pathname.match(/^\/api\/cart\/([^/]+)$/);
  if(cartItemMatch&&req.method==='DELETE'){const user=await currentUser(req),clientId=url.searchParams.get('clientId')||'';if(clientId.length<8||clientId.length>100)return send(res,400,{error:'A valid cart session is required.'});if(user)await mergeGuestCart(user,clientId);const key=userCartKey(user,clientId);await pool.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=$2',[key,cartItemMatch[1]]);return send(res,200,{ok:true,items:await readCart(key)})}
  if(url.pathname==='/api/cart'&&req.method==='DELETE'){const user=await currentUser(req),clientId=url.searchParams.get('clientId')||'';if(clientId.length<8||clientId.length>100)return send(res,400,{error:'A valid cart session is required.'});if(user)await mergeGuestCart(user,clientId);await pool.query('DELETE FROM cart_items WHERE client_key=$1',[userCartKey(user,clientId)]);return send(res,200,{ok:true,items:[]})}
  if(req.method==='POST'&&url.pathname==='/api/books/import'){
   // Text book import: the server re-parses each source with the same parser the preview used,
   // and creates the whole book in one transaction — or nothing at all. An optional second file
   // in the other language becomes a linked edition of the same course.
   const creator=await requireCourseManager(req,res);if(!creator)return;
   const data=await body(req);if(typeof data.text!=='string'||!data.text.trim())return send(res,400,{error:'Upload the book text first.'});
   const sources=[data.text];if(typeof data.secondText==='string'&&data.secondText.trim())sources.push(data.secondText);
   const plans=[];
   for(const [index,source] of sources.entries()){
    const planned=planImportedBook(source,sources.length>1?(index?'Second file: ':'First file: '):'');
    if(planned.error)return send(res,400,planned);
    plans.push(planned);
   }
   if(plans.length===2&&plans[0].book.language===plans[1].book.language)return send(res,400,{error:'The two files must be in different languages: set LANGUAGE: English in one and LANGUAGE: Arabic in the other.'});
   const group=plans.length>1?randomUUID():null,ids=[],client=await pool.connect();
   try{
    await client.query('BEGIN');
    for(const plan of plans){
     const book=plan.book,id=`book-${randomUUID()}`;ids.push(id);
     await client.query(`INSERT INTO books (id,title,author,description,category,categories,expected_hours,level,price,cover,duration,objectives,status,language,created_by,edition_group) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'cover-new','New book',$10,'draft',$11,$12,$13)`,[id,book.title.trim(),book.author,book.description,plan.categories[0],plan.categories,plan.hours,book.level,book.price,JSON.stringify(plan.objectives),book.language,creator.id,group]);
     await insertImportedChapters(client,id,plan.chapters);
    }
    await client.query('COMMIT');
    return send(res,201,{id:ids[0],ids,stats:plans[0].stats});
   }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  const editionImportMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/edition\/import$/);
  if(req.method==='POST'&&editionImportMatch){
   // Upload the same course in the other language from a template file. The translation becomes
   // (or replaces the content of) this course's edition in that language; price, cover, level,
   // categories and publishing state are taken from this course.
   const manager=await requireBookManager(req,res,editionImportMatch[1]);if(!manager)return;
   const data=await body(req);if(typeof data.text!=='string'||!data.text.trim())return send(res,400,{error:'Upload the translated book text first.'});
   const plan=planImportedBook(data.text,'');if(plan.error)return send(res,400,plan);
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const {rows:[self]}=await client.query('SELECT * FROM books WHERE id=$1 FOR UPDATE',[editionImportMatch[1]]);
    if(!self){await client.query('ROLLBACK');return send(res,404,{error:'Course not found.'})}
    const language=['en','ar'].includes(data.language)?data.language:plan.book.language;
    if(language===self.language){await client.query('ROLLBACK');const name=language==='ar'?'Arabic':'English',other=language==='ar'?'English':'Arabic';return send(res,400,{error:`This file says LANGUAGE: ${name}, the same language as this course. Set LANGUAGE: ${other} at the top of the translated file.`})}
    const group=self.edition_group||randomUUID();
    if(!self.edition_group)await client.query('UPDATE books SET edition_group=$1 WHERE id=$2',[group,self.id]);
    const {rows:[existing]}=await client.query('SELECT id FROM books WHERE edition_group=$1 AND language=$2 AND id<>$3 FOR UPDATE',[group,language,self.id]);
    let id;
    if(existing){
     id=existing.id;
     await client.query('UPDATE books SET title=$2,author=$3,description=$4,objectives=$5,updated_at=NOW() WHERE id=$1',[id,plan.book.title.trim(),plan.book.author||self.author,plan.book.description,JSON.stringify(plan.objectives)]);
     await client.query('DELETE FROM chapters WHERE book_id=$1',[id]);
    }else{
     id=`book-${randomUUID()}`;
     await client.query(`INSERT INTO books (id,title,author,description,category,categories,expected_hours,level,price,list_price,cover,cover_image,cover_media_type,duration,objectives,status,language,created_by,edition_group)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,[id,plan.book.title.trim(),plan.book.author||self.author,plan.book.description,self.category,self.categories,self.expected_hours,self.level,self.price,self.list_price,self.cover,self.cover_image,self.cover_media_type,self.duration,JSON.stringify(plan.objectives),self.status==='archived'?'draft':self.status,language,self.created_by,group]);
    }
    await insertImportedChapters(client,id,plan.chapters);
    await client.query('COMMIT');
    return send(res,existing?200:201,{ok:true,id,replaced:Boolean(existing),stats:plan.stats});
   }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  const editionMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/edition$/);
  if(req.method==='PUT'&&editionMatch){
   // Link this course with its translation (or unlink it with otherId: null).
   if(!await requireBookManager(req,res,editionMatch[1]))return;
   const data=await body(req),client=await pool.connect();
   try{
    await client.query('BEGIN');
    const {rows:[self]}=await client.query('SELECT id,language,edition_group FROM books WHERE id=$1 FOR UPDATE',[editionMatch[1]]);
    if(!self){await client.query('ROLLBACK');return send(res,404,{error:'Course not found.'})}
    if(!data.otherId){
     await client.query('UPDATE books SET edition_group=NULL WHERE id=$1',[self.id]);
     if(self.edition_group)await client.query('UPDATE books SET edition_group=NULL WHERE edition_group=$1 AND (SELECT COUNT(*) FROM books x WHERE x.edition_group=$1)<2',[self.edition_group]);
     await client.query('COMMIT');return send(res,200,{ok:true,editionGroup:null});
    }
    const {rows:[other]}=await client.query('SELECT id,language,edition_group FROM books WHERE id=$1 FOR UPDATE',[String(data.otherId)]);
    if(!other||other.id===self.id){await client.query('ROLLBACK');return send(res,404,{error:'Choose another course to link.'})}
    if(other.language===self.language){await client.query('ROLLBACK');return send(res,400,{error:'Linked editions must be in different languages.'})}
    const group=self.edition_group||other.edition_group||randomUUID();
    const {rows:[clash]}=await client.query('SELECT id FROM books WHERE edition_group=$1 AND language=$2 AND id<>$3',[group,other.language,other.id]);
    if(clash){await client.query('ROLLBACK');return send(res,409,{error:'This course already has an edition in that language.'})}
    await client.query('UPDATE books SET edition_group=$1 WHERE id IN ($2,$3)',[group,self.id,other.id]);
    await client.query('COMMIT');return send(res,200,{ok:true,editionGroup:group});
   }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  if(req.method==='POST'&&url.pathname==='/api/books'){
   const creator=await requireCourseManager(req,res);if(!creator)return;
   const data=await body(req);if(!validBookInput(data))return send(res,400,{error:'A book title is required (max 180 characters).'});
   const status=data.status||'draft';if(!['draft','published'].includes(status))return send(res,400,{error:'New books can be saved as drafts or published.'});if(data.language!==undefined&&!['en','ar'].includes(data.language))return send(res,400,{error:'Course language must be en or ar.'});let objectives,categories,hours;try{objectives=normalizeObjectives(data.objectives||[]);categories=normalizeCategories(data.categories??[data.category||'Openings']);hours=normalizeHours(data.expectedHours)}catch(error){return send(res,400,{error:error.message})}if(!categories.length)categories=['Openings'];
   const id=data.id||`book-${randomUUID()}`;
   const {rows}=await pool.query(`INSERT INTO books (id,title,author,description,category,level,price,list_price,cover,cover_image,cover_media_type,duration,objectives,status,language,created_by,categories,expected_hours)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,[id,data.title.trim(),data.author||'',data.description||'',categories[0],data.level||'Beginner',Math.max(0,Number(data.price)||0),data.was||null,data.cover||'cover-new',data.coverImage||null,data.coverType||'image',data.duration||'New book',JSON.stringify(objectives),status,data.language||'en',creator.id,categories,hours]);
   return send(res,201,{id:rows[0].id});
  }
  const bookMatch=url.pathname.match(/^\/api\/books\/([^/]+)$/);
  if(req.method==='DELETE'&&bookMatch){if(!await requireBookManager(req,res,bookMatch[1]))return;const result=await pool.query("DELETE FROM books WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM order_items WHERE book_id=$1)",[bookMatch[1]]);return result.rowCount?send(res,200,{ok:true}):send(res,409,{error:'Book not found or attached to an order.'})}
  if(req.method==='PATCH'&&bookMatch){
   if(!await requireBookManager(req,res,bookMatch[1]))return;
   const data=await body(req);if(data.title!==undefined&&!validBookInput(data))return send(res,400,{error:'Book title is required.'});if(data.language!==undefined&&!['en','ar'].includes(data.language))return send(res,400,{error:'Course language must be en or ar.'});let objectives;if(data.objectives!==undefined){try{objectives=normalizeObjectives(data.objectives)}catch(error){return send(res,400,{error:error.message})}}
    try{const pricing=normalizePricing(data);if(pricing.price!==undefined)data.price=pricing.price;if(pricing.was!==undefined)data.was=pricing.was}catch(error){return send(res,400,{error:error.message})}
    const allowed={title:'title',author:'author',language:'language',description:'description',level:'level',price:'price',was:'list_price',duration:'duration',rating:'rating',reviews:'review_count',cover:'cover',coverImage:'cover_image',coverType:'cover_media_type',objectives:'objectives'};
    const sets=[],values=[];if(data.category!==undefined&&data.categories===undefined){values.push(data.category);sets.push(`category=$${values.length}`)}for(const [key,col] of Object.entries(allowed))if(data[key]!==undefined){values.push(key==='objectives'?JSON.stringify(objectives):data[key]);sets.push(`${col}=$${values.length}`)}
   if(data.categories!==undefined){let categories;try{categories=normalizeCategories(data.categories)}catch(error){return send(res,400,{error:error.message})}if(!categories.length)return send(res,400,{error:'Choose at least one category.'});values.push(categories);sets.push(`categories=$${values.length}`);values.push(categories[0]);sets.push(`category=$${values.length}`)}
   if(data.expectedHours!==undefined){let hours;try{hours=normalizeHours(data.expectedHours)}catch(error){return send(res,400,{error:error.message})}values.push(hours);sets.push(`expected_hours=$${values.length}`)}
   if(data.badge!==undefined){let badge;try{badge=normalizeBadgeSettings(data.badge)}catch(error){return send(res,400,{error:error.message})}values.push(badge===null?null:JSON.stringify(badge));sets.push(`badge=$${values.length}::jsonb`)}
   if(data.coverDesign!==undefined){let design;try{design=normalizeCoverDesign(data.coverDesign)}catch(error){return send(res,400,{error:error.message})}values.push(design===null?null:JSON.stringify(design));sets.push(`cover_design=$${values.length}::jsonb`)}
   if(data.status!==undefined){if(!['draft','published','archived'].includes(data.status))return send(res,400,{error:'Invalid book status.'});values.push(data.status);sets.push(`status=$${values.length}`)}
   if(!sets.length)return send(res,400,{error:'No supported changes provided.'});
   values.push(bookMatch[1]);const result=await pool.query(`UPDATE books SET ${sets.join(',')},updated_at=NOW() WHERE id=$${values.length} RETURNING id`,values);
   if(!result.rowCount)return send(res,404,{error:'Book not found.'});
   // Language editions are one course: keep what the learner pays for and sees on the shelf identical.
   if(['price','was','level','category','categories','expectedHours','coverImage','coverType','status'].some(key=>data[key]!==undefined))
    await pool.query(`UPDATE books o SET price=b.price,list_price=b.list_price,level=b.level,category=b.category,categories=b.categories,expected_hours=b.expected_hours,cover_image=b.cover_image,cover_media_type=b.cover_media_type,status=CASE WHEN b.status='archived' THEN o.status ELSE b.status END,updated_at=NOW() FROM books b WHERE b.id=$1 AND b.edition_group IS NOT NULL AND o.edition_group=b.edition_group AND o.id<>b.id`,[bookMatch[1]]);
   return send(res,200,{ok:true});
  }
  const chapterOrderMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/order$/);
  const chapterEditMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/([^/]+)$/);
  if(req.method==='PATCH'&&chapterEditMatch){if(!await requireBookManager(req,res,chapterEditMatch[1]))return;const data=await body(req),title=typeof data.title==='string'?data.title.trim():'';if(!title||title.length>180)return send(res,400,{error:'Chapter name is required (max 180 characters).'});const {rows}=await pool.query('UPDATE chapters SET title=$3 WHERE id=$2 AND book_id=$1 RETURNING id,title,position',[chapterEditMatch[1],chapterEditMatch[2],title]);return rows.length?send(res,200,rows[0]):send(res,404,{error:'Chapter not found in this book.'})}
  if(req.method==='DELETE'&&chapterEditMatch){if(!await requireBookManager(req,res,chapterEditMatch[1]))return;const {rows}=await pool.query('DELETE FROM chapters WHERE id=$2 AND book_id=$1 RETURNING id',[chapterEditMatch[1],chapterEditMatch[2]]);return rows.length?send(res,200,{ok:true,id:rows[0].id}):send(res,404,{error:'Chapter not found in this book.'})}
  if(req.method==='PATCH'&&chapterOrderMatch){
   if(!await requireBookManager(req,res,chapterOrderMatch[1]))return;const data=await body(req);const client=await pool.connect();
   try{await client.query('BEGIN');const {rows}=await client.query('SELECT id FROM chapters WHERE book_id=$1 ORDER BY position FOR UPDATE',[chapterOrderMatch[1]]);const ids=rows.map(row=>row.id);if(!isExactReorder(ids,data.ids)){await client.query('ROLLBACK');return send(res,400,{error:'Provide each chapter ID exactly once to reorder this course.'})}if(ids.length){const {rows:[maximum]}=await client.query('SELECT COALESCE(MAX(position),-1)+1 AS offset FROM chapters WHERE book_id=$1',[chapterOrderMatch[1]]);await client.query('UPDATE chapters SET position=position+$2 WHERE book_id=$1',[chapterOrderMatch[1],maximum.offset]);await client.query('UPDATE chapters item SET position=ordered.ordinality-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(id,ordinality) WHERE item.id=ordered.id AND item.book_id=$1',[chapterOrderMatch[1],data.ids])}await client.query('COMMIT');return send(res,200,{ok:true})}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  const lessonOrderMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/([^/]+)\/lessons\/order$/);
  if(req.method==='PATCH'&&lessonOrderMatch){
   if(!await requireBookManager(req,res,lessonOrderMatch[1]))return;const data=await body(req);const client=await pool.connect();
   try{await client.query('BEGIN');const {rows}=await client.query('SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 AND c.id=$2 ORDER BY l.position FOR UPDATE OF l',[lessonOrderMatch[1],lessonOrderMatch[2]]);const ids=rows.map(row=>row.id);if(!isExactReorder(ids,data.ids)){await client.query('ROLLBACK');return send(res,400,{error:'Provide each lesson ID exactly once to reorder this chapter.'})}if(ids.length){const {rows:[maximum]}=await client.query('SELECT COALESCE(MAX(position),-1)+1 AS offset FROM lessons WHERE chapter_id=$1',[lessonOrderMatch[2]]);await client.query('UPDATE lessons SET position=position+$2 WHERE chapter_id=$1',[lessonOrderMatch[2],maximum.offset]);await client.query('UPDATE lessons item SET position=ordered.ordinality-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(id,ordinality) WHERE item.id=ordered.id AND item.chapter_id=$1',[lessonOrderMatch[2],data.ids])}await client.query('COMMIT');return send(res,200,{ok:true})}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
  }
  const chapterMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/chapters$/);
  if(req.method==='POST'&&chapterMatch){if(!await requireBookManager(req,res,chapterMatch[1]))return;const data=await body(req);const title=String(data.title||'').trim();if(!title||title.length>180)return send(res,400,{error:'Chapter name is required (max 180 characters).'});const book=await pool.query('SELECT id FROM books WHERE id=$1',[chapterMatch[1]]);if(!book.rowCount)return send(res,404,{error:'Book not found.'});const position=await pool.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM chapters WHERE book_id=$1',[chapterMatch[1]]);const {rows}=await pool.query('INSERT INTO chapters(book_id,title,position) VALUES($1,$2,$3) RETURNING id,title,position',[chapterMatch[1],title,position.rows[0].n]);return send(res,201,rows[0])}
  const lessonMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/lessons$/);
  const lessonEditMatch=url.pathname.match(/^\/api\/books\/([^/]+)\/lessons\/([^/]+)$/);
  if(req.method==='DELETE'&&lessonEditMatch){if(!await requireBookManager(req,res,lessonEditMatch[1]))return;const {rows}=await pool.query('DELETE FROM lessons WHERE id=$2 AND chapter_id IN (SELECT id FROM chapters WHERE book_id=$1) RETURNING id',[lessonEditMatch[1],lessonEditMatch[2]]);return rows.length?send(res,200,{ok:true,id:rows[0].id}):send(res,404,{error:'Lesson not found in this book.'})}
  if(req.method==='PATCH'&&lessonEditMatch){if(!await requireBookManager(req,res,lessonEditMatch[1]))return;const data=await body(req);if(!validBookInput({title:data.title}))return send(res,400,{error:'Lesson title is required.'});let pages,content;try{pages=normalizeLessonPages(data);content=flattenLessonPages(pages);validateLessonContent(content)}catch(error){return send(res,400,{error:error.message})}const client=await pool.connect();try{await client.query('BEGIN');const {rows}=await client.query(`UPDATE lessons SET title=$3,body=$4,pgn=$5,starting_fen=$6,key_idea=$7,content=$8::jsonb,is_preview=COALESCE($9,is_preview) WHERE id=$2 AND chapter_id IN (SELECT id FROM chapters WHERE book_id=$1) RETURNING id`,[lessonEditMatch[1],lessonEditMatch[2],data.title.trim(),data.text||'',data.pgn||'',data.fen||null,data.note||'',JSON.stringify(content),typeof data.preview==='boolean'?data.preview:null]);if(!rows.length){await client.query('ROLLBACK');return send(res,404,{error:'Lesson not found in this book.'})}await persistLessonPages(client,rows[0].id,pages);await client.query('COMMIT');return send(res,200,{id:rows[0].id})}catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}}
  if(req.method==='POST'&&lessonMatch){
   if(!await requireBookManager(req,res,lessonMatch[1]))return;
     const data=await body(req);if(!validBookInput({title:data.title}))return send(res,400,{error:'Lesson title is required.'});let pages,content;try{pages=normalizeLessonPages(data);content=flattenLessonPages(pages);validateLessonContent(content)}catch(error){return send(res,400,{error:error.message})}
   const client=await pool.connect();try{await client.query('BEGIN');const bookResult=await client.query('SELECT id FROM books WHERE id=$1',[lessonMatch[1]]);if(!bookResult.rowCount){await client.query('ROLLBACK');return send(res,404,{error:'Book not found.'})}
    const chapterTitle=typeof data.chapterTitle==='string'&&data.chapterTitle.trim()?data.chapterTitle.trim():'Chapter 1';
    let chapter=data.chapterId?await client.query('SELECT id FROM chapters WHERE book_id=$1 AND id=$2',[lessonMatch[1],data.chapterId]):await client.query('SELECT id FROM chapters WHERE book_id=$1 AND title=$2',[lessonMatch[1],chapterTitle]);
    if(!chapter.rowCount){const pos=await client.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM chapters WHERE book_id=$1',[lessonMatch[1]]);chapter=await client.query('INSERT INTO chapters (book_id,title,position) VALUES ($1,$2,$3) RETURNING id',[lessonMatch[1],chapterTitle,pos.rows[0].n])}
    const pos=await client.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM lessons WHERE chapter_id=$1',[chapter.rows[0].id]);
    const lesson=await client.query('INSERT INTO lessons (chapter_id,title,body,pgn,starting_fen,key_idea,content,position) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING id',[chapter.rows[0].id,data.title,data.text||'',data.pgn||'',data.fen||null,data.note||'',JSON.stringify(content),pos.rows[0].n]);await persistLessonPages(client,lesson.rows[0].id,pages);
    for(const [ply,explanation] of Object.entries(data.annotations||{}))if(explanation)await client.query('INSERT INTO move_annotations (lesson_id,ply,explanation) VALUES ($1,$2,$3) ON CONFLICT (lesson_id,ply) DO UPDATE SET explanation=EXCLUDED.explanation',[lesson.rows[0].id,Number(ply),explanation]);
    await client.query('COMMIT');return send(res,201,{id:lesson.rows[0].id});
   }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
  }
  if(req.method==='GET'&&url.pathname==='/api/orders'){const user=await currentUser(req);if(!user)return send(res,401,{error:'Sign in required.'});const {rows}=await pool.query(`SELECT o.id,o.order_number AS "orderNumber",o.status,o.currency,o.subtotal,o.created_at AS created,COALESCE(json_agg(json_build_object('id',b.id,'title',oi.title_at_purchase,'price',oi.unit_price)) FILTER (WHERE oi.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN order_items oi ON oi.order_id=o.id LEFT JOIN books b ON b.id=oi.book_id WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.created_at DESC`,[user.id]);return send(res,200,rows.map(o=>({...o,amount:Number(o.subtotal),items:o.items.map(i=>({...i,price:Number(i.price)}))}))) }
  send(res,404,{error:'API route not found.'});
 }catch(error){console.error('API error:',error);if(error.code==='23505')return send(res,409,{error:'A record with that identifier already exists.'});send(res,500,{error:error.message.includes('ECONN')||error.code?.startsWith('08')?'Database connection failed. Check PostgreSQL and DATABASE_URL.':'The request could not be completed.'})}
}

const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 const url=new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);
 if(req.method==='POST'&&url.pathname==='/api/media'){const user=await requireCourseManager(req,res);if(!user)return;return mediaUpload.single('media')(req,res,async(error)=>{if(error)return send(res,400,{error:error.message});if(!req.file)return send(res,400,{error:'Choose an image or video first.'});if(!uploadTypeMatches(req.file.buffer,req.file.mimetype))return send(res,400,{error:'The file content does not match its media type.'});try{await fs.mkdir(mediaDir,{recursive:true});const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm'};const name=`${randomUUID()}.${extensions[req.file.mimetype]}`;await fs.writeFile(path.join(mediaDir,name),req.file.buffer,{flag:'wx'});return send(res,201,{url:`/media/${name}`,mediaType:req.file.mimetype})}catch(e){console.error('Media upload failed:',e);return send(res,500,{error:'Could not save the media file.'})}})}
 if(url.pathname.startsWith('/api/'))return api(req,res,url);
 if(url.pathname.startsWith('/media/')){const name=path.basename(url.pathname);if(name!==url.pathname.slice('/media/'.length)){res.writeHead(400);return res.end('Invalid media path')}try{const data=await fs.readFile(path.join(mediaDir,name));const ext=path.extname(name).slice(1);const type={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':type,'cache-control':'public, max-age=31536000, immutable'});return res.end(data)}catch{res.writeHead(404);return res.end('Media not found')}}
 let requested=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);let file=path.resolve(root,'dist',`.${requested}`);
 if(!file.startsWith(path.resolve(root,'dist')+path.sep)){res.writeHead(403);return res.end('Forbidden')}
 try{const data=await fs.readFile(file);res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(data)}catch{try{const html=await fs.readFile(path.join(root,'dist/index.html'));res.writeHead(200,{'content-type':mime['.html']});res.end(html)}catch{res.writeHead(503);res.end('Build the frontend first with npm run build.')}}
});
try{await runMigrations()}catch(error){console.error(error.message);console.error('The database schema is out of date and could not be migrated. Fix the problem above, then restart.');process.exit(1)}
server.listen(port,host,()=>console.log(`Chess Arena API listening on http://${host}:${port}`));
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{server.close();await pool.end();process.exit(0)});
