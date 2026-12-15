const fs = require('fs');
const path = require('path');
const { ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const painel = require('./discopanel');
const { pastaDoServidor, caminhos, nomes, lerJson, buscarServidor } = require('./player');

const TOP = 10;
const escapar = (t) => t.replace(/([_*~`|\\])/g, '\\$1');
const nomeBloco = (chave) => chave.split(':')[1].replaceAll('_', ' ');
const numero = (v) => v.toLocaleString('pt-BR');
const km = (cm) => `${(cm / 100000).toFixed(1)} km`;

// cada ranking vira um campo do embed
const rankings = [
  { chave: 'deaths', titulo: '💀 Mortes', inline: true, texto: (j) => numero(j.valor) },
  { chave: 'play_time', titulo: '⏱️ Tempo de jogo', inline: true, texto: (j) => `${(j.valor / 72000).toFixed(1)} h` },
  { chave: 'mob_kills', titulo: '⚔️ Monstros mortos', inline: true, texto: (j) => numero(j.valor) },
  { chave: 'mined_total', titulo: '⛏️ Blocos quebrados (total)', inline: true, texto: (j) => numero(j.valor) },
  { chave: 'distancia', titulo: '🏃 Distância percorrida', inline: true, texto: (j) => km(j.valor) },
  { chave: 'elytra', titulo: '🪽 Distância de elytra', inline: true, texto: (j) => km(j.valor) },
  { chave: 'mined_top', titulo: '🧱 Maior bloco individual', inline: false, texto: (j) => `${j.extra}: ${numero(j.valor)}` },
];

function lerJogadores(pasta) {
  const { stats } = caminhos(pasta);
  if (!fs.existsSync(stats)) return [];
  const conhecidos = nomes(pasta);
  const ignoradas = ['minecraft:aviate_one_cm', 'minecraft:fly_one_cm', 'minecraft:fall_one_cm'];

  return fs.readdirSync(stats)
    .filter((f) => f.endsWith('.json') && !f.startsWith('00000000-0000-0000-0000-000000000000'))
    .map((f) => {
      const uuid = path.basename(f, '.json');
      const dados = lerJson(path.join(stats, f), {}).stats ?? {};
      const geral = dados['minecraft:custom'] ?? {};
      const minerados = Object.entries(dados['minecraft:mined'] ?? {}).sort((a, b) => b[1] - a[1]);
      const distancia = Object.entries(geral)
        .filter(([chave]) => chave.endsWith('_one_cm') && !ignoradas.includes(chave))
        .reduce((soma, [, v]) => soma + v, 0);

      return {
        nome: conhecidos.get(uuid) ?? uuid,
        deaths: geral['minecraft:deaths'] ?? 0,
        play_time: geral['minecraft:play_time'] ?? 0,
        mob_kills: geral['minecraft:mob_kills'] ?? 0,
        distancia,
        elytra: geral['minecraft:aviate_one_cm'] ?? 0,
        mined_total: minerados.reduce((soma, [, v]) => soma + v, 0),
        mined_top: minerados[0]?.[1] ?? 0,
        bloco_top: minerados[0] ? nomeBloco(minerados[0][0]) : '',
      };
    });
}

function campo(jogadores, r) {
  const top = jogadores
    .map((j) => ({ nome: j.nome, valor: j[r.chave], extra: j.bloco_top }))
    .filter((j) => j.valor > 0)
    .sort((a, b) => b.valor - a.valor)
    .slice(0, TOP);

  const linhas = top.map((j, i) => {
    const nome = escapar(r.inline && j.nome.length > 11 ? `${j.nome.slice(0, 10)}…` : j.nome);
    return `**${i + 1}.** ${nome} - ${r.texto(j)}`;
  });
  return { name: r.titulo, value: linhas.join('\n') || '—', inline: r.inline };
}

const menuServidores = (servidores, atual) => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder()
    .setCustomId('leaderboard:servidor')
    .setPlaceholder('Trocar de servidor')
    .addOptions(servidores.slice(0, 25).map((s) => ({
      label: s.name.slice(0, 100), value: s.id, default: s.id === atual,
    })))
);

function montarEmbed(servidor) {
  const jogadores = lerJogadores(pastaDoServidor(servidor));
  const campos = rankings.map((r) => campo(jogadores, r));
  // campo invisível: ocupa a 3ª coluna e deixa só 2 visíveis por linha
  const vazio = { name: '\u200b', value: '\u200b', inline: true };

  const embed = new EmbedBuilder()
    .setTitle('🏆 Rankings')
    .addFields(campos[0], campos[1], vazio, campos[2], campos[3], vazio, campos[4], campos[5], vazio, campos[6])
    .setFooter({ text: `Servidor: ${servidor.name}` })
    .setColor('#f1c40f');

  // ícone do servidor, se existir
  const files = [];
  const icone = path.join(pastaDoServidor(servidor), 'server-icon.png');
  if (fs.existsSync(icone)) {
    files.push(new AttachmentBuilder(icone, { name: 'icone.png' }));
    embed.setThumbnail('attachment://icone.png');
  }
  return { embed, files };
}

async function mostrarLeaderboard(message) {
  const servidores = await painel.listarServidores();
  if (!servidores.length) return message.reply('Nenhum servidor cadastrado.');
  if (servidores.length === 1) {
    const { embed, files } = montarEmbed(servidores[0]);
    return message.reply({ embeds: [embed], files, components: [menuServidores(servidores, servidores[0].id)] });
  }
  const menu = new StringSelectMenuBuilder()
    .setCustomId('leaderboard:servidor')
    .setPlaceholder('Selecione o servidor')
    .addOptions(servidores.slice(0, 25).map((s) => ({ label: s.name.slice(0, 100), value: s.id })));
  await message.reply({ content: 'Escolha o servidor:', components: [new ActionRowBuilder().addComponents(menu)] });
}

async function tratarLeaderboard(interaction) {
  if (interaction.customId !== 'leaderboard:servidor') return;
  try {
    const id = interaction.values[0];
    const servidor = await buscarServidor(id);
    const servidores = await painel.listarServidores();
    const { embed, files } = montarEmbed(servidor);
    await interaction.update({ content: null, embeds: [embed], files, components: [menuServidores(servidores, id)] });
  } catch (err) {
    console.error(err);
    await interaction.reply({ content: 'Não consegui montar o ranking.', flags: MessageFlags.Ephemeral });
  }
}

module.exports = { mostrarLeaderboard, tratarLeaderboard };