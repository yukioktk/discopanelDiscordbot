const { Client, GatewayIntentBits, Events } = require('discord.js');
const { listarServidores } = require('./discopanel');
const { criarEmbedStatus } = require('./status');
const { botoesDetalhes, tratarDetalhes } = require('./detalhes');
const { acoes, mostrarBotoes, tratarBotao } = require('./controle');
const { mostrarBotoesConsole, tratarBotaoConsole, enviarComando, enviarLogs } = require('./console');
const { mostrarServidores, tratarPlayer } = require('./player');
const { mostrarLeaderboard, tratarLeaderboard } = require('./leaderboard');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, (c) => {
  console.log(`Online como ${c.user.tag}`);
  enviarLogs(c);
});

async function tratarMensagem(message) {
  // sem "!" é comando para o console do servidor daquele canal
  if (!message.content.startsWith('!')) {
    await enviarComando(message);
    return;
  }

  const comando = message.content.slice(1);

  if (comando === 'ping') {
    await message.reply('pong');
  } else if (comando === 'status') {
    const servidores = await listarServidores();
    if (!servidores.length) {
      await message.reply('Nenhum servidor cadastrado.');
      return;
    }
    await message.channel.send({
      embeds: [await criarEmbedStatus(servidores)],
      components: botoesDetalhes(servidores),
    });
  } else if (comando === 'console') {
    await mostrarBotoesConsole(message);
  } else if (comando === 'player') {
    await mostrarServidores(message);
  } else if (comando === 'leaderboard') {
    await mostrarLeaderboard(message);
  } else if (Object.hasOwn(acoes, comando)) {
    await mostrarBotoes(message, comando); // start, stop e restart
  }
}

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  try {
    await tratarMensagem(message);
  } catch (err) {
    console.error(err);
    await message.reply('Deu erro. Veja o terminal do bot.').catch(console.error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;
  try {
    // cada função ignora o que não é dela
    await tratarPlayer(interaction);
    await tratarLeaderboard(interaction);
    if (interaction.isButton()) {
      await tratarDetalhes(interaction);
      await tratarBotaoConsole(interaction);
      await tratarBotao(interaction);
    }
  } catch (err) {
    console.error(err);
  }
});

client.login(process.env.BOT_TOKEN);