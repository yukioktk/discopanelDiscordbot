const os = require('node:os');
const fs = require('node:fs/promises');
const { EmbedBuilder } = require('discord.js');
const { listarServidores } = require('./discopanel');
const { formatarTempo, uptimeServidor } = require('./uptime');

const INTERVALO = 1000; // 1 segundo
const DURACAO = 3 * 60 * 1000; // 3 minutos

const barra = (pct, tam = 8) => {
  const cheio = Math.max(0, Math.min(tam, Math.round((pct / 100) * tam)));
  return '▰'.repeat(cheio) + '▱'.repeat(tam - cheio);
};

const gb = (bytes) => (bytes / 1024 ** 3).toFixed(1);
const mb = (valor) => (valor >= 1024 ? `${(valor / 1024).toFixed(1)} GB` : `${Math.round(valor)} MB`);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function tempos() {
  let idle = 0;
  let total = 0;
  for (const c of os.cpus()) {
    for (const t of Object.values(c.times)) total += t;
    idle += c.times.idle;
  }
  return { idle, total };
}

// uso de CPU entre duas medições
const calcularCpu = (a, b) => 100 * (1 - (b.idle - a.idle) / (b.total - a.total));

async function montarEmbed(cpu, fim, encerrado) {
  const servidores = await listarServidores().catch(() => []);

  const memTotal = os.totalmem();
  const memUsada = memTotal - os.freemem();
  const memPct = (memUsada / memTotal) * 100;

  let disco = null;
  try {
    const st = await fs.statfs(process.env.DISCOPANEL_DATA || '/');
    const total = st.blocks * st.bsize;
    const usado = total - st.bavail * st.bsize;
    disco = { total, usado, pct: (usado / total) * 100 };
  } catch { /* sem informação de disco */ }

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Uso da máquina')
    .setDescription(encerrado ? '_Atualização ao vivo encerrada._' : `_Ao vivo, termina <t:${Math.floor(fim / 1000)}:R>_`)
    .addFields(
      { name: 'CPU', value: `${barra(cpu)} ${cpu.toFixed(0)}%\n${os.cpus().length} núcleos`, inline: true },
      { name: 'Memória', value: `${barra(memPct)} ${memPct.toFixed(0)}%\n${gb(memUsada)} / ${gb(memTotal)} GB`, inline: true },
    );

  if (disco) {
    embed.addFields({ name: 'Disco', value: `${barra(disco.pct)} ${disco.pct.toFixed(0)}%\n${gb(disco.usado)} / ${gb(disco.total)} GB`, inline: true });
  }

  embed.addFields({ name: 'Sistema', value: `Uptime: ${formatarTempo(os.uptime())}` });

  const rodando = servidores.filter((s) => uptimeServidor(s) !== null);
  if (rodando.length) {
    const linhas = rodando.map((s) => {
      const usada = Number(s.memoryUsage ?? 0); // já vem em MB
      const limite = Number(s.memory ?? 0);
      return `**${s.name}**\nUptime ${uptimeServidor(s)} · CPU ${Number(s.cpuPercent ?? 0).toFixed(0)}% · RAM ${mb(usada)}${limite ? ` / ${mb(limite)}` : ''}`;
    });
    embed.addFields({ name: 'Servidores ligados', value: linhas.join('\n').slice(0, 1024) });
  }

  const hibernando = servidores.filter((s) => s.status === 'SERVER_STATUS_PAUSED');
  if (hibernando.length) {
    embed.addFields({ name: 'Servidores hibernando', value: hibernando.map((s) => `**${s.name}**`).join('\n').slice(0, 1024) });
  }

  return embed;
}

async function mostrarBtop(message) {
  const aviso = await message.reply('Medindo...');
  const fim = Date.now() + DURACAO;

  try {
    let anterior = tempos();
    await dormir(1000); // primeira medição de CPU

    while (true) {
      const atual = tempos();
      const cpu = calcularCpu(anterior, atual);
      anterior = atual;

      const encerrado = Date.now() >= fim;
      await aviso.edit({ content: '', embeds: [await montarEmbed(cpu, fim, encerrado)] });
      if (encerrado) break;

      await dormir(INTERVALO);
    }
  } catch (err) {
    // mensagem apagada ou erro do Discord: para de atualizar
    console.error('Erro no btop:', err.message);
  }
}

module.exports = { mostrarBtop };