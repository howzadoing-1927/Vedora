const c=require('./core.cjs');const g=require('./grade.cjs');
async function main(){
 if(process.env.ALLOW_LIVE_PYQ_TEST!=='1')throw new Error('Live-test authorization required');
 if(c.fs.existsSync(c.path.join(c.DIR,'calibration.json')))throw new Error('Calibration already recorded');
 const m=c.read('manifest.json');const rows=[];const record=row=>{const i=rows.findIndex(a=>a.userId===row.userId&&a.startedAt===row.startedAt);if(i<0)rows.push(row);else rows[i]=row;c.write('calibration.json',rows);};
 c.write('calibration-window.json',{startedAt:new Date().toISOString(),baseReservationInr:100});
 for(const [index,kind] of [[980,'short'],[981,'short'],[982,'full']]){const row=await g.submit(m.users[index],index,kind,record);console.log(JSON.stringify({kind,status:row.finalStatus,submitMs:row.submitMs,completionMs:row.completionMs,reportValid:row.reportValid,scoreSanity:row.scoreSanity,score:row.scoreEarned,possible:row.scorePossible}));if(row.finalStatus!=='COMPLETED')break;}
 c.write('calibration-window.json',{...c.read('calibration-window.json'),finishedAt:new Date().toISOString()});
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
