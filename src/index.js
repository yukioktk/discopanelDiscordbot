const { Client, GatewayIntentBits, Events } = require('discord.js');
const { listarServidores } = require('./discopanel');
const { criarEmbedStatus } = require('./status');
const { acoes, mostrarBotoes, tratarBotao } = require('./controle');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, (c) => {
  console.log(`Online como ${c.user.tag}`);
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;

  if (message.content === '!ping') {
    await message.reply('pong');
  }

  if (message.content === '!status') {
    try {
      const servidores = await listarServidores();
      if (!servidores.length) {
        await message.reply('Nenhum servidor cadastrado.');
        return;
      }
      await message.channel.send({ embeds: [await criarEmbedStatus(servidores)] });
    } catch (err) {
      console.error(err);
      await message.reply('Não consegui obter o status dos servidores.');
    }
  }
    const comando = message.content.slice(1);
  if (message.content.startsWith('!') && Object.hasOwn(acoes, comando)) {
    try {
      await mostrarBotoes(message, comando);
    } catch (err) {
      console.error(err);
      await message.reply('Não consegui falar com o DiscoPanel.');
    }
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton()) await tratarBotao(interaction);
});

client.login(process.env.BOT_TOKEN);