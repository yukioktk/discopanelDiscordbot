const fs = require('node:fs');
const path = require('node:path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const painel = require('./discopanel');

const ARQUIVO = path.join(__dirname, '..', 'pontes.json');
const ARQUIVO_CONSOLES = path.join(__dirname, '..', 'consoles.json');

function ler(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return {}; }
}
const lerPontes = () => ler(ARQUIVO); // { serverId: channelId }  (vários servidores podem usar o mesmo canal)
const salvarPontes = (d) => fs.writeFileSync(ARQUIVO, JSON.stringify(d, null, 2));

// nome dos servidores (cache curto)
let cacheServidores = { quando: 0, lista: [] };
async function servidores() {
  if (Date.now() - cacheServidores.quando > 30_000) {
    cacheServidores = { quando: Date.now(), lista: await painel.listarServidores() };
  }
  return cacheServidores.lista;
}

// ---------- Minecraft -> Discord ----------
const CORES = {
  entrou: 0x57f287,    // verde
  saiu: 0xed4245,      // vermelho
  conquista: 0xfee75c, // amarelo
  morte: 0x2b2d31,     // escuro
};

const limpar = (t) => t.replace(/\x1b\[[0-9;]*m/g, '').replace(/§./g, '').trimEnd();
const escapar = (t) => t.replace(/([_*~`|\\])/g, '\\$1');
const cabeca = (nome, tam = 64) => `https://mc-heads.net/avatar/${encodeURIComponent(nome)}/${tam}`;

// começo das mensagens de morte do Minecraft (en_us)
const MORTE = /^(was |fell |drowned|burned|blew up|hit the ground|starved|suffocated|withered|died|tried to|went up in flames|walked into|experienced kinetic|discovered the floor|froze to death|didn't want|left the confines|ran out of|got finished|swam |fell out|squished|death\.)/;

// nomes de jogadores conhecidos (usercache.json), para não confundir pet/mob com jogador
const nomesCache = new Map(); // serverId -> { quando, nomes:Set }
async function nomesConhecidos(serverId) {
  const c = nomesCache.get(serverId);
  if (c && Date.now() - c.quando < 60_000) return c.nomes;
  const nomes = new Set();
  try {
    const s = (await servidores()).find((x) => x.id === serverId);
    const pasta = path.join(process.env.DISCOPANEL_DATA, 'servers', path.basename(s.dataPath));
    for (const j of JSON.parse(fs.readFileSync(path.join(pasta, 'usercache.json'), 'utf8'))) nomes.add(j.name);
  } catch { /* sem usercache: mortes não serão detectadas */ }
  nomesCache.set(serverId, { quando: Date.now(), nomes });
  return nomes;
}

// devolve { chat: { jogador, texto } } | { embed: EmbedBuilder } | null
function traduzir(linha, conhecidos) {
  let m;
  const base = linha.match(/\]: (?:\[Not Secure\] )?(?:System chat: )?(.+)$/);
  if (!base) return null;
  const corpo = base[1];

  if ((m = corpo.match(/^<([^>]+)> (.+)$/))) return { chat: { jogador: m[1], texto: m[2] } };

  const embed = (tipo, nome, texto) => ({
    embed: new EmbedBuilder().setColor(CORES[tipo]).setAuthor(
      nome ? { name: texto, iconURL: cabeca(nome) } : { name: texto }
    ),
  });

  if ((m = corpo.match(/^(\S+) joined the game$/))) return embed('entrou', m[1], `${m[1]} joined the server`);
  if ((m = corpo.match(/^(\S+) left the game$/))) return embed('saiu', m[1], `${m[1]} left the server`);
  if ((m = corpo.match(/^(\S+) has (?:made the advancement|completed the challenge|reached the goal) \[(.+)\]$/))) {
    const verbo = corpo.includes('completed the challenge') ? 'completed the challenge'
      : corpo.includes('reached the goal') ? 'reached the goal' : 'made the advancement';
    return embed('conquista', m[1], `${m[1]} has ${verbo} ${m[2]}!`);
  }

  // morte: "<jogador conhecido> <mensagem de morte>"
  m = corpo.match(/^(\S+) (.+)$/);
  if (m && conhecidos.has(m[1]) && MORTE.test(m[2])) return embed('morte', m[1], corpo);

  return null;
}

// ---------- Webhooks (mostram o nome e a skin do jogador no Discord) ----------
const NOME_WEBHOOK = 'Ponte Minecraft';
const webhooks = new Map(); // canalId -> { webhook, ate }  (webhook null = sem permissão, tenta de novo depois)

async function obterWebhook(client, canal) {
  const guardado = webhooks.get(canal.id);
  if (guardado && Date.now() < guardado.ate) return guardado.webhook;

  let webhook = null;
  try {
    if (typeof canal.fetchWebhooks === 'function') {
      const lista = await canal.fetchWebhooks();
      webhook = lista.find((w) => w.owner?.id === client.user.id && w.name === NOME_WEBHOOK && w.token) ?? null;
      if (!webhook) webhook = await canal.createWebhook({ name: NOME_WEBHOOK });
    }
  } catch (err) {
    console.error('[ponte] sem webhook neste canal (falta a permissão Gerenciar Webhooks?):', err.message);
  }
  // com webhook: guarda por 1 hora; sem: tenta de novo em 5 minutos
  webhooks.set(canal.id, { webhook, ate: Date.now() + (webhook ? 3_600_000 : 300_000) });
  return webhook;
}

async function enviarChat(webhook, { jogador, texto }, servidor) {
  const usuario = (servidor ? `${jogador} [${servidor}]` : jogador).slice(0, 80);
  await webhook.send({
    content: texto.slice(0, 2000),
    username: usuario,
    avatarURL: cabeca(jogador, 128),
    allowedMentions: { parse: [] },
  });
}

// ---------- Configuração (!ponte) ----------
function montarBotoes(lista, pontes, canalId) {
  const botoes = lista.map((s) => {
    const ligado = pontes[s.id] === canalId;
    return new ButtonBuilder()
      .setCustomId(`ponte:${s.id}`)
      .setLabel(`${s.name}${ligado ? ' ✅' : ''}`)
      .setStyle(ligado ? ButtonStyle.Success : ButtonStyle.Secondary);
  });
  botoes.push(
    new ButtonBuilder().setCustomId('ponte:nenhum').setLabel('Desligar todos deste canal').setStyle(ButtonStyle.Danger)
  );
  const linhas = [];
  for (let i = 0; i < botoes.length; i += 5) {
    linhas.push(new ActionRowBuilder().addComponents(botoes.slice(i, i + 5)));
  }
  return linhas;
}

function textoPonte(lista, pontes, canalId) {
  const ligados = lista.filter((s) => pontes[s.id] === canalId).map((s) => `**${s.name}**`);
  return 'Clique nos servidores para **ligar/desligar** a ponte com este canal (pode ser mais de um).\n'
    + (ligados.length ? `Ligados agora: ${ligados.join(', ')}` : 'Nenhum servidor ligado a este canal.');
}

async function mostrarBotoesPonte(message) {
  if (!message.member?.permissions.has(PermissionFlagsBits.Administrator)) {
    return message.reply('Só administradores podem configurar a ponte.');
  }
  cacheServidores.quando = 0;
  const lista = await servidores();
  const pontes = lerPontes();
  await message.reply({
    content: textoPonte(lista, pontes, message.channelId),
    components: montarBotoes(lista, pontes, message.channelId),
  });
}

async function tratarBotaoPonte(interaction) {
  if (!interaction.customId.startsWith('ponte:')) return false;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: 'Só administradores.', flags: MessageFlags.Ephemeral });
    return true;
  }

  const alvo = interaction.customId.slice('ponte:'.length);
  const pontes = lerPontes();
  const canal = interaction.channelId;

  if (alvo !== 'nenhum' && Object.values(ler(ARQUIVO_CONSOLES)).includes(canal)) {
    await interaction.reply({
      content: '❌ Este canal já é um console. Use outro canal para a ponte.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (alvo === 'nenhum') {
    for (const id of Object.keys(pontes)) if (pontes[id] === canal) delete pontes[id];
  } else if (pontes[alvo] === canal) {
    delete pontes[alvo];          // já estava ligado aqui: desliga
  } else {
    pontes[alvo] = canal;         // liga (um servidor fala com um canal só; se estava em outro, muda para este)
  }
  salvarPontes(pontes);

  cacheServidores.quando = 0;
  const lista = await servidores();
  await interaction.update({
    content: textoPonte(lista, pontes, canal),
    components: montarBotoes(lista, pontes, canal),
  });
  return true;
}

// ---------- Discord -> Minecraft ----------
async function enviarParaJogo(message) {
  const pontes = lerPontes();
  const alvos = Object.keys(pontes).filter((id) => pontes[id] === message.channelId);
  if (!alvos.length) return;

  const nome = (message.member?.displayName ?? message.author.username)
    .replace(/[\u0000-\u001f\u007f]/g, '');
  let texto = message.cleanContent
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (message.attachments.size) texto = `${texto} [anexo]`.trim();
  if (!texto) return;
  if (texto.length > 256) texto = texto.slice(0, 253) + '...';

  const json = JSON.stringify([
    { text: '[Discord] ', color: 'blue' },
    { text: nome, color: 'white' },
    { text: `: ${texto}`, color: 'gray' },
  ]);

  // manda para todos os servidores ligados a este canal; só marca ❌ se nenhum recebeu
  const resultados = await Promise.all(alvos.map(async (id) => {
    try { return (await painel.comando(id, `tellraw @a ${json}`)).success; } catch { return false; }
  }));
  if (!resultados.some(Boolean)) await message.react('❌').catch(() => {});
}

// ---------- Minecraft -> Discord (polling) ----------
const vistos = new Map();

function sincronizarPonte(client) {
  setInterval(async () => {
    const pontes = lerPontes();
    for (const [serverId, canalId] of Object.entries(pontes)) {
      try {
        const logs = await painel.buscarLogs(serverId);
        const primeira = !vistos.has(serverId);
        const set = vistos.get(serverId) ?? new Set();
        vistos.set(serverId, set);
        const conhecidos = await nomesConhecidos(serverId);

        const itens = [];
        for (const l of logs) {
          const chave = `${l.timestamp}|${l.message}`;
          if (set.has(chave)) continue;
          set.add(chave);
          if (primeira) continue;
          const t = traduzir(limpar(l.message), conhecidos);
          if (t) itens.push(t);
        }
        if (set.size > 5000) {
          const manter = [...set].slice(-2000);
          set.clear();
          manter.forEach((c) => set.add(c));
        }
        if (!itens.length) continue;

        const canal = await client.channels.fetch(canalId).catch(() => null);
        if (!canal) continue;
        const opcoes = { allowedMentions: { parse: [] } };

        // se mais de um servidor usa este canal, identifica de qual veio
        const multi = Object.values(pontes).filter((c) => c === canalId).length > 1;
        const nomeServidor = multi ? (await servidores()).find((s) => s.id === serverId)?.name ?? 'server' : null;

        const webhook = await obterWebhook(client, canal);

        let texto = '';
        let embeds = [];
        const enviarTexto = async () => { if (texto) { await canal.send({ content: texto, ...opcoes }); texto = ''; } };
        const enviarEmbeds = async () => { if (embeds.length) { await canal.send({ embeds, ...opcoes }); embeds = []; } };

        for (const it of itens) {
          if (it.chat) {
            await enviarEmbeds();
            let enviado = false;
            if (webhook) {
              await enviarTexto(); // mantém a ordem das mensagens
              try {
                await enviarChat(webhook, it.chat, nomeServidor);
                enviado = true;
              } catch (err) {
                console.error('[ponte] falha no webhook, usando o bot:', err.message);
                webhooks.delete(canal.id); // pode ter sido apagado: recria na próxima
              }
            }
            if (!enviado) {
              // sem webhook: mensagem do próprio bot, como antes
              const linha = `${multi ? `**[${escapar(nomeServidor)}]** ` : ''}**${escapar(it.chat.jogador)}**: ${it.chat.texto}`;
              if ((texto + '\n' + linha).length > 1900) await enviarTexto();
              texto += (texto ? '\n' : '') + linha;
            }
          } else {
            await enviarTexto();
            if (multi) it.embed.setFooter({ text: nomeServidor });
            embeds.push(it.embed);
            if (embeds.length === 10) await enviarEmbeds();
          }
        }
        await enviarTexto();
        await enviarEmbeds();
      } catch (err) {
        if (!/fetch|ECONN|status/i.test(err.message)) console.error('[ponte]', err.message);
      }
    }
  }, 2000);
}

module.exports = { mostrarBotoesPonte, tratarBotaoPonte, enviarParaJogo, sincronizarPonte };