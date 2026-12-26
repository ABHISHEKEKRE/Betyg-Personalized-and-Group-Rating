// Run once: node setup.js
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const windows = process.platform === 'win32';
const at = (...parts) => path.join(__dirname, ...parts);
const venvPython = at('clustering', '.venv', windows ? 'Scripts/python.exe' : 'bin/python');

function fail(message) {
  console.error(`\nSetup stopped: ${message}`);
  process.exit(1);
}
function run(title, command, args, cwd, shell = false) {
  console.log(`\n== ${title}`);
  const result = spawnSync(command, args, { cwd, shell, stdio: 'inherit' });
  if (result.status !== 0) fail(`"${title}" failed. The reason is in the lines above.`);
}

if (Number(process.versions.node.split('.')[0]) < 20) {
  fail(`Node ${process.versions.node} is too old. Install Node 22 from https://nodejs.org`);
}

// TensorFlow needs 64-bit Python 3.10 to 3.14
function findPython() {
  const check = 'import sys; print(int((3,10) <= sys.version_info[:2] <= (3,14) and sys.maxsize > 2**32))';
  const candidates = windows
    ? [['py', '-3.12'], ['py', '-3.13'], ['py', '-3.11'], ['py', '-3.10'], ['py', '-3.14'], ['python']]
    : [['python3.12'], ['python3.13'], ['python3.11'], ['python3.10'], ['python3.14'], ['python3']];
  return candidates.find(([command, ...args]) => {
    const result = spawnSync(command, [...args, '-c', check], { encoding: 'utf8' });
    return result.status === 0 && result.stdout.trim() === '1';
  });
}

if (!fs.existsSync(venvPython)) {
  const python = findPython();
  if (!python) fail('no suitable Python found. Install 64-bit Python 3.12 from https://www.python.org/downloads/');
  run('Creating the Python environment', python[0], [...python.slice(1), '-m', 'venv', '.venv'], at('clustering'));
}
run('Installing the clustering packages (TensorFlow is large)', venvPython,
  ['-m', 'pip', 'install', '-r', 'requirements.txt'], at('clustering'));
// npm is a .cmd file on Windows, which needs a shell
run('Installing the backend', 'npm', ['ci'], at('backend'), windows);
run('Installing the frontend', 'npm', ['ci'], at('frontend'), windows);

const env = at('backend', '.env');
if (!fs.existsSync(env)) {
  const example = fs.readFileSync(at('backend', '.env.example'), 'utf8');
  fs.writeFileSync(env, example.replace(/^JWTSECRET=.*$/m, `JWTSECRET=${crypto.randomBytes(32).toString('hex')}`));
  console.log('\nCreated backend/.env');
}

// The first frontend had the TMDB token in its code. This one asks the backend, so move the token to .env.
const settings = fs.readFileSync(env, 'utf8');
const oldTmdb = at('frontend', 'src', 'utils', 'tmdb.js');
if (/^TMDB_API_KEY=[ \t]*$/m.test(settings) && fs.existsSync(oldTmdb)) {
  const token = fs.readFileSync(oldTmdb, 'utf8').match(/Authorization: `Bearer ([^`]+)`/)?.[1];
  if (token) {
    fs.writeFileSync(env, settings.replace(/^TMDB_API_KEY=[ \t]*$/m, `TMDB_API_KEY=${token}`));
    console.log('\nCopied your TMDB token from the old frontend into backend/.env');
  }
}
console.log('\nSetup finished. Fill in backend/.env, then run: node backend/check.js');
