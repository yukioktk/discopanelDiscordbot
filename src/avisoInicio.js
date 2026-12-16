const { EmbedBuilder } = require('discord.js');
const painel = require('./discopanel');

const pendentes = new Map(); // serverId -> { canalId, vistos, expira }
const chave = (l) => `${l.timestamp}|${l.message}`;
const limpar = (t) => t.replace(/\x1b\[[0-9;]*m/g, '').replace(/§./g, '');

// chamado quando alguém clica em start/restart
async function avisarQuandoIniciar(serverId, canalId) {
  let vistos = new Set();
  try {
    vistos = new Set((await painel.buscarLogs(serverId)).map(chave)); // ignora o que já existe no log
  } catch { /* servidor desligado: sem log ainda */ }
  pendentes.set(serverId, { canalId, vistos, expira: Date.now() + 10 * 60_000 });
}

function vigiarInicio(client) {
  let ocupado = false;
  setInterval(async () => {
    if (ocupado || !pendentes.size) return;
    ocupado = true;
    try {
      for (const [serverId, p] of pendentes) {
        if (Date.now() > p.expira) { pendentes.delete(serverId); continue; }
        try {
          const logs = await painel.buscarLogs(serverId);
          let pronto = false;
          for (const l of logs) {
            const k = chave(l);
            if (p.vistos.has(k)) continue;
            p.vistos.add(k);
            if (/\]: Done \(.+\)! For help, type "help"/.test(limpar(l.message))) pronto = true;
          }
          if (!pronto) continue;

          pendentes.delete(serverId);
          const servidores = await painel.listarServidores();
          const nome = servidores.find((s) => s.id === serverId)?.name ?? 'Server';
          const canal = await client.channels.fetch(p.canalId).catch(() => null);
          await canal?.send({
            embeds: [new EmbedBuilder().setColor(0x57f287).setDescription(`✅ **${nome}** has started!`)],
          });
        } catch { /* servidor ainda subindo: tenta de novo */ }
      }
    } finally {
      ocupado = false;
    }
  }, 3000);
}

module.exports = { avisarQuandoIniciar, vigiarInicio };