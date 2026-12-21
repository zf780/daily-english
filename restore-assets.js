/**
 * 还原音频资产（assets restore）
 *
 * 为什么需要这个脚本：
 *   GitHub 的内容接口只接受 UTF-8 文本，mp3 / pdf 这类二进制文件无法原样入库。
 *   因此仓库里存的是 base64 文本（audio-b64/ 与 使用说明.pdf.b64），
 *   跑一次本脚本即可还原出与原文件逐字节一致的 mp3 / pdf。
 *
 * 纯 Node 内置模块，零依赖、离线运行。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = __dirname;
const MANIFEST_FILE = path.join(DIR, 'assets-manifest.json');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

if (!fs.existsSync(MANIFEST_FILE)) {
  console.error('找不到 assets-manifest.json，无法还原。');
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
} catch (e) {
  console.error('assets-manifest.json 解析失败:', e.message);
  process.exit(1);
}

if (!Array.isArray(manifest) || !manifest.length) {
  console.error('assets-manifest.json 内容为空。');
  process.exit(1);
}

console.log('正在还原音频资产，共 ' + manifest.length + ' 个文件...\n');

let ok = 0, skipped = 0, bad = 0, missing = 0;

for (const item of manifest) {
  const src = path.join(DIR, item.b64);
  const dst = path.join(DIR, item.path);

  if (!fs.existsSync(src)) {
    missing++;
    console.log('  [缺失] ' + item.b64);
    continue;
  }

  // 已还原且校验一致 -> 跳过（可重复执行）
  if (fs.existsSync(dst)) {
    const cur = fs.readFileSync(dst);
    if (sha256(cur) === item.sha256) { skipped++; continue; }
  }

  let buf;
  try {
    buf = Buffer.from(fs.readFileSync(src, 'utf8').replace(/\s+/g, ''), 'base64');
  } catch (e) {
    bad++;
    console.log('  [失败] ' + item.b64 + ' -> ' + e.message);
    continue;
  }

  if (sha256(buf) !== item.sha256) {
    bad++;
    console.log('  [校验不符] ' + item.path);
    continue;
  }

  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, buf);
  ok++;
}

console.log('\n还原完成：新增 ' + ok + ' 个，已存在 ' + skipped + ' 个，校验不符 ' + bad + ' 个，缺失 ' + missing + ' 个。');

if (bad || missing) {
  console.log('有文件未能还原，请重新下载仓库后再试。');
  process.exit(1);
}
console.log('现在可以双击「启动每日一句英语.cmd」体验全部 5 个音色。');
