const fs = require('fs');
const path = require('path');
const nbt = require('nbt');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, EmbedBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const painel = require('./discopanel');
const { gerarImagemInventario } = require('./inventario');

// o painel informa o caminho de dentro do container; aqui montamos o caminho real
const pastaDoServidor = (s) =>
  path.join(process.env.DISCOPANEL_DATA, 'servers', path.basename(s.dataPath));

function lerJson(arquivo, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {
    return padrao;
  }
}

// Minecraft 26.1+ usa world/players/; versões anteriores, world/
function caminhos(pasta) {
  const mundo = path.join(pasta, 'world');
  const novo = fs.existsSync(path.join(mundo, 'players', 'stats'));
  return {
    stats: novo ? path.join(mundo, 'players', 'stats') : path.join(mundo, 'stats'),
    dados: novo ? path.join(mundo, 'players', 'data') : path.join(mundo, 'playerdata'),
  };
}

// o próprio servidor guarda o nome de cada UUID no usercache.json
function nomes(pasta) {
  const lista = lerJson(path.join(pasta, 'usercache.json'), []);
  return new Map(lista.map((j) => [j.uuid, j.name]));
}

function lerNivel(arquivo) {
  return new Promise((resolve) => {
    try {
      nbt.parse(fs.readFileSync(arquivo), (err, data) =>
        resolve(err ? 'indisponível' : data.value.XpLevel?.value ?? 0));
    } catch {
      resolve('indisponível'); // sem permissão ou arquivo ausente
    }
  });
}

async function buscarServidor(id) {
  const servidor = (await painel.listarServidores()).find((s) => s.id === id);
  if (!servidor) throw new Error('Servidor não encontrado');
  return servidor;
}

async function mostrarServidores(message) {
  const servidores = await painel.listarServidores();
  if (!servidores.length) return message.reply('Nenhum servidor cadastrado.');
  const menu = new StringSelectMenuBuilder()
    .setCustomId('player:servidor')
    .setPlaceholder('Selecione o servidor')
    .addOptions(servidores.slice(0, 25).map((s) => ({ label: s.name.slice(0, 100), value: s.id })));
  await message.reply({ content: 'Escolha o servidor:', components: [new ActionRowBuilder().addComponents(menu)] });
}

async function mostrarJogadores(interaction) {
  const servidor = await buscarServidor(interaction.values[0]);
  const pasta = pastaDoServidor(servidor);
  const { stats } = caminhos(pasta);
  const conhecidos = nomes(pasta);

  const uuids = fs.existsSync(stats)
    ? fs.readdirSync(stats)
      .filter((f) => f.endsWith('.json') && !f.startsWith('00000000-0000-0000-0000-000000000000'))
      .map((f) => path.basename(f, '.json'))
    : [];
  if (!uuids.length) return interaction.update({ content: 'Nenhum jogador encontrado.', components: [] });

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`player:jogador:${servidor.id}`)
    .setPlaceholder('Selecione um jogador')
    .addOptions(uuids.slice(0, 25).map((uuid) => ({ label: conhecidos.get(uuid) ?? uuid, value: uuid })));
  await interaction.update({ content: 'Escolha o jogador:', components: [new ActionRowBuilder().addComponents(menu)] });
}

function menuJogadores(serverId, pasta, atual, pagina) {
  const { stats } = caminhos(pasta);
  const conhecidos = nomes(pasta);
  const uuids = fs.readdirSync(stats)
    .filter((f) => f.endsWith('.json') && !f.startsWith('00000000-0000-0000-0000-000000000000'))
    .map((f) => path.basename(f, '.json'));

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`player:jogador:${serverId}:${pagina}`)
      .setPlaceholder('Trocar de jogador')
      .addOptions(uuids.slice(0, 25).map((uuid) => ({
        label: conhecidos.get(uuid) ?? uuid,
        value: uuid,
        default: uuid === atual,
      })))
  );
}

