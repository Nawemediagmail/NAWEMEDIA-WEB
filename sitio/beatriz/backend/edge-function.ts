import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { calcularRenovacion, leerTope } from "./renovacion.ts";

const ORIGIN = "https://www.nawemedia.com";
const BUCKET = "beatriz-private";
const MAX = 9_500_000;
const KEYS = new Set([
 "A1","A2","A3","B1","B2","B3","C1","C2","C3",
 "D1","D2","D3","E1","E2","E3","F1","F2","F3","F4","F5"
]);
const MIMES = new Set([
 "audio/webm","audio/mp4","audio/ogg","image/jpeg","image/png","image/webp",
 "application/pdf","text/csv","application/csv","application/vnd.ms-excel",
 "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
]);
const CORS = {
 "Access-Control-Allow-Origin": ORIGIN,
 "Access-Control-Allow-Methods": "POST, OPTIONS",
 "Access-Control-Allow-Headers": "content-type, x-beatriz-token, x-beatriz-clave",
 "Cache-Control": "no-store, max-age=0",
 "Referrer-Policy": "no-referrer",
 "Vary": "Origin",
 "X-Content-Type-Options": "nosniff"
};
const respond = (data: unknown, status=200) => Response.json(data,{status,headers:CORS});
const bad = (message: string, status=400) => respond({ok:false,error:message},status);
const isValidToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{43}$/.test(t);
const isValidKey = (k: unknown): k is string => typeof k === "string" && KEYS.has(k);
async function hex256(value:string){
 const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async (req:Request) => {
 if(req.method==="OPTIONS") return new Response(null,{status:204,headers:CORS});
 if(req.method!=="POST") return bad("Método no admitido.",405);
 const origin=req.headers.get("origin");
 if(origin && origin!==ORIGIN) return bad("Origen no autorizado.",403);
 try {
  const endpoint=new URL(req.url);
  const isUpload=endpoint.searchParams.get("accion")==="archivo";
  const len=Number(req.headers.get("content-length")||"0");
  if(len>MAX+2048) return bad("El archivo es demasiado grande.",413);
  const mime=(req.headers.get("content-type")||"").split(";")[0].toLowerCase().trim();
  let params:Record<string,unknown>;
  if(isUpload){
   params={token:req.headers.get("x-beatriz-token"),clave:req.headers.get("x-beatriz-clave")};
   if(!MIMES.has(mime))return bad("Formato de archivo no permitido.",415);
  }else{
   if(len>100000)return bad("Datos demasiado largos.",413);
   if(mime!=="application/json")return bad("Formato de solicitud incorrecto.",415);
   params=await req.json();
  }
  if(!isValidToken(params.token))return bad("Enlace privado inválido.",403);
  const svc=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url=Deno.env.get("SUPABASE_URL");
  if(!url||!svc) return bad("Servicio temporal no configurado.",503);
  const db=createClient(url,svc,{auth:{autoRefreshToken:false,persistSession:false}});
  const sha=await hex256(params.token);
  const {data:access,error:accessErr}=await db.from("beatriz_temporal_accesos")
   .select("workspace_id,expires_at,revoked_at").eq("token_sha256",sha).maybeSingle();
  if(accessErr)return bad("No se pudo validar el acceso.",503);
  if(!access||access.revoked_at||Date.parse(access.expires_at)<=Date.now())return bad("Este enlace privado venció. Solicitá uno nuevo.",403);
  const workspace=access.workspace_id as string;
  const op=params.op as string|undefined;
  // Renovación del mismo enlace mientras se usa (ver renovacion.ts). Solo load/save, después de validar.
  let expira=access.expires_at as string;
  if(!isUpload&&(op==="load"||op==="save")){
   const ahora=Date.now();
   const nueva=calcularRenovacion({ahora,expiraActual:Date.parse(access.expires_at),revocado:Boolean(access.revoked_at),tope:leerTope(Deno.env.get("BEATRIZ_ACCESO_TOPE"),ahora)});
   if(nueva!==null){
    // Condicional: mismo token, sin revocar y todavía vigente en la base al momento de escribir.
    const {data:ren,error:renErr}=await db.from("beatriz_temporal_accesos")
     .update({expires_at:new Date(nueva).toISOString()})
     .eq("workspace_id",workspace).eq("token_sha256",sha).is("revoked_at",null).gt("expires_at",new Date(ahora).toISOString())
     .select("expires_at").maybeSingle();
    if(!renErr&&ren?.expires_at)expira=ren.expires_at as string;
   }
  }
  if(isUpload){
   if(!isValidKey(params.clave))return bad("Pregunta inválida.",400);
   const blob=await req.arrayBuffer();
   if(blob.byteLength===0||blob.byteLength>MAX)return bad("Archivo vacío o demasiado grande.",413);
   const extMap:Record<string,string>={"audio/webm":"webm","audio/mp4":"m4a","audio/ogg":"ogg","image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf","text/csv":"csv","application/csv":"csv","application/vnd.ms-excel":"xls","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"xlsx"};
   const ext=extMap[mime];
   const path="temporal/"+workspace+"/"+params.clave+"/"+crypto.randomUUID()+"."+ext;
   const {error}=await db.storage.from(BUCKET).upload(path,blob,{contentType:mime,upsert:false});
   if(error)return bad("No se pudo guardar el archivo.",503);
   return respond({ok:true,name:path.split("/").pop()});
  }
  if(op==="load"){
   const {data,error}=await db.from("beatriz_temporal_respuestas").select("clave,texto")
     .eq("workspace_id",workspace).limit(30);
   if(error)return bad("No se pudieron cargar las respuestas.",503);
   return respond({ok:true,respuestas:data||[],expira});
  }
  if(op==="save"){
   if(!isValidKey(params.clave)||typeof params.texto!=="string"||params.texto.length>40000)return bad("La respuesta no es válida.",400);
   const {error}=await db.from("beatriz_temporal_respuestas").upsert({
    workspace_id:workspace,clave:params.clave,texto:params.texto,
    updated_at:new Date().toISOString()
   },{onConflict:"workspace_id,clave"});
   if(error)return bad("No se pudo guardar. Volvé a intentarlo.",503);
   return respond({ok:true,expira});
  }
  if(op==="list"){
   if(!isValidKey(params.clave))return bad("Pregunta inválida.",400);
   const prefix="temporal/"+workspace+"/"+params.clave;
   const {data,error}=await db.storage.from(BUCKET).list(prefix,{limit:100,sortBy:{column:"created_at",order:"desc"}});
   if(error)return bad("No se pudieron cargar los archivos.",503);
   return respond({ok:true,archivos:(data||[]).filter(f=>!!f.id).map(f=>({name:f.name,size:f.metadata?.size||0}))});
  }
  if(op==="file"){
   if(!isValidKey(params.clave)||typeof params.name!=="string"||!/^[a-zA-Z0-9-]{36}\.(webm|m4a|ogg|jpg|png|webp|pdf|csv|xls|xlsx)$/.test(params.name)){
    return bad("Archivo inválido.",400);
   }
   const path="temporal/"+workspace+"/"+params.clave+"/"+params.name;
   const {data,error}=await db.storage.from(BUCKET).createSignedUrl(path,60);
   if(error)return bad("No se pudo abrir el archivo.",404);
   return respond({ok:true,url:data.signedUrl});
  }
  return bad("Operación no admitida.",400);
 }catch(_e){
  return bad("No se pudo completar esta operación. Probá otra vez.",503);
 }
});
