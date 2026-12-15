const {chromium}=require('playwright');const fs=require('fs');
// usage: node render.js outdir start end step   |   node render.js outdir list f1,f2,...
(async()=>{
 const [,,out,a,b,c]=process.argv;fs.mkdirSync(out,{recursive:true});
 const br=await chromium.launch({args:['--no-sandbox']});const pg=await br.newPage({viewport:{width:1080,height:1920}});
 pg.on('pageerror',e=>console.log('PAGEERR',e.message));pg.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text())});
 await pg.goto('file://'+__dirname+'/index.html');
 await pg.evaluate(a=>setAmp(a),JSON.parse(fs.readFileSync(__dirname+'/amp.json')));
 let frames=[];if(a==='list')frames=b.split(',').map(Number);else{const s=+a,e=+b,st=+(c||1);for(let f=s;f<e;f+=st)frames.push(f)}
 const q=process.argv[6]==='png';
 for(const f of frames){const url=await pg.evaluate(f=>{render(f);return document.getElementById('c').toDataURL('image/jpeg',.93)},f);
  fs.writeFileSync(`${out}/f${String(f).padStart(5,'0')}.jpg`,Buffer.from(url.split(',')[1],'base64'))}
 await br.close();
})();