async function mostrarPagina(interaction, serverId, uuid, pagina) {
  // o UUID vem do Discord: confere o formato antes de usar em um caminho
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) return;

  // gerar o inventário pode demorar (na 1ª vez baixa as texturas): responde já para o Discord não expirar
  if (pagina === 'inventario') await interaction.deferUpdate();

  const servidor = await buscarServidor(serverId);
  const pasta = pastaDoServidor(servidor);
  const { stats, dados } = caminhos(pasta);
  const nome = nomes(pasta).get(uuid) ?? uuid;

  const estatisticas = lerJson(path.join(stats, `${uuid}.json`), {}).stats ?? {};
  const geral = estatisticas['minecraft:custom'] ?? {};
  const minerados = estatisticas['minecraft:mined'] ?? {};
  const valor = (chave) => geral[`minecraft:${chave}`] ?? 0;

  const embed = new EmbedBuilder()
    .setColor('#3498db')
    .setThumbnail(`https://mc-heads.net/avatar/${uuid}/256`)
    .setFooter({ text: `Servidor: ${servidor.name}` });
  let arquivos = [];

  if (pagina === 'inventario') {
    embed.setTitle(`Inventário de ${nome}`);
    try {
      const imagem = await gerarImagemInventario(path.join(dados, `${uuid}.dat`), servidor.mcVersion);
      arquivos = [new AttachmentBuilder(imagem, { name: 'inventario.png' })];
      embed.setImage('attachment://inventario.png');
    } catch (err) {
      console.error('Erro no inventário:', err.message);
      embed.setDescription('Não consegui gerar o inventário deste jogador.');
    }
  } else if (pagina === 'blocos') {
    const top = Object.entries(minerados)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([chave, total], i) => `**${i + 1}.** ${chave.split(':')[1].replaceAll('_', ' ')}: ${total}`);
    embed.setTitle(`Blocos mais quebrados de ${nome}`)
      .setDescription(top.join('\n') || 'Nenhum bloco minerado registrado.');
  } else {
    const ignorados = ['minecraft:aviate_one_cm', 'minecraft:fly_one_cm', 'minecraft:fall_one_cm'];
    const distancia = Object.entries(geral)
      .filter(([chave]) => chave.endsWith('_one_cm') && !ignorados.includes(chave))
      .reduce((soma, [, v]) => soma + v, 0) / 100;
    const quebrados = Object.values(minerados).reduce((soma, v) => soma + v, 0);
    const nivel = await lerNivel(path.join(dados, `${uuid}.dat`));
    const campo = (name, value) => ({ name, value: String(value), inline: true });

    embed.setTitle(`Estatísticas de ${nome}`).addFields(
      campo('Tempo de jogo', `${(valor('play_time') / 72000).toFixed(2)} horas`),
      campo('Nível de XP', nivel),
      campo('Mortes', valor('deaths')),
      campo('Monstros mortos', valor('mob_kills')),
      campo('Pulos', valor('jump')),
      campo('Blocos quebrados', quebrados),
      campo('Distância total percorrida', `${distancia.toFixed(2)} blocos`),
      campo('Distância com elytra', `${(valor('aviate_one_cm') / 100).toFixed(2)} blocos`),
    );
  }

  const botao = (destino, label) => new ButtonBuilder()
    .setCustomId(`player:${destino}:${serverId}:${uuid}`)
    .setLabel(label)
    .setStyle(pagina === destino ? ButtonStyle.Primary : ButtonStyle.Secondary)
    .setDisabled(pagina === destino);
  const linha = new ActionRowBuilder().addComponents(
    botao('geral', '📊 Estatísticas'),
    botao('blocos', '⛏️ Blocos quebrados'),
    botao('inventario', '🎒 Inventário'),
  );

  const resposta = {
    content: null,
    embeds: [embed],
    files: arquivos,
    attachments: [], // remove a imagem da página anterior
    components: [linha, menuJogadores(serverId, pasta, uuid, pagina)],
  };
  if (interaction.deferred) await interaction.editReply(resposta);
  else await interaction.update(resposta);
}

async function tratarPlayer(interaction) {
  const [prefixo, acao, serverId, uuid] = interaction.customId.split(':');
  if (prefixo !== 'player') return;
  try {
    if (acao === 'servidor') await mostrarJogadores(interaction);
    else if (acao === 'jogador') await mostrarPagina(interaction, serverId, interaction.values[0], uuid || 'geral');
    else await mostrarPagina(interaction, serverId, uuid, acao);
  } catch (err) {
    console.error(err);
    const aviso = { content: 'Não consegui ler os dados desse jogador.', flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(aviso).catch(() => {});
    else await interaction.reply(aviso).catch(() => {});
  }
}

module.exports = { mostrarServidores, tratarPlayer, pastaDoServidor, caminhos, nomes, lerJson, buscarServidor };