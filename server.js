// Findit — сервер без внешних зависимостей (Node.js 18+). Запуск: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,FILE=path.join(__dirname,'data','db.json'),DAY=864e5,PUB=path.join(__dirname,'public');
fs.mkdirSync(path.dirname(FILE),{recursive:true});
let D={ads:{},notes:{},meta:{},users:[]};
try{D={...D,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch(e){}
const hash=(pw,salt)=>crypto.scryptSync(pw,salt,32).toString('hex');
const mkUser=(login,pw)=>{const salt=crypto.randomBytes(8).toString('hex');return{id:'u'+crypto.randomBytes(4).toString('hex'),login,salt,hash:hash(pw,salt)}};
if(!D.users.length)D.users.push(mkUser('admin','admin2026')); // первый вход — смените пароль!
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(D));fs.renameSync(FILE+'.tmp',FILE)};save();
const tokens=new Map(),fails=new Map();
const isAdmin=r=>{const t=tokens.get(r.headers['x-token']);return !!t&&t>Date.now()};
// найденные объявления удаляются через 24 часа
setInterval(()=>{let ch=0;for(const[id,a]of Object.entries(D.ads))if(a.foundAt&&Date.now()-a.foundAt>DAY){delete D.ads[id];ch=1}if(ch)save()},60000);
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const str=(v,n)=>String(v==null?'':v).slice(0,n);
const cleanAd=(b,old)=>({id:old?old.id:b.id,cat:str(b.cat,40),name:str(b.name,120),desc:str(b.desc,1000),lost:str(b.lost,10),cls:str(b.cls,20),who:str(b.who,80),phone:str(b.phone,30),photo:str(b.photo,300000),createdAt:old?old.createdAt:Date.now(),foundAt:old?old.foundAt:null,sg:(Array.isArray(b.sg)?b.sg:[]).slice(0,100).map(s=>({txt:str(s.txt,1000),at:Number(s.at)||Date.now(),photo:str(s.photo,300000),fnd:!!s.fnd}))});
function api(req,res,s,b){const m=req.method,adm=isAdmin(req);
 if(s[0]=='login'&&m=='POST'){const ip=req.socket.remoteAddress,rec=(fails.get(ip)||[]).filter(x=>x>Date.now()-6e5);if(rec.length>=10)return send(res,429,{});
  const us=D.users.find(x=>x.login==b.login);
  if(us){const a=Buffer.from(hash(String(b.pw),us.salt)),h=Buffer.from(us.hash);if(a.length==h.length&&crypto.timingSafeEqual(a,h)){const t=crypto.randomBytes(24).toString('hex');tokens.set(t,Date.now()+432e5);return send(res,200,{token:t})}}
  rec.push(Date.now());fails.set(ip,rec);return send(res,401,{})}
 if(s[0]=='users'){if(!adm)return send(res,401,{});
  if(m=='GET')return send(res,200,D.users.map(x=>({id:x.id,login:x.login})));
  if(m=='POST'){const l=str(b.login,40).trim();if(!l||!b.pw||D.users.some(x=>x.login==l))return send(res,409,{});D.users.push(mkUser(l,String(b.pw)));save();return send(res,200,{})}
  const us=D.users.find(x=>x.id==s[1]);if(!us)return send(res,404,{});
  if(m=='PUT'&&b.pw){us.salt=crypto.randomBytes(8).toString('hex');us.hash=hash(String(b.pw),us.salt);save();return send(res,200,{})}
  if(m=='DELETE'){if(D.users.length<2)return send(res,409,{});D.users=D.users.filter(x=>x!=us);save();return send(res,200,{})}
  return send(res,400,{})}
 if(s[0]=='c'){const col=s[1],id=s[2];if(!['ads','notes','meta'].includes(col))return send(res,404,{});
  if(id&&!/^[\w-]{1,40}$/.test(id))return send(res,400,{});
  const store=D[col];
  if(m=='GET'){if(col=='notes'&&!adm)return send(res,401,{});return send(res,200,id?(store[id]||{}):Object.values(store))}
  if(!id)return send(res,400,{});
  const old=store[id];
  if(m=='DELETE'){if(!adm)return send(res,401,{});delete store[id];save();return send(res,200,{})}
  if(m=='PUT'){
   if(col=='meta'){if(!adm||id!='cats')return send(res,401,{});store.cats={list:(Array.isArray(b.list)?b.list:[]).slice(0,50).map(c=>({id:str(c.id,40),name:str(c.name,60),ic:str(c.ic,8)}))};save();return send(res,200,{})}
   if(col=='ads'){const a=cleanAd({...b,id},old);
    if(adm)a.foundAt=b.foundAt?Number(b.foundAt):null;
    else if(old){store[id]={...old,sg:a.sg.length>=old.sg.length?a.sg:old.sg};save();return send(res,200,{})} // посетитель может только добавлять сообщения
    store[id]=a;save();return send(res,200,{})}
   if(col=='notes'){if(old&&!adm)return send(res,401,{});
    store[id]={id,adId:str(b.adId,40),adName:str(b.adName,120),txt:str(b.txt,1000),who:str(b.who,80),phone:str(b.phone,30),photo:str(b.photo,300000),fnd:!!b.fnd,at:old?old.at:Date.now(),done:adm?!!b.done:false};save();return send(res,200,{})}
  }}
 send(res,404,{})}
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
http.createServer((req,res)=>{
 const p=new URL(req.url,'http://x').pathname;
 if(!p.startsWith('/api/')){
  const fp=path.join(PUB,path.normalize(p=='/'?'index.html':p.slice(1)));
  if(!fp.startsWith(PUB)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory()){res.writeHead(404);return res.end('Not found')}
  res.writeHead(200,{'Content-Type':TYPES[path.extname(fp)]||'application/octet-stream'});return fs.createReadStream(fp).pipe(res)}
 let body='';req.on('data',c=>{body+=c;if(body.length>8e5)req.destroy()});
 req.on('end',()=>{let b={};try{b=body?JSON.parse(body):{}}catch(e){return send(res,400,{})}
  try{api(req,res,p.slice(5).split('/'),b)}catch(e){console.error(e);send(res,500,{})}})
}).listen(PORT,()=>console.log('Findit: http://localhost:'+PORT));
