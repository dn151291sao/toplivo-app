
const UID='bav6YTOs2TdSixaj0Z7qwxbzVul1';
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');

async function auth(env){
 const a=typeof env.FIREBASE_SERVICE_ACCOUNT==='string'?JSON.parse(env.FIREBASE_SERVICE_ACCOUNT):env.FIREBASE_SERVICE_ACCOUNT;
 const now=Math.floor(Date.now()/1000), part=x=>b64(enc.encode(JSON.stringify(x)));
 const jwt=part({alg:'RS256',typ:'JWT'})+'.'+part({iss:a.client_email,scope:'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(jwt)))})});
 if(!r.ok)throw Error('OAuth '+r.status);
 return {project:a.project_id,token:(await r.json()).access_token};
}

function kyivTime(s){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s||''))return NaN;
 const target=Date.parse(s+'Z');
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 for(const offset of [2,3]){
  const t=target-offset*3600000;
  if(fmt.format(new Date(t)).replace(' ','T').slice(0,16)===s)return t;
 }
 return NaN;
}

async function run(env){
 const {project,token}=await auth(env);
 const base=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/users/${UID}`;
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};

 const get=async url=>{
  const r=await fetch(url,{headers});
  if(!r.ok)throw Error('Firestore '+r.status);
  return r.json();
 };

 const main=await get(base+'/business/main');
 const notes=JSON.parse(main.fields?.data?.mapValue?.fields?.businessNotesV1?.stringValue||'[]');
 const now=Date.now();
 const due=notes.filter(n=>!n.done&&n.id&&kyivTime(n.when)>now&&kyivTime(n.when)<=now+3600000);

 if(!due.length)return;

 let page='';
 do{
  const devices=await get(base+'/pushDevices?pageSize=100'+(page?'&pageToken='+encodeURIComponent(page):''));

  for(const d of devices.documents||[]){
   for(const n of due){
    const device=d.fields?.token?.stringValue;
    if(!device)continue;

    const id=b64(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify([n.id,n.when,device]))));

    const claim=await fetch(base+'/pushSent?documentId='+id,{
     method:'POST',
     headers,
     body:JSON.stringify({
      fields:{
       createdAt:{
        timestampValue:new Date().toISOString()
       }
      }
     })
    });

    if(claim.status===409)continue;
    if(!claim.ok)throw Error('Claim '+claim.status);

    const latest=await get(base+'/business/main');

    const current=JSON.parse(latest.fields?.data?.mapValue?.fields?.businessNotesV1?.stringValue||'[]').find(x=>x.id===n.id&&x.when===n.when&&!x.done);

    if(!current)continue;

    const body=(current.type==='fuel'?`${current.client}: ${current.liters} л`:current.text||'Задача')+' · '+current.when.replace('T',' ');

    const r=await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`,{
     method:'POST',
     headers,
     body:JSON.stringify({
      message:{
       token:device,
       notification:{
        title:'Мой бизнес — напоминание',
        body:body.slice(0,300)
       },
       webpush:{
        headers:{
         TTL:String(Math.max(0,Math.floor((kyivTime(n.when)-Date.now())/1000)))
        }
       }
      }
     })
    });

    if(!r.ok)console.error('FCM send failed',r.status);
   }
  }

  page=devices.nextPageToken||'';
 }while(page);
}

export default {
 fetch(){
  return new Response('Business reminders worker ready');
 },
 scheduled(event,env,ctx){
  ctx.waitUntil(run(env));
 }
};
