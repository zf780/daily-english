/**
 * 每日一句英语 · 本地服务
 * 作用：把网页的跟读录音直接写进「固定文件夹」，并自动维护《跟读记录.csv》。
 * 纯 Node 内置模块，零依赖、离线运行。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { spawn } = require('child_process');

const DIR = __dirname;
const CFG_FILE = path.join(DIR, 'config.json');
const DEFAULT_FOLDER = 'D:\\桌面\\英语跟读录音';
const DEFAULT_PORT = 8765;

function readCfg() {
  try {
    const c = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
    return { folder: c.folder || DEFAULT_FOLDER, port: c.port || DEFAULT_PORT, openBrowser: c.openBrowser !== false };
  } catch (e) {
    return { folder: DEFAULT_FOLDER, port: DEFAULT_PORT, openBrowser: true };
  }
}
function writeCfg(c) {
  fs.writeFileSync(CFG_FILE, JSON.stringify(c, null, 2), 'utf8');
}
let cfg = readCfg();
fs.mkdirSync(cfg.folder, { recursive: true });

const CSV_HEADER = '日期,句子编号,英文,中文,录音时长(秒),节奏对比,文件名\n';
function csvCell(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 60 * 1024 * 1024) { reject(new Error('文件过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function safeName(name) {
  const n = decodeURIComponent(String(name || '')).replace(/[\\/:*?"<>|]/g, '_').trim();
  return n || ('recording-' + Date.now());
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const p = parsed.pathname;

  try {
    if (p === '/api/health') {
      return json(res, 200, { ok: true, folder: cfg.folder, version: '1.0.0' });
    }

    if (p === '/api/config' && req.method === 'POST') {
      const body = await readBody(req);
      let j = {};
      try { j = JSON.parse(body.toString('utf8')); } catch (e) { return json(res, 400, { error: '参数格式错误' }); }
      if (j.folder) {
        cfg.folder = path.resolve(String(j.folder));
        fs.mkdirSync(cfg.folder, { recursive: true });
        writeCfg(cfg);
      }
      return json(res, 200, { ok: true, folder: cfg.folder });
    }

    if (p === '/api/openfolder') {
      try {
        fs.mkdirSync(cfg.folder, { recursive: true });
        spawn('explorer.exe', [cfg.folder], { detached: true, stdio: 'ignore' }).unref();
        return json(res, 200, { ok: true, folder: cfg.folder });
      } catch (e) {
        return json(res, 500, { error: String(e.message || e) });
      }
    }

    if (p === '/api/save' && req.method === 'POST') {
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { error: '空文件' });
      const fname = safeName(req.headers['x-filename']);
      let meta = {};
      try { meta = JSON.parse(decodeURIComponent(String(req.headers['x-meta'] || '{}'))); } catch (e) {}
      fs.mkdirSync(cfg.folder, { recursive: true });
      const dest = path.join(cfg.folder, fname);
      fs.writeFileSync(dest, buf);
      // 维护索引 CSV
      const csvFile = path.join(cfg.folder, '跟读记录.csv');
      let csv = '';
      try { csv = fs.readFileSync(csvFile, 'utf8'); } catch (e) {}
      if (!csv) csv = '\uFEFF' + CSV_HEADER;
      const row = [meta.date || '', meta.sid || '', meta.en || '', meta.zh || '', meta.dur || '', meta.cmp || '', fname].map(csvCell).join(',');
      fs.writeFileSync(csvFile, csv + row + '\n', 'utf8');
      return json(res, 200, { ok: true, folder: cfg.folder, file: fname, bytes: buf.length });
    }

    if (p === '/api/recordings') {
      let files = [];
      try {
        files = fs.readdirSync(cfg.folder).filter(f => /\.(webm|mp4|ogg|wav|m4a)$/i.test(f))
          .map(f => ({ name: f, size: fs.statSync(path.join(cfg.folder, f)).size, mtime: fs.statSync(path.join(cfg.folder, f)).mtimeMs }));
      } catch (e) {}
      return json(res, 200, { ok: true, folder: cfg.folder, files });
    }

    if (p === '/api/reset' && req.method === 'POST') {
      // 只清理由本程序按命名规则保存的跟读录音，不碰其它文件
      let removed = [];
      try {
        for (const f of fs.readdirSync(cfg.folder)) {
          if (/^\d{8}-\d{3}-跟读\.(mp4|webm|ogg|wav|m4a)$/i.test(f)) {
            fs.unlinkSync(path.join(cfg.folder, f));
            removed.push(f);
          }
        }
        fs.writeFileSync(path.join(cfg.folder, '跟读记录.csv'), '\uFEFF' + CSV_HEADER, 'utf8');
      } catch (e) {
        return json(res, 500, { error: String(e.message || e) });
      }
      return json(res, 200, { ok: true, folder: cfg.folder, removed: removed.length });
    }

    // 静态文件
    let file = p === '/' ? '每日一句英语.html' : decodeURIComponent(p.replace(/^\//, ''));
    const full = path.join(DIR, file);
    if (!full.startsWith(DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404');
    }
    const ext = path.extname(full).toLowerCase();
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mp3': 'audio/mpeg', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    json(res, 500, { error: String(e.message || e) });
  }
});

function listen(port, tries) {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && (tries || 0) < 10) {
      setTimeout(() => listen(port + 1, (tries || 0) + 1), 300);
    } else {
      console.error('启动失败:', e.message);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const urlStr = `http://localhost:${port}/`;
    console.log('每日一句英语 已启动');
    console.log('网页地址:', urlStr);
    console.log('录音文件夹:', cfg.folder);
    console.log('按 Ctrl+C 关闭');
    if (cfg.openBrowser) {
      setTimeout(() => {
        try {
          spawn('cmd', ['/c', 'start', '', urlStr], { detached: true, stdio: 'ignore' }).unref();
        } catch (e) {}
      }, 700);
    }
  });
}
listen(cfg.port, 0);
