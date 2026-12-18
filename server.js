const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns').promises;
const net = require('node:net');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const PORT = Number(process.env.PORT || 3000);
const LIMIT_HTML = 5 * 1024 * 1024;
const LIMIT_MEDIA = 100 * 1024 * 1024;
function rejectIP(ip) {
 if (net.isIP(ip) === 6) {
  const v=ip.toLowerCase();
  return v==='::1'||v==='::'||v.startsWith('fe80:')||v.startsWith('fc')||v.startsWith('fd')||v.startsWith('ff')||v.startsWith('::ffff:');
 }
 if (net.isIP(ip) !== 4) return true;
 const [a,b] = ip.split('.').map(Number);
 return a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===192&&b===0||a===198&&[18,19].includes(b)||a===198&&b===51||a===203&&b===0;
}
async function safeURL(value) {
 const u = new URL(value);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname||u.port && !['80','443'].includes(u.port)) throw new Error('Gunakan URL HTTP(S) publik pada port standar.');
 if(u.hostname==='localhost'||u.hostname.endsWith('.localhost')||u.hostname.endsWith('.local')) throw new Error('Alamat lokal tidak diizinkan.');
 const addresses = await dns.lookup(u.hostname,{all:true});
 if(!addresses.length || addresses.some(x=>rejectIP(x.address))) throw new Error('Alamat IP privat/lokal tidak diizinkan.');
 return u;
}
async function safeFetch(url) {
 let current=url;
 for(let i=0;i<5;i++) {
  await safeURL(current);
  const r=await fetch(current,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'MediaDetector/1.0 (public content viewer)'}});
  if([301,302,303,307,308].includes(r.status)) {
   const to=r.headers.get('location'); if(!to) throw new Error('Redirect tanpa tujuan.');
   r.body?.cancel().catch(()=>{}); current=new URL(to,current).href; continue;
  }
  if(!r.ok) throw new Error(`Server tujuan membalas HTTP ${r.status}`);
  return {response:r,url:current};
 }
 throw new Error('Terlalu banyak pengalihan URL.');
}
async function readLimited(response, limit) {
 const chunks=[];let total=0;
 for await (const chunk of Readable.fromWeb(response.body)) {
  total+=chunk.length; if(total>limit) throw new Error('Ukuran konten melebihi batas.');chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString('utf8');
}
function decode(s) {return String(s).replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>');}
function extKind(url) {
 let p;try {p=new URL(url).pathname.toLowerCase();}catch{return null;}
 if(/\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?)$/.test(p))return 'gambar';
 if(/\.(mp4|webm|mov|m4v|ogv|mkv)$/.test(p))return 'video';
 if(/\.(mp3|wav|ogg|m4a|aac|flac|opus)$/.test(p))return 'audio';
 return null;
}
function scan(html, base) {
 const entries=new Map();
 function add(raw,kind) {
  if(!raw || /^(data:|blob:|javascript:|#)/i.test(raw.trim()))return;
  try {const u=new URL(decode(raw.trim()),base);if(!['http:','https:'].includes(u.protocol))return;
   u.hash='';const type=kind||extKind(u.href);if(!type)return;
   if(!entries.has(u.href))entries.set(u.href,{url:u.href,type,name:decodeURIComponent(u.pathname.split('/').pop()||'media').slice(0,100)});
  } catch {}
 }
 function attrs(tag) {const out={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))out[m[1].toLowerCase()]=m[2]??m[3]??m[4];return out;}
 for(const token of html.matchAll(/<(img|video|audio|source|a|meta)\b[^>]*>/gi)) {
  const tag=token[1].toLowerCase(),a=attrs(token[0]);
  if(tag==='img') {add(a.src,'gambar');add(a['data-src'],'gambar');}
  if(tag==='video') {add(a.src,'video');add(a.poster,'gambar');}
  if(tag==='audio')add(a.src,'audio');
  if(tag==='source')add(a.src, a.type?.startsWith('video/')?'video':a.type?.startsWith('audio/')?'audio':extKind(a.src||''));
  if(tag==='a')add(a.href,extKind(a.href||''));
  if(tag==='meta' && /^(og:image|twitter:image|og:video|og:audio)$/i.test(a.property||a.name||'')) {
   const cat=(a.property||a.name).split(':')[1]; add(a.content,cat==='image'?'gambar':cat==='video'?'video':'audio');
  }
  if(a.srcset)for(const src of a.srcset.split(',')){add(src.trim().split(/\s+/)[0],tag==='img'?'gambar':null);}
 }
 return [...entries.values()].slice(0,500);
}
function json(res,status,payload) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload));}
function niceName(s) {return (s||'media').replace(/[^\w.\-() ]/g,'_').slice(0,120) || 'media';}
const index=fs.readFileSync(path.join(__dirname,'index.html'));
http.createServer(async(req,res)=>{
 try {
  const u=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(index);return;}
  if(req.method==='POST'&&u.pathname==='/api/scan'){
   let input='';for await(const c of req){input+=c;if(input.length>8192)throw new Error('Input terlalu panjang.');}
   const address=JSON.parse(input).url; const {response,url}=await safeFetch(address);
   const contentType=response.headers.get('content-type')||'';
   if (!/text\/html|application\/xhtml\+xml/i.test(contentType)){
    const type=contentType.startsWith('image/')?'gambar':contentType.startsWith('video/')?'video':contentType.startsWith('audio/')?'audio':extKind(url);
    await response.body?.cancel();json(res,200,{page:url,items:type?[{url,type,name:url.split('/').pop().split('?')[0]||'media'}]:[]});return;
   }
   const html=await readLimited(response,LIMIT_HTML);json(res,200,{page:url,items:scan(html,url)});return;
  }
  if(req.method==='GET'&&u.pathname==='/api/download'){
   const address=u.searchParams.get('url');if(!address)throw new Error('URL media kosong.');
   const {response,url}=await safeFetch(address);
   const ct=(response.headers.get('content-type')||'').toLowerCase();
   const kind=extKind(url);
   if(!(/^(image|video|audio)\//.test(ct)||kind && /^[^;]*application\/octet-stream/.test(ct))) {await response.body?.cancel();throw new Error('Respons bukan file media yang didukung.');}
   const declared=Number(response.headers.get('content-length')||0);
   if(declared>LIMIT_MEDIA){await response.body?.cancel();throw new Error('File melebihi 100 MB.');}
   const filename=niceName(new URL(url).pathname.split('/').pop())||'media';
   res.writeHead(200,{'Content-Type':ct||'application/octet-stream','Content-Disposition':`attachment; filename="${filename}"`,'X-Content-Type-Options':'nosniff'});
   let total=0;
   for await(const chunk of Readable.fromWeb(response.body)){
    total+=chunk.length;if(total>LIMIT_MEDIA)throw new Error('File melebihi 100 MB.');if(!res.write(chunk))await new Promise(resolve=>res.once('drain',resolve));
   }res.end();return;
  }
  json(res,404,{error:'Endpoint tidak ditemukan.'});
 }catch(e){if(res.headersSent){res.destroy();return;}json(res,400,{error:e.message||'Gagal memproses permintaan.'});}
}).listen(PORT,'127.0.0.1',()=>console.log(`Media Detector: http://localhost:${PORT}`));
