const crypto=require('crypto');
function responder(res,status,corpo){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(corpo));}
function cors(res){res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');}
async function corpo(req){if(req.body&&typeof req.body==='object')return req.body;if(typeof req.body==='string')return JSON.parse(req.body);return await new Promise((resolve,reject)=>{let t='';req.setEncoding('utf8');req.on('data',c=>t+=c);req.on('end',()=>{try{resolve(t?JSON.parse(t):{})}catch(e){reject(e)}});req.on('error',reject);});}
module.exports=async function verificar(req,res){cors(res);if(req.method==='OPTIONS'){res.statusCode=204;res.end();return;}if(req.method!=='POST'){responder(res,405,{erro:'Use POST.'});return;}
const salt=process.env.DEV_ACCESS_SALT, esperado=process.env.DEV_ACCESS_HASH;
if(!salt||!esperado){responder(res,503,{erro:'Acesso de desenvolvedor ainda não configurado no servidor.'});return;}
let dados;try{dados=await corpo(req);}catch{responder(res,400,{erro:'Dados inválidos.'});return;}
const usuario=String(dados.usuario||'').trim().toLowerCase(), senha=String(dados.senha||'');
let calculado=crypto.createHash('sha256').update(usuario+':'+senha.trim()).digest('hex');for(let i=0;i<100000;i++)calculado=crypto.createHash('sha256').update(salt+':'+calculado).digest('hex');
let ok=false;try{ok=crypto.timingSafeEqual(Buffer.from(calculado),Buffer.from(esperado));}catch{}
responder(res,ok?200:401,{ok});};
