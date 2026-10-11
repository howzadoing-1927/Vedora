const fs=require('node:fs');const os=require('node:os');
function memoryPercent(){
  try{const info=fs.readFileSync('/proc/meminfo','utf8');const available=Number(info.match(/^MemAvailable:\s+(\d+)/m)[1])*1024;return 100*(1-available/os.totalmem());}
  catch{return 100*(1-os.freemem()/os.totalmem());}
}
module.exports={memoryPercent};
