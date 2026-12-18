const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const painel = require('./discopanel');
const { criarEmbedStatus } = require('./status');
const { uptimeServidor } = require('./uptime');

const INTERVALO = 1000; // 1 segundo
const DURACAO = 3 * 60 * 1000; // 3 minutos
const ativos = new Map(); // id da mensagem -> timer

// botões "Detalhes" que ficam embaixo do !status
function botoesDetalhes(servidores) {
  const linhas = [];
  for (let i = 0; i < Math.min(servidores.length, 25); i += 5) {
    linhas.push(new ActionRowBuilder().addComponents(
      servidores.slice(i, i + 5).map((s) => new ButtonBuilder()
        .setCustomId(`detalhes:${s.id}`)
        .setLabel(`Detalhes: ${s.name}`.slice(0, 80))
        .setStyle(ButtonStyle.Secondary))
    ));
  }
  return linhas;
}

const barra = (pct) => {
  const cheios = Math.round(Math.min(100, Math.max(0, pct)) / 10);
  return '▰'.repeat(cheios) + '▱'.repeat(10 - cheios);
};

const estados = {
  SERVER_STATUS_RUNNING: '🟢 Online',
  SERVER_STATUS_UNHEALTHY: '🟠 Online (instável)',
  SERVER_STATUS_STARTING: '🟡 Iniciando',
  SERVER_STATUS_STOPPING: '🟡 Parando',
  SERVER_STATUS_RESTARTING: '🟡 Reiniciando',
  SERVER_STATUS_STOPPED: '🔴 Offline',
  SERVER_STATUS_ERROR: '🔴 Erro',
  SERVER_STATUS_PAUSED: '💤 Hibernando',
};

function embedDetalhes(s, fim, encerrado) {
  const hibernando = s.status === 'SERVER_STATUS_PAUSED';
  const online = ['SERVER_STATUS_RUNNING', 'SERVER_STATUS_UNHEALTHY'].includes(s.status);
  const loader = (s.modLoader ?? '').replace('MOD_LOADER_', '').toLowerCase();
  const embed = new EmbedBuilder()
    .setTitle(s.name)
    .setColor(online ? 0x00c853 : hibernando ? 0xfee75c : 0xff5252)
    .setDescription([
      estados[s.status] ?? s.status,
      `${loader ? `${loader} ` : ''}${s.mcVersion ?? ''} · Java ${s.javaVersion ?? '?'} · Porta ${s.port ?? 25565}`,
      encerrado ? '_Atualização ao vivo encerrada._' : `_Ao vivo, termina <t:${Math.floor(fim / 1000)}:R>_`,
    ].join('\n'));

  if (!online) return embed;

  const tps = s.tps ?? 0;
  const cpu = s.cpuPercent ?? 0;
  const memUsada = Number(s.memoryUsage ?? 0);
  const memLimite = s.memory || 1;
  const disco = Number(s.diskUsage ?? 0) / 1073741824;
  const jogadores = (s.playerSample ?? []).join(', ') || 'Ninguém online';

  return embed.addFields(
    { name: 'TPS', value: `${barra((tps / 20) * 100)} ${tps.toFixed(1)} / 20`, inline: true },
    { name: 'CPU', value: `${barra(cpu)} ${cpu.toFixed(1)}%`, inline: true },
    { name: 'Uptime', value: uptimeServidor(s) ?? '—', inline: true },
    { name: 'Memória', value: `${barra((memUsada / memLimite) * 100)} ${Math.round(memUsada)} / ${memLimite} MB`, inline: true },
    { name: 'Armazenamento', value: `${disco.toFixed(1)} GB`, inline: true },
    { name: '\u200b', value: '\u200b', inline: true },
    { name: `Jogadores (${s.playersOnline ?? 0} / ${s.maxPlayers ?? '?'})`, value: jogadores },
  );
}

const botaoVoltar = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('detalhes:voltar').setLabel('⬅ Voltar ao status').setStyle(ButtonStyle.Primary)
);

async function tratarDetalhes(interaction) {
  const [prefixo, id] = interaction.customId.split(':');
  if (prefixo !== 'detalhes') return;

  const mensagemId = interaction.message.id;
  clearInterval(ativos.get(mensagemId));
  ativos.delete(mensagemId);
  await interaction.deferUpdate();

  if (id === 'voltar') {
    const servidores = await painel.listarServidores();
    return interaction.editReply({
      embeds: [await criarEmbedStatus(servidores)],
      components: botoesDetalhes(servidores),
    });
  }

  const fim = Date.now() + DURACAO;
  let ocupado = false;

  const atualizar = async () => {
    if (ocupado) return; // não deixa duas atualizações se sobreporem
    ocupado = true;
    try {
      const servidor = (await painel.listarServidores()).find((s) => s.id === id);
      const encerrado = Date.now() >= fim;
      if (!servidor) throw new Error('Servidor não encontrado');
      await interaction.editReply({ embeds: [embedDetalhes(servidor, fim, encerrado)], components: [botaoVoltar()] });
      if (encerrado) {
        clearInterval(ativos.get(mensagemId));
        ativos.delete(mensagemId);
      }
    } catch (err) {
      console.error('Erro nos detalhes:', err.message);
      clearInterval(ativos.get(mensagemId));
      ativos.delete(mensagemId);
    } finally {
      ocupado = false;
    }
  };

  await atualizar();
  ativos.set(mensagemId, setInterval(atualizar, INTERVALO));
}

module.exports = { botoesDetalhes, tratarDetalhes };