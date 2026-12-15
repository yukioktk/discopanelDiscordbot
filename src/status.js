const { EmbedBuilder } = require('discord.js');

let ipPublico;
async function obterIp() {
  if (!ipPublico) {
    const res = await fetch('https://api.ipify.org');
    if (!res.ok) throw new Error('não consegui descobrir o IP público');
    ipPublico = await res.text();
  }
  return ipPublico;
}

const estaOnline = (s) =>
  ['SERVER_STATUS_RUNNING', 'SERVER_STATUS_UNHEALTHY'].includes(s.status);

async function criarEmbedStatus(servidores) {
  const ip = await obterIp();
  const embed = new EmbedBuilder().setTitle('Status dos Servidores Minecraft');

  for (const s of servidores) {
    let value;
    if (estaOnline(s)) {
      const porta = s.port && s.port !== 25565 ? `:${s.port}` : '';
      value = `Jogadores Online: ${s.playersOnline ?? 0}\nVersão: ${s.mcVersion}\nIP: ${ip}${porta}`;
      const mapa = s.additionalPorts?.find((p) => p.name?.toLowerCase().includes('bluemap'));
      if (mapa?.hostPort) value += `\nBluemap: http://${ip}:${mapa.hostPort}/`;
    } else if (s.status === 'SERVER_STATUS_STARTING') {
      value = 'Servidor iniciando...';
    } else {
      value = 'Servidor Offline\n``!start`` para ligar';
    }
    embed.addFields({ name: s.name, value });
  }

  return embed.setColor(servidores.some(estaOnline) ? 0x00ff00 : 0xff0000);
}

module.exports = { criarEmbedStatus };