const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const br=await chromium.launch({args:['--no-sandbox']});const pg=await br.newPage({viewport:{width:1280,height:1920}});
pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('file://'+__dirname+'/thumbs.html');fs.mkdirSync('thumbs',{recursive:true});
for(const [n,w,h] of [['instagram_1080x1920',1080,1920],['youtube_1280x720',1280,720],['facebook_1200x630',1200,630]]){
 const u=await pg.evaluate(([w,h])=>{drawThumb2(w,h);return document.getElementById('c').toDataURL('image/png')},[w,h]);
 fs.writeFileSync(`thumbs/v2_${n}.png`,Buffer.from(u.split(',')[1],'base64'))}
await br.close()})();
