const c=require('./core.cjs');
const {chromium}=require('playwright');const katex=require('katex');
const escape=s=>String(s??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
function text(s){s=String(s??'').replace(/\[\[c\d+\]\]/g,'').replace(/\\\\/g,'\\');return s.split(/(\$[^$]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g).map(p=>{if(p.startsWith('$')||p.startsWith('\\(')||p.startsWith('\\[')){const math=p.startsWith('$')?p.slice(1,-1):p.slice(2,-2);try{return katex.renderToString(math,{throwOnError:false,output:'html'});}catch{}}return escape(p).replace(/\n/g,'<br>');}).join('');}
async function main(){const cat=c.read('catalogue.json'),dir=c.path.join(c.DIR,'fixtures');c.fs.mkdirSync(dir,{recursive:true,mode:0o700});const browser=await chromium.launch({channel:'chrome',headless:true});const out={};try{
 const page=await browser.newPage({viewport:{width:1240,height:1754},deviceScaleFactor:1});const css=c.fs.readFileSync(require.resolve('katex/dist/katex.min.css'),'utf8');
 for(const cls of ['10','12']){const paper=cat[cls].details[0];out[cls]={paperId:paper.id,title:paper.title,questionCount:paper.questions.length,shortQuestionIds:paper.questions.slice(0,5).map(q=>q.id)};
 for(const kind of ['short-correct','short-wrong','full']){
  const qs=kind==='full'?paper.questions:paper.questions.slice(0,5);let count=0;
  function answer(q,label){count++;const isWrong=kind==='short-wrong'&&count===1;const content=isWrong?'Final answer: (A) deliberately incorrect answer.':`${q.solution?.solution||q.solution?.finalAnswer||'No supplied model answer.'}\nFinal answer: ${q.solution?.finalAnswer||''}`;return `<section><h2>Question ${escape(label)}</h2><div>${text(content)}</div>${(q.children||[]).map((child,i)=>answer(child,`${label} (${String.fromCharCode(97+i)})`)).join('')}</section>`;}
  const html=`<!doctype html><meta charset="utf-8"><base href="file://${c.path.dirname(require.resolve('katex/dist/katex.min.css'))}/"><style>${css}\nbody{font-family:Arial;font-size:16px;margin:45px;background:white;color:black}h1{font-size:23px}h2{font-size:18px}section{margin-bottom:22px;break-inside:avoid}.katex{font-size:1.05em}@media print{body{font-size:10px;margin:8px}h1{font-size:15px}h2{font-size:12px}section{margin-bottom:12px}}</style><h1>Class ${cls} answer sheet — ${kind}</h1>${qs.map((q,i)=>answer(q,kind==='full'?q.questionKey:String(i+1))).join('')}`;
  const htmlPath=c.path.join(dir,`${cls}-${kind}.html`);c.fs.writeFileSync(htmlPath,html,{mode:0o600});await page.goto('file://'+htmlPath);await page.pdf({path:c.path.join(dir,`${cls}-${kind}.pdf`),format:'A4',printBackground:true,margin:{top:'10mm',bottom:'10mm'}});
  if(kind!=='full'){await page.screenshot({path:c.path.join(dir,`${cls}-${kind}.jpg`),type:'jpeg',quality:88,fullPage:true});}
  out[cls][kind]={pdf:`${cls}-${kind}.pdf`,photo:kind==='full'?null:`${cls}-${kind}.jpg`,answeredNodes:count};
 }
 }
 c.write('fixtures.json',out);console.log(JSON.stringify(out));
}finally{await browser.close();}}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
