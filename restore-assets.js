/**
 * 还原站点资产（restore assets）
 *
 * 背景：
 *   GitHub 的内容接口只接受 UTF-8 文本，mp3 / pdf 这类二进制文件无法原样入库，
 *   单次请求还有约 450KB 的体积上限，4.5MB 的主页面更是远超限制。
 *   因此仓库采用三件套：
 *     site/     站点源码（主页面已抽离内嵌音频字典，剩余 74KB，可读可 diff）
 *     assets-b64/  二进制资产的 base64 文本
 *     assets-manifest.json  清单 + SHA-256，还原时逐个校验
 *
 * 本脚本把三者还原成可直接运行的完整站点目录。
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

function fail(msg) {
  console.error('✗ ' + msg);
  process.exit(1);
}

if (!fs.existsSync(MANIFEST_FILE)) fail('找不到 assets-manifest.json');
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
} catch (e) {
  fail('assets-manifest.json 解析失败：' + e.message);
}
if (!manifest || !Array.isArray(manifest.assets)) fail('assets-manifest.json 格式不正确');

const SITE_DIR = path.join(DIR, manifest.siteDir || 'site');
console.log('正在还原站点资产...\n');

let ok = 0, skipped = 0, bad = 0, missing = 0;

// ---------- 1. 二进制资产：拼块 -> base64 解码 -> 落盘 -> 校验 ----------
for (const item of manifest.assets) {
  const dst = path.join(SITE_DIR, item.path);

  if (fs.existsSync(dst)) {
    const cur = fs.readFileSync(dst);
    if (sha256(cur) === item.sha256) { skipped++; continue; }
  }

  const parts = [];
  let missingChunk = false;
  for (const c of item.chunks) {
    const cp = path.join(DIR, c);
    if (!fs.existsSync(cp)) { console.log('  [缺失] ' + c); missingChunk = true; break; }
    parts.push(fs.readFileSync(cp, 'utf8').replace(/\s+/g, ''));
  }
  if (missingChunk) { missing++; continue; }

  let buf;
  try {
    buf = item.encoding === 'base64'
      ? Buffer.from(parts.join(''), 'base64')
      : Buffer.from(parts.join(''), 'utf8');
  } catch (e) {
    bad++; console.log('  [解码失败] ' + item.path + ' -> ' + e.message); continue;
  }

  if (sha256(buf) !== item.sha256) {
    bad++; console.log('  [校验不符] ' + item.path); continue;
  }

  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, buf);
  ok++;
}

// ---------- 2. 主页面：把抽离的 AUDIO 字典装回去 ----------
const h = manifest.html;
if (h) {
  const srcFile = path.join(DIR, h.src);
  const outFile = path.join(DIR, h.out);

  if (!fs.existsSync(srcFile)) {
    missing++; console.log('  [缺失] ' + h.src);
  } else {
    const src = fs.readFileSync(srcFile, 'utf8');
    if (!src.includes(h.placeholder)) {
      bad++; console.log('  [占位符缺失] ' + h.src + ' 里找不到 ' + h.placeholder);
    } else {
      // 用 v1 音色的 60 个 mp3 重建字典
      const dict = {};
      const voiceDir = path.join(SITE_DIR, h.audioDir);
      for (const f of fs.readdirSync(voiceDir).filter(x => x.endsWith('.mp3')).sort()) {
        const sid = parseInt(f.match(/s(\d+)\.mp3$/)[1], 10);
        dict[String(sid)] = fs.readFileSync(path.join(voiceDir, f)).toString('base64');
      }
      const stmt = 'const AUDIO = ' + JSON.stringify(dict) + ';';
      const out = src.replace(h.placeholder, stmt);
      const outBuf = Buffer.from(out, 'utf8');

      if (sha256(outBuf) !== h.sha256) {
        bad++; console.log('  [校验不符] ' + h.out + '（重建结果与原文件不一致）');
      } else {
        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        fs.writeFileSync(outFile, outBuf);
        ok++;
        console.log('  主页面已重建：' + h.out + '（' + (outBuf.length / 1024 / 1024).toFixed(2) + ' MB）');
      }
    }
  }
}

console.log('\n还原完成：新增 ' + ok + ' 个，已存在 ' + skipped + ' 个，校验不符 ' + bad + ' 个，缺失 ' + missing + ' 个。');

if (bad || missing) {
  console.log('\n有文件未能还原，请重新下载仓库后再试。');
  process.exit(1);
}
console.log('站点目录：' + SITE_DIR);
console.log('现在可以运行「启动每日一句英语.cmd」，5 个音色全部可用。');
