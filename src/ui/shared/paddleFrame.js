// OCR V2: matching and preprocessing from the validated standalone prototype.
const normal=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const groups=['0ODQ','1ILT','2Z','5S','8BS','6G','4A','9GQ','MN','UV'];const substitution=(a,b)=>a===b?0:groups.some(g=>g.includes(a)&&g.includes(b))?.24:1;
function distance(a,b){let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let cur=[i];for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+substitution(a[i-1],b[j-1]));prev=cur}return prev[b.length]}
function tokens(raw){let t=String(raw).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[□▫◻■•·×]/g,'-');let dims=[];const add=(a,b,c)=>{a=+a;b=+b;c=+c;if(a>=30&&a<=75&&b>=8&&b<=35){dims.push([a,b,c>=90&&c<=170?c:null]);return true}return false};t=t.replace(/(?<![A-Z0-9.])([3-6]\d|7[0-5])\s*(?:[-–—/X]|\s|[01ODIL|])\s*(0[89]|[12]\d|3[0-5])(?:\s*[-–—/X ]\s*(\d{3}))?\b/g,(all,a,b,c)=>add(a,b,c)?' ':all);t=t.replace(/\b(\d{2})(\d{2})(?:\s+(\d{3}))?\b/g,(all,a,b,c)=>add(a,b,c)?' '+all+' ':all);const words=t.match(/[A-Z0-9]+(?:[./-][A-Z0-9]+)*/g)||[];const skip=new Set(['MADE','IN','ITALY','CHINA','FRANCE','CE','MOD','COL','MM','DESIGN']);let parts=[];for(let i=0;i<words.length;i++){const w=normal(words[i]);if(!skip.has(w)&&w.length>=2&&w.length<=24)parts.push({s:w,i,j:i});for(let n=2;n<=3&&i+n<=words.length;n++){const chunk=words.slice(i,i+n).map(normal);if(chunk.some(x=>skip.has(x)))continue;const s=chunk.join('');if(s.length>=2&&s.length<=24)parts.push({s,i,j:i+n-1})}}return {words,parts,dims,gtins:String(raw).match(/\b\d{12,14}\b/g)||[]}}
function bestToken(key,parts,excluded,kind,colors){let best=null;if(!key||key.length<2)return null;for(const p of parts){if(excluded&&p.i<=excluded.j&&p.j>=excluded.i)continue;if(Math.abs(key.length-p.s.length)>1)continue;if(kind==='model'&&colors?.has(p.s)&&p.s!==key)continue;if(p.s.length===2&&/^\d+$/.test(p.s)&&p.s!==key)continue;const d=distance(key,p.s);const exact=d===0;const glyph=d>0&&d<.9;const edit=!exact&&!glyph&&key.length>=3&&p.s.length>=2&&d<=1.01;if(!exact&&!glyph&&!edit)continue;if(!exact&&key.length===2&&(!glyph||d>.25))continue;let score=exact?52:glyph?44-d*9:26;if(kind==='color')score=exact?28:glyph?23:13;if(!best||score>best.score)best={...p,score,exact,glyph,edit}}return best}
function rank(raw,frames){const p=tokens(raw);const gt=new Set(p.gtins.map(s=>s.replace(/^0+/,'')));let direct=frames.filter(f=>f.gtin&&gt.has(f.gtin.replace(/^0+/,'')));if(direct.length)return direct.map(f=>({f,score:200,exact:true,barcode:true,reason:['GTIN exact'],strong:true}));const colorSet=new Set(frames.map(f=>f.c).filter(Boolean));const modelCache=new Map();let scored=[];for(const f of frames){if(!modelCache.has(f.m))modelCache.set(f.m,bestToken(f.m,p.parts,null,'model',colorSet));const m=modelCache.get(f.m);if(!m)continue;const color=bestToken(f.c,p.parts,m,'color');const dim=p.dims.find(d=>d[0]===f.a&&d[1]===f.bridge);const mismatch=p.dims.length&&!dim;let score=m.score+(color?.score||0);const reason=[m.exact?'modèle exact':m.glyph?'glyphes proches':'modèle partiel'];if(dim){score+=23;reason.push('calibre et pont');if(dim[2]===f.temple){score+=4;reason.push('branche')}}else if(mismatch){score-=16;reason.push('cotes différentes')}if(color)reason.push(color.exact?'coloris exact':'coloris approché');const brand=f.br&&normal(raw).includes(f.br);if(brand){score+=8;reason.push('marque')}if(m.edit&&!dim&&!color)continue;if(m.glyph&&!dim&&!color&&!brand)continue;if(score<38)continue;scored.push({f,score,exact:m.exact,reason,strong:!!(dim&&color&&(m.exact||m.glyph)&&!color.edit),barcode:false})}return scored.sort((a,b)=>b.score-a.score||a.f.reference.localeCompare(b.f.reference))}
function mergeRanks(readings,frames){let map=new Map();for(const raw of readings){for(const m of rank(raw,frames)){const key=m.f.gtin||[m.f.brand,m.f.reference,m.f.colorCode].join('|');let old=map.get(key);if(!old||m.score>old.score)map.set(key,m)}}return [...map.values()].sort((a,b)=>b.score-a.score||a.f.reference.localeCompare(b.f.reference))}
function clearWinner(r){return !!(r[0]&&(r[0].barcode||r[0].strong)&&(!r[1]||r[0].score-r[1].score>=12))}
export function buildFrameIndex(frames) {
 return frames.map(frame=>({frame,brand:frame.brand,model:frame.model,colorCode:frame.colorCode,
 reference:frame.reference||frame.id,gtin:frame.gtin,a:frame.a,bridge:frame.dbl,temple:frame.templeLength,
 m:normal(frame.model),c:normal(frame.colorCode),br:normal(frame.brand)}));
}
export function rankFrameReadings(readings,index) {
 const ranked=mergeRanks(readings,index);
 const unique=clearWinner(ranked) && ranked.filter(x=>x.f.frame.id===ranked[0]?.f.frame.id).length===1;
 const top=ranked[0];
 const same=top?ranked.filter(m=>m.f.m===top.f.m&&m.f.br===top.f.br&&m.score>=top.score-4):[];
 const limit=Math.max(3,Math.min(same.length,50));
 return {unique,matches:ranked.slice(0,limit).map((m,i)=>({frame:m.f.frame,score:Math.round(m.score),reasons:m.reason,unique:unique&&i===0}))};
}
const modelPromises=new Map();
async function getOCR(mode){if(modelPromises.has(mode))return modelPromises.get(mode);const promise=(async()=>{const {PaddleOCR}=await import(/* @vite-ignore */ SDK_URL);const opts=mode==='tiny'?{textDetectionModelName:'PP-OCRv6_tiny_det',textRecognitionModelName:'PP-OCRv6_tiny_rec'}:{lang:'en',ocrVersion:'PP-OCRv6'};return await PaddleOCR.create({...opts,ortOptions:{backend:'auto'}})})();modelPromises.set(mode,promise);try{return await promise}catch(e){modelPromises.delete(mode);throw e}}
const SDK_URL='https://cdn.jsdelivr.net/npm/@paddleocr/paddleocr-js@0.4.2/+esm';
export async function warmFrameOcr(){await getOCR('tiny')}
function canvasFrom(img,central=false,rotate=false){const iw=img.naturalWidth,ih=img.naturalHeight;const w=central?iw:iw,h=central?Math.min(ih,Math.max(ih*.32,iw*.18)):ih;const sy=(ih-h)/2;const scale=Math.min(1800/Math.max(w,h),Math.max(1,1200/Math.max(w,h)));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));let ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';if(rotate){ctx.translate(c.width,c.height);ctx.rotate(Math.PI)}ctx.drawImage(img,0,sy,w,h,0,0,c.width,c.height);return c}
function enhanced(c,invert=false){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const ctx=o.getContext('2d',{willReadFrequently:true});ctx.drawImage(c,0,0);const im=ctx.getImageData(0,0,o.width,o.height),d=im.data;let hist=new Uint32Array(256);for(let i=0;i<d.length;i+=4)hist[Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2])]++;let lo=0,hi=255,s=0;while(lo<255&&(s+=hist[lo])<o.width*o.height*.02)lo++;s=0;while(hi>0&&(s+=hist[hi])<o.width*o.height*.02)hi--;const range=Math.max(35,hi-lo);for(let i=0;i<d.length;i+=4){let v=Math.max(0,Math.min(255,(.299*d[i]+.587*d[i+1]+.114*d[i+2]-lo)*255/range));if(invert)v=255-v;d[i]=d[i+1]=d[i+2]=v}ctx.putImageData(im,0,0);return o}
async function decodeImage(blob){
 const url=URL.createObjectURL(blob);
 try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Image non lisible'));img.src=url});return img}
 finally{URL.revokeObjectURL(url)}
}
export async function scanFrame(blob,index,onProgress,signal){
 const check=()=>{if(signal?.aborted)throw new DOMException('Lecture annulée','AbortError')};
 check();onProgress(0,'Préparation du moteur OCR…');
 const img=await decodeImage(blob);check();
 const full=canvasFrom(img),center=canvasFrom(img,true);
 const variants=[['original',full],['centre',center],['contraste',enhanced(center)],['inversion',enhanced(center,true)],['rotation 180°',canvasFrom(img,true,true)]];
 const readings=[];let lastError=null,successful=0;
 for(const mode of ['tiny','small']){
   check();let engine;
   try{engine=await getOCR(mode)}catch(e){lastError=e;continue}
   check();
   for(let i=0;i<variants.length;i++){
     check();onProgress(Math.round((i+(mode==='small'?variants.length:0))*100/(variants.length*2)), 'Lecture '+mode+' · '+variants[i][0]);
     try{
       const rr=await engine.predict(variants[i][1],{textRecScoreThresh:.15,textDetBoxThresh:.4});
       check();successful++;const raw=(rr?.[0]?.items||[]).map(x=>x.text).join(' ').trim();
       if(raw&&!readings.includes(raw))readings.push(raw);
       const result=rankFrameReadings(readings,index);
       if(result.unique)return {...result,readings};
     }catch(e){check();lastError=e}
   }
   // A plausible model can be confirmed by the optician without loading Small.
   if(rankFrameReadings(readings,index).matches.length)break;
 }
 if(!successful&&lastError)throw lastError;
 check();return {...rankFrameReadings(readings,index),readings};
}
