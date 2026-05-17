require('dotenv').config();
const { Telegraf } = require('telegraf');
const {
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
} = require('./features/terminal');

const bot = new Telegraf(process.env.BOT_TOKEN);
const ALLOWED_ID = Number(process.env.MY_ACCOUNT);

function auth(ctx, next) {
  if (ctx.from?.id !== ALLOWED_ID) {
    return ctx.reply('⛔ Not authorized.');
  }
  return next();
}

bot.use(auth);

bot.command('run', handleRun);
bot.command('cd', handleCd);
bot.command('pwd', handlePwd);
bot.command('ls', handleLs);
bot.command('spawn', handleSpawn);
bot.command('send', handleSend);
bot.command('kill', handleKill);
bot.command('status', handleStatus);
bot.command('shelp', handleShelp);

bot.on('text', handleBareText);

bot.launch();
console.log('SSH bot running.');

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
