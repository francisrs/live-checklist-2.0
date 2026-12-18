function responder(res,status,corpo){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.end(JSON.stringify(corpo));}
function desescapar(t){return String(t||'').replace(/\\u0026/g,'&').replace(/\\\//g,'/').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');}
async function buscar(url,ua){const r=await fetch(url,{headers:{'User-Agent':ua,'Accept-Language':'pt-BR,pt;q=0.9'}});return {status:r.status,html:r.ok?await r.text():''};}
module.exports=async function handler(req,res){
 if(req.method==='OPTIONS'){responder(res,204,{});return;}
 if(req.method!=='POST'){responder(res,405,{erro:'Use POST.'});return;}
 let dados={};try{const partes=[];for await(const p of req)partes.push(p);dados=JSON.parse(Buffer.concat(partes).toString('utf8')||'{}');}catch{responder(res,400,{erro:'Envie o link em JSON.'});return;}
 let link=String(dados.url||dados.link||'').trim();
 const extraido=link.match(/https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels|stories)\/[A-Za-z0-9_-]+\/?/i);
 if(extraido)link=extraido[0];
 if(/\/stories\//i.test(link)){responder(res,400,{erro:'Links de Stories não podem ser lidos. Tire um print e envie a imagem.'});return;}
 const m=link.match(/instagram\.com\/(?:p|reel|reels)\/([A-Za-z0-9_-]+)/i);
 if(!m){responder(res,400,{erro:'Cole um link público de post ou Reel do Instagram.'});return;}
 const codigo=m[1];
 const navegador='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
 const tentativas=[
  ['https://www.instagram.com/p/'+encodeURIComponent(codigo)+'/embed/captioned/',navegador],
  ['https://www.instagram.com/p/'+encodeURIComponent(codigo)+'/', 'facebookexternalhit/1.1'],
  ['https://api.allorigins.win/raw?url='+encodeURIComponent('https://www.instagram.com/p/'+codigo+'/embed/captioned/'),navegador]
 ];
 let legenda='',urls=new Set(),ultimoStatus=0;
 for(const [url,ua] of tentativas){
  try{
   const {status,html}=await buscar(url,ua);ultimoStatus=status;
   if(!html)continue;
   for(const mm of html.matchAll(/"display_url"\s*:\s*"([^"]+)"/g))urls.add(desescapar(mm[1]));
   const ogImg=html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
   if(ogImg)urls.add(desescapar(ogImg[1]));
   const og=html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
   if(og&&!legenda)legenda=desescapar(og[1]).trim();
   const cap=html.match(/class="[^"]*Caption[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
   if(cap&&!legenda)legenda=desescapar(cap[1].replace(/<[^>]+>/g,' ')).replace(/\\n/g,'\n').trim();
   if(urls.size||legenda)break;
  }catch(e){ultimoStatus=0;}
 }
 const imagensUrls=[...urls].slice(0,10);
 if(!imagensUrls.length&&!legenda){responder(res,502,{erro:'Não consegui baixar as imagens dessa publicação. Tire prints e envie as imagens. (Status '+(ultimoStatus||'sem resposta')+' / Legenda não encontrada)',statusInstagram:ultimoStatus});return;}
 responder(res,200,{imagens:[],imagensUrls,legenda,codigo,statusInstagram:ultimoStatus});
};
