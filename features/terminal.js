const { exec, spawn } = require('child_process');
const os = require('os');
const path = require('path');

let currentCwd = os.homedir();
let activeProcess = null;
let outputBuffer = '';

const MAX_MSG = 4000;

function chunkOutput(text) {
  const chunks = [];
  while (text.length > 0) {
    chunks.push(text.slice(0, MAX_MSG));
    text = text.slice(MAX_MSG);
  }
  return chunks.length ? chunks : [''];
}

async function sendChunked(ctx, text) {
  const chunks = chunkOutput(text);
  for (const chunk of chunks) {
    await ctx.reply('```\n' + chunk + '\n```', { parse_mode: 'Markdown' });
  }
}

function runCommand(cmd, cwd) {
  return new Promise((resolve, reject) => {
    exec(cmd, { cwd, maxBuffer: 5 * 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      const out = (stdout || '') + (stderr || '');
      if (err && !out) return reject(err);
      resolve(out);
    });
  });
}

async function handleRun(ctx) {
  const cmd = ctx.message.text.replace(/^\/run\s*/, '').trim();
  if (!cmd) return ctx.reply('Usage: /run <command>');
  try {
    const out = await runCommand(cmd, currentCwd);
    await sendChunked(ctx, out || '(no output)');
  } catch (err) {
    await ctx.reply('```\nError: ' + err.message + '\n```', { parse_mode: 'Markdown' });
  }
}

async function handleCd(ctx) {
  let target = ctx.message.text.replace(/^\/cd\s*/, '').trim();
  if (!target) return ctx.reply('Usage: /cd <path>');

  // expand ~
  if (target.startsWith('~')) {
    target = os.homedir() + target.slice(1);
  }

  // resolve relative to currentCwd
  const resolved = path.resolve(currentCwd, target);

  try {
    const out = await runCommand('cd ' + JSON.stringify(resolved) + ' && pwd', currentCwd);
    currentCwd = out.trim();
    await ctx.reply('📂 ' + currentCwd);
  } catch {
    await ctx.reply('❌ No such directory: ' + resolved);
  }
}

async function handlePwd(ctx) {
  await ctx.reply('📂 ' + currentCwd);
}

async function handleLs(ctx) {
  const arg = ctx.message.text.replace(/^\/ls\s*/, '').trim();
  const target = arg
    ? path.resolve(currentCwd, arg.startsWith('~') ? os.homedir() + arg.slice(1) : arg)
    : currentCwd;
  try {
    const out = await runCommand('ls -la ' + JSON.stringify(target), currentCwd);
    await sendChunked(ctx, out || '(empty)');
  } catch (err) {
    await ctx.reply('❌ ' + err.message);
  }
}

async function handleSpawn(ctx) {
  if (activeProcess) return ctx.reply('❌ A process is already running. /kill it first.');
  const cmd = ctx.message.text.replace(/^\/spawn\s*/, '').trim();
  if (!cmd) return ctx.reply('Usage: /spawn <command>');

  outputBuffer = '';
  activeProcess = spawn(cmd, { shell: true, cwd: currentCwd, env: process.env });

  await ctx.reply('🚀 Spawned: ' + cmd);

  const flushBuffer = async () => {
    if (!outputBuffer) return;
    const toSend = outputBuffer;
    outputBuffer = '';
    await sendChunked(ctx, toSend);
  };

  let flushTimer = null;
  const scheduleFlush = () => {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flushBuffer, 500);
  };

  activeProcess.stdout.on('data', (data) => {
    outputBuffer += data.toString();
    scheduleFlush();
  });

  activeProcess.stderr.on('data', (data) => {
    outputBuffer += data.toString();
    scheduleFlush();
  });

  activeProcess.on('close', async (code) => {
    if (flushTimer) clearTimeout(flushTimer);
    await flushBuffer();
    activeProcess = null;
    await ctx.reply('✅ Process exited with code ' + code);
  });

  activeProcess.on('error', async (err) => {
    activeProcess = null;
    await ctx.reply('❌ Process error: ' + err.message);
  });
}

async function handleSend(ctx) {
  if (!activeProcess) return ctx.reply('❌ No active process.');
  const text = ctx.message.text.replace(/^\/send\s*/, '');
  activeProcess.stdin.write(text + '\n');
  await ctx.reply('✉️ Sent.');
}

async function handleKill(ctx) {
  if (!activeProcess) return ctx.reply('❌ No active process.');
  activeProcess.kill('SIGTERM');
  await ctx.reply('🔴 SIGTERM sent.');
}

async function handleStatus(ctx) {
  const processStatus = activeProcess ? '🟢 Running' : '⚫ None';
  await ctx.reply('📂 CWD: ' + currentCwd + '\n🖥 Process: ' + processStatus);
}

async function handleShelp(ctx) {
  await ctx.reply(
    '*SSH Bot Commands*\n\n' +
    '/run <cmd> — execute a shell command\n' +
    '/cd <path> — change directory (supports ~, relative, absolute)\n' +
    '/pwd — show current directory\n' +
    '/ls [path] — list directory contents\n' +
    '/spawn <cmd> — spawn interactive process (streams output)\n' +
    '/send <text> — send text to active process stdin\n' +
    '/kill — SIGTERM the active process\n' +
    '/status — show cwd and process state\n' +
    '/shelp — show this help\n\n' +
    '_Any bare text (no slash) runs as a shell command._',
    { parse_mode: 'Markdown' }
  );
}

async function handleBareText(ctx) {
  const cmd = ctx.message.text.trim();
  try {
    const out = await runCommand(cmd, currentCwd);
    await sendChunked(ctx, out || '(no output)');
  } catch (err) {
    await ctx.reply('```\nError: ' + err.message + '\n```', { parse_mode: 'Markdown' });
  }
}

module.exports = {
  handleRun,
  handleCd,
  handlePwd,
  handleLs,
  handleSpawn,
  handleSend,
  handleKill,
  handleStatus,
  handleShelp,
  handleBareText,
};
