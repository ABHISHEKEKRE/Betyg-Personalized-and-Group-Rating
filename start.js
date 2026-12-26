// Starts the clustering server, the backend and the frontend together. Stop with Ctrl+C.
// node start.js         uses your real Atlas database and Pinecone index
// node start.js --demo  uses a test database on this computer, and no Pinecone
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const at = (...parts) => path.join(__dirname, ...parts);
const python = at('clustering', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const vite = at('frontend', 'node_modules', 'vite', 'bin', 'vite.js');

const demo = process.argv.includes('--demo');

const parts = [
  { name: 'cluster ', port: 8000, command: python, args: ['server.py'], cwd: at('clustering'), url: 'http://127.0.0.1:8000/healthz' },
  { name: 'backend ', port: 7001, command: process.execPath, args: demo ? ['local.js', '--demo'] : ['local.js'], cwd: at('backend'), url: 'http://127.0.0.1:7001/healthz' },
  { name: 'frontend', port: 5173, command: process.execPath, args: [vite, '--host', '127.0.0.1', '--port', '5173', '--strictPort'], cwd: at('frontend'), url: 'http://127.0.0.1:5173/' }
];

const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  // On Windows, Ctrl+C already reaches every part, and kill() would cut the database off mid-shutdown
  const wait = process.platform === 'win32' ? 2000 : 0;
  setTimeout(() => children.forEach((child) => child.kill()), wait);
  setTimeout(() => process.exit(code), wait + 3000);
}
process.on('SIGINT', () => { console.log('\nStopping...'); stop(0); });
process.on('SIGTERM', () => stop(0));

const portInUse = (port) => new Promise((resolve) => {
  const socket = net.connect(port, '127.0.0.1');
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

function launch({ name, command, args, cwd }, pineconeKey) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1', TF_CPP_MIN_LOG_LEVEL: '2', PINECONE_API_KEY: pineconeKey, VITE_API_URL: 'http://localhost:7001' }
  });
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8');
    stream.on('data', (text) => {
      const lines = (rest + text).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) if (line.trim()) console.log(`[${name}] ${line}`);
    });
  }
  child.on('error', (error) => { console.error(`[${name}] ${error.message}`); stop(1); });
  child.on('exit', (code) => {
    if (stopping) return;
    console.error(`\nThe ${name.trim()} part stopped (code ${code}). The reason is in its lines above.`);
    stop(1);
  });
  children.push(child);
}

async function ready(url) {
  while (!stopping) {
    try {
      if ((await fetch(url)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function main() {
  if (!fs.existsSync(python) || !fs.existsSync(vite) || !fs.existsSync(at('backend', '.env'))) {
    console.error('Setup has not finished yet. Run this first: node setup.js');
    process.exit(1);
  }
  const settings = require(at('backend', 'node_modules', 'dotenv')).parse(fs.readFileSync(at('backend', '.env')));
  if (!demo && !settings.MONGO_URI) {
    console.error('MONGO_URI is empty in backend/.env. Paste your Atlas connection string there first.');
    process.exit(1);
  }
  // Demo users must never end up in the real Pinecone index
  const pineconeKey = demo ? '' : settings.PINECONE_API_KEY || '';
  if (!demo && !pineconeKey) console.warn('WARNING: PINECONE_API_KEY is empty in backend/.env, so Pinecone will not be updated.');

  if (!settings.TMDB_API_KEY) console.warn('WARNING: TMDB_API_KEY is empty in backend/.env, so the home page and search will show no movies.');
  if (!settings.OMDBAPI) console.warn('WARNING: OMDBAPI is empty in backend/.env, so you can only rate movies that are already in the database.');

  for (const { name, port } of parts) {
    if (await portInUse(port)) {
      console.error(`Port ${port} (${name.trim()}) is already in use. Close the other program or an old copy of this site, then try again.`);
      process.exit(1);
    }
  }
  parts.forEach((part) => launch(part, pineconeKey));
  await Promise.all(parts.map((part) => ready(part.url)));
  if (stopping) return;
  console.log('\n==============================================');
  console.log(' The site is ready: http://localhost:5173');
  console.log(` Database:          ${demo ? 'test database on this computer' : 'your real one, from MONGO_URI'}`);
  console.log(` Pinecone:          ${pineconeKey ? 'your real index' : 'off'}`);
  console.log(' Run clustering:    http://localhost:7001/run-clustering');
  console.log(' Stop everything:   Ctrl+C');
  console.log('==============================================\n');
}
main();
