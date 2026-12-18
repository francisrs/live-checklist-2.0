function responder(res,status,corpo){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(corpo));}
function cors(res){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');}
async function corpo(req){if(req.body&&typeof req.body==='object')return req.body;if(typeof req.body==='string')return JSON.parse(req.body);return await new Promise((resolve,reject)=>{let t='';req.setEncoding('utf8');req.on('data',c=>t+=c);req.on('end',()=>{try{resolve(t?JSON.parse(t):{})}catch(e){reject(e)}});req.on('error',reject);});}
function desescapar(s){return String(s||'').replace(/\\u0026/g,'&').replace(/\\\//g,'/').replace(/&amp;/g,'&');}
module.exports=async function lerInstagram(req,res){cors(res);if(req.method==='OPTIONS'){res.statusCode=204;res.end();return;}if(req.method!=='POST'){responder(res,405,{erro:'Use POST.'});return;}
let dados;try{dados=await corpo(req);}catch{responder(res,400,{erro:'Não consegui receber o link.'});return;}
let link=String(dados.url||dados.link||'').trim();const extraido=link.match(/https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels|stories)\/[A-Za-z0-9_-]+\/?/i);if(extraido)link=extraido[0];
if(/instagram\.com\/stories\//i.test(link)){responder(res,400,{erro:'Links de Stories não podem ser lidos. Tire um print e compartilhe a imagem com o DesPENSA!.',stories:true});return;}
const m=link.match(/instagram\.com\/(?:p|reel|reels)\/([A-Za-z0-9_-]+)/i);
if(!m){responder(res,400,{erro:'Cole um link de publicação ou Reel do Instagram.'});return;}
const codigo=m[1];
try{
const r=await fetch('https://www.instagram.com/p/'+encodeURIComponent(codigo)+'/embed/captioned/',{headers:{'User-Agent':'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36','Accept-Language':'pt-BR,pt;q=0.9'}});
if(!r.ok)throw new Error('embed '+r.status);
const html=await r.text();
const urls=new Set();
for(const mm of html.matchAll(/"display_url"\s*:\s*"([^"]+)"/g))urls.add(desescapar(mm[1]));
for(const mm of html.matchAll(/<img[^>]+src="([^"]+)"/gi)){const u=desescapar(mm[1]);if(/cdninstagram|fbcdn/.test(u)&&!/profile|avatar|s150x150/.test(u))urls.add(u);}
let legenda='';
const cap=html.match(/class="Caption"[^>]*>([\s\S]*?)<\/div>/i)||html.match(/"edge_media_to_caption"[\s\S]*?"text"\s*:\s*"([^"]*)"/);
const og=html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);if(og)legenda=desescapar(og[1]).trim();if(!legenda&&cap)legenda=desescapar(cap[1].replace(/<[^>]+>/g,' ')).replace(/\\n/g,'\n').trim();
const imagens=[];
for(const u of [...urls].slice(0,10)){
 try{const ir=await fetch(u,{headers:{'User-Agent':'Mozilla/5.0'}});if(!ir.ok)continue;const buf=Buffer.from(await ir.arrayBuffer());if(buf.length>1400000)continue;imagens.push({mimeType:ir.headers.get('content-type')?.split(';')[0]||'image/jpeg',data:buf.toString('base64')});}catch{}
}
if(!imagens.length&&!legenda){responder(res,502,{erro:'Não consegui baixar as imagens dessa publicação. Tire prints e envie as imagens.'});return;}
responder(res,200,{imagens,legenda,codigo});
}catch(e){console.error('ler-instagram',String(e&&e.message||e).slice(0,200));responder(res,502,{erro:'O Instagram não liberou a leitura desse link. Tire prints e envie as imagens.'});}
};
