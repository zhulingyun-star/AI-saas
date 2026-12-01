'use strict';
const {spawn} = require('node:child_process');
const path = require('node:path');
const root=path.resolve(__dirname,'..');
const apiPort=process.env.LOCAL_API_PORT||'8081';
const useBackup = process.argv.includes('--backup');
const modelArgs = useBackup
  ? ['--spring.profiles.active=upstream', '--spring.config.additional-location=optional:file:./upstream.env[.properties]']
  : ['--spring.profiles.active=default', '--spring.config.additional-location=optional:file:./silvamux.env[.properties]'];
const java=spawn('java',['-jar','target/workbench-0.1.0.jar','--server.address=127.0.0.1',`--server.port=${apiPort}`,...modelArgs,`--app.ffmpeg=${process.env.FFMPEG_PATH||'ffmpeg'}`,`--app.ffprobe=${process.env.FFPROBE_PATH||'ffprobe'}`],{cwd:path.join(root,'backend'),stdio:'inherit'});
const front=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort'],{cwd:path.join(root,'fronted'),stdio:'inherit',env:{...process.env,LOCAL_API_URL:`http://127.0.0.1:${apiPort}`}});
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;java.kill('SIGTERM');front.kill('SIGTERM');setTimeout(()=>process.exit(code),1500);}
java.on('error',e=>{console.error(e.message);stop(1);});front.on('error',e=>{console.error(e.message);stop(1);});
java.on('exit',code=>stop(code||0));front.on('exit',code=>stop(code||0));
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
