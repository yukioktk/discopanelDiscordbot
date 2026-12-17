const { Client, GatewayIntentBits, Events } = require('discord.js');
const { listarServidores } = require('./discopanel');
const { criarEmbedStatus } = require('./status');
const { botoesDetalhes, tratarDetalhes } = require('./detalhes');
const { acoes, mostrarBotoes, tratarBotao } = require('./controle');
const { mostrarBotoesConsole, tratarBotaoConsole, enviarComando, enviarLogs } = require('./console');
const { mostrarServidores, tratarPlayer } = require('./player');
const { mostrarLeaderboard, tratarLeaderboard } = require('./leaderboard');
const { mostrarBotoesPonte, tratarBotaoPonte, enviarParaJogo, sincronizarPonte } = require('./ponte');
const { avisarQuandoIniciar, vigiarInicio } = require('./avisoInicio');
const { mostrarIp } = require('./ip');
const { mostrarBtop } = require('./btop');
const { mostrarHelp } = require('./help');
const { iniciarPresenca } = require('./presenca');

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
  sincronizarPonte(c);
  vigiarInicio(c);
  iniciarPresenca(c);
});

async function tratarMensagem(message) {
  // sem "!": comando para o console do canal (se for console) e/ou chat para a ponte (se for ponte)
  if (!message.content.startsWith('!')) {
    await enviarComando(message);
    await enviarParaJogo(message);
    return;
  }

  const comando = message.content.slice(1);

  if (comando === 'ping') {
    const resposta = await message.reply('Calculando...');
    const discord = resposta.createdTimestamp - message.createdTimestamp;

    let painel;
    const t = Date.now();
    try {
      await listarServidores();
      painel = `${Date.now() - t}ms`;
    } catch {
      painel = 'fora do ar';
    }

    await resposta.edit(
      `Pong!\nDiscord (ida e volta): **${discord}ms**\nGateway: **${Math.round(client.ws.ping)}ms**\nDiscoPanel: **${painel}**`
    );
  } else if (comando === 'help') {
    await mostrarHelp(message);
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
  } else if (comando === 'ip') {
    await mostrarIp(message);
  } else if (comando === 'btop') {
    await mostrarBtop(message);
  } else if (comando === 'console') {
    await mostrarBotoesConsole(message);
  } else if (comando === 'ponte') {
    await mostrarBotoesPonte(message);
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
      await tratarBotaoPonte(interaction);

      // start/restart: depois que o servidor iniciar, avisa neste canal
      const iniciar = interaction.customId.match(/^(start|restart):(.+)$/);
      if (iniciar) await avisarQuandoIniciar(iniciar[2], interaction.channelId);

      await tratarBotao(interaction);
    }
  } catch (err) {
    console.error(err);
  }
});

client.login(process.env.BOT_TOKEN);