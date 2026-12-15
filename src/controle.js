const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const painel = require('./discopanel');

const acoes = {
  start: { verbo: 'iniciar', estilo: ButtonStyle.Primary, executar: painel.ligar, feito: 'Iniciando' },
  stop: { verbo: 'parar', estilo: ButtonStyle.Danger, executar: painel.parar, feito: 'Parando' },
  restart: { verbo: 'reiniciar', estilo: ButtonStyle.Secondary, executar: painel.reiniciar, feito: 'Reiniciando' },
};

const estaDesligado = (s) =>
  ['SERVER_STATUS_STOPPED', 'SERVER_STATUS_ERROR'].includes(s.status);

async function mostrarBotoes(message, acao) {
  const { verbo, estilo } = acoes[acao];
  const servidores = await painel.listarServidores();
  if (!servidores.length) return message.reply('Nenhum servidor cadastrado.');

  // o Discord aceita no máximo 5 botões por linha e 5 linhas
  const linhas = [];
  for (let i = 0; i < Math.min(servidores.length, 25); i += 5) {
    linhas.push(new ActionRowBuilder().addComponents(
      servidores.slice(i, i + 5).map((s) => {
        const disponivel = (acao === 'start') === estaDesligado(s);
        return new ButtonBuilder()
          .setCustomId(`${acao}:${s.id}`)
          .setLabel(s.name.slice(0, 80))
          .setStyle(disponivel ? estilo : ButtonStyle.Secondary)
          .setDisabled(!disponivel);
      })
    ));
  }
  await message.reply({ content: `Qual servidor deseja ${verbo}?`, components: linhas });
}

async function tratarBotao(interaction) {
  const [acao, id] = interaction.customId.split(':');
  if (!acoes[acao]) return;

  // avisa o Discord que a resposta vai demorar
  await interaction.deferReply();
  try {
    const servidor = (await painel.listarServidores()).find((s) => s.id === id);
    if (!servidor) return interaction.editReply('Servidor não encontrado.');
    if ((acao === 'start') !== estaDesligado(servidor)) {
      return interaction.editReply(`Não dá para ${acoes[acao].verbo} ${servidor.name} agora.`);
    }
    await acoes[acao].executar(id);
    await interaction.editReply(`${acoes[acao].feito} ${servidor.name}...`);
  } catch (err) {
    console.error(err);
    await interaction.editReply('Não consegui falar com o DiscoPanel.');
  }
}

module.exports = { acoes, mostrarBotoes, tratarBotao };