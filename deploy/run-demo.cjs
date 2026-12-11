'use strict';
/**
 * 用仓库里的示例数据启动光影云，给别人看效果用。
 *   node deploy/run-demo.cjs          第一次会把 demo-data/ 复制到 backend/data/demo/，之后沿用
 *   node deploy/run-demo.cjs --reset  丢掉改动，重新从 demo-data/ 复制
 * 需要先在 backend/ 下打好包（mvn -s maven-settings.xml -DskipTests package），fronted/ 下装好依赖（npm ci）。
 * 不配置模型密钥也能看全部示例；要真的分析商品、写剧本、出片，按 README 配好密钥后用 run-local.cjs。
 * 账号见 demo-data/README.md。
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'demo-data');
const dst = path.join(root, 'backend', 'data', 'demo');
const apiPort = process.env.DEMO_API_PORT || '8082';
const webPort = process.env.DEMO_WEB_PORT || '5174';

if (process.argv.includes('--reset')) {
  // 逐个文件删：Windows 的中文路径下 fs.rmSync(recursive) 会悄悄删不干净，旧库留下来会让新迁移校验失败
  const wipe = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) wipe(p);
      else fs.unlinkSync(p);
    }
    fs.rmdirSync(dir);
  };
  wipe(dst);
}
if (!fs.existsSync(path.join(dst, 'workbench.mv.db'))) {
  fs.mkdirSync(dst, { recursive: true });
  // 逐个文件复制：fs.cpSync 在 Windows 的中文路径下会漏文件
  fs.copyFileSync(path.join(src, 'workbench.mv.db'), path.join(dst, 'workbench.mv.db'));
  fs.mkdirSync(path.join(dst, 'media'), { recursive: true });
  for (const f of fs.readdirSync(path.join(src, 'media')))
    fs.copyFileSync(path.join(src, 'media', f), path.join(dst, 'media', f));
  console.log('已把示例数据复制到 backend/data/demo/');
}
const jar = path.join(root, 'backend', 'target', 'workbench-0.1.0.jar');
if (!fs.existsSync(jar)) {
  console.error('没找到 backend/target/workbench-0.1.0.jar，请先在 backend/ 下执行：mvn -s maven-settings.xml -DskipTests package');
  process.exit(1);
}
const java = spawn(
  process.env.JAVA_BIN || 'java',
  // 用相对路径：有的 Java 在 Windows 上读不了带中文的绝对路径
  ['-jar', 'target/workbench-0.1.0.jar', '--server.address=127.0.0.1', `--server.port=${apiPort}`, '--app.demo.seed=true'],
  {
    cwd: path.join(root, 'backend'),
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL:
        'jdbc:h2:file:./data/demo/workbench;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH',
      STORAGE_PATH: './data/demo/media',
    },
  },
);
const front = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', webPort, '--strictPort'],
  {
    cwd: path.join(root, 'fronted'),
    stdio: 'inherit',
    env: { ...process.env, LOCAL_API_URL: `http://127.0.0.1:${apiPort}` },
  },
);
console.log(`示例环境启动中：浏览器打开 http://127.0.0.1:${webPort}`);
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  java.kill('SIGTERM');
  front.kill('SIGTERM');
  setTimeout(() => process.exit(code), 1500);
}
java.on('error', (e) => { console.error(e.message); stop(1); });
front.on('error', (e) => { console.error(e.message); stop(1); });
java.on('exit', (code) => stop(code || 0));
front.on('exit', (code) => stop(code || 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
