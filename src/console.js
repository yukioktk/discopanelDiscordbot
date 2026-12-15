const fs = require('fs');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits } = require('discord.js');
const painel = require('./discopanel');

const ARQUIVO = 'consoles.json'; // guarda { idDoServidor: idDoCanal }
const ligacoes = fs.existsSync(ARQUIVO) ? JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) : {};
const vistos = {};

const ehAdmin = (permissoes) => permissoes?.has(PermissionFlagsBits.Administrator);
const salvar = () => fs.writeFileSync(ARQUIVO, JSON.stringify(ligacoes, null, 2));

async function mostrarBotoesConsole(message) {
  if (!ehAdmin(message.member?.permissions)) return message.reply('Apenas administradores.');
  const servidores = (await painel.listarServidores()).slice(0, 20);

  const botoes = servidores.map((s) => new ButtonBuilder()
    .setCustomId(`console:${s.id}`)
    .setLabel(s.name.slice(0, 80))
    .setStyle(ligacoes[s.id] === message.channelId ? ButtonStyle.Success : ButtonStyle.Primary));
  const linhas = [];
  for (let i = 0; i < botoes.length; i += 5) {
    linhas.push(new ActionRowBuilder().addComponents(botoes.slice(i, i + 5)));
  }
  linhas.push(new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId('console:nenhum')
    .setLabel('Desligar console deste canal')
    .setStyle(ButtonStyle.Danger)));

  await message.reply({ content: 'Qual console deve aparecer neste canal?', components: linhas });
}

async function tratarBotaoConsole(interaction) {
  const [acao, id] = interaction.customId.split(':');
  if (acao !== 'console') return;
  if (!ehAdmin(interaction.memberPermissions)) {
    return interaction.reply({ content: 'Apenas administradores.', flags: MessageFlags.Ephemeral });
  }
  // um canal mostra um servidor só
  for (const outro in ligacoes) {
    if (ligacoes[outro] === interaction.channelId) delete ligacoes[outro];
  }
  if (id !== 'nenhum') ligacoes[id] = interaction.channelId;
  salvar();
  await interaction.reply(id === 'nenhum' ? 'Console desligado.' : 'Console ligado a este canal.');
}

async function enviarComando(message) {
  const id = Object.keys(ligacoes).find((k) => ligacoes[k] === message.channelId);
  if (!id) return;
  const r = await painel.comando(id, message.content);
  if (!r.success) return message.reply(r.error || 'O comando falhou.');
}

const limpar = (texto) => texto
  .replace(/\x1b\[[0-9;]*m/g, '') // cores do terminal
  .replace(/§./g, '')             // cores do Minecraft
  .replaceAll('```', "'''")
  .trimEnd();

async function enviarLogs(client) {
  for (const [id, canalId] of Object.entries(ligacoes)) {
    try {
      const logs = await painel.buscarLogs(id);
      const chaves = logs.map((l) => `${l.timestamp}|${l.message}`);
      // na primeira leitura só memoriza, para não repetir o histórico
      const novas = vistos[id] ? logs.filter((_, i) => !vistos[id].has(chaves[i])) : [];
      vistos[id] = new Set(chaves);
      if (!novas.length) continue;

      const texto = novas.map((l) => limpar(l.message ?? '')).filter(Boolean).join('\n');
        if (!texto) continue;
      const canal = await client.channels.fetch(canalId);
      for (let i = 0; i < texto.length; i += 1900) {
        await canal.send(`\`\`\`\n${texto.slice(i, i + 1900)}\n\`\`\``);
      }
    } catch (err) {
      console.error('Erro nos logs:', err.message);
    }
  }
  setTimeout(() => enviarLogs(client), 2000);
}

module.exports = { mostrarBotoesConsole, tratarBotaoConsole, enviarComando, enviarLogs };