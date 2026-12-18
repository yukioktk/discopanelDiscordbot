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

const estaHibernando = (s) => s.status === 'SERVER_STATUS_PAUSED';

// hostname do proxy, se o servidor tiver; senão o IP, como antes
function enderecoJogo(s, ip) {
  const hostname = s.proxyHostnames?.[0];
  if (hostname) {
    return s.proxyPort && s.proxyPort !== 25565 ? `${hostname}:${s.proxyPort}` : hostname;
  }
  const porta = s.port && s.port !== 25565 ? `:${s.port}` : '';
  return `${ip}${porta}`;
}

async function criarEmbedStatus(servidores) {
  const ip = await obterIp();
  const embed = new EmbedBuilder().setTitle('Status dos Servidores Minecraft');

  for (const s of servidores) {
    let value;
    if (estaOnline(s)) {
      value = `Jogadores Online: ${s.playersOnline ?? 0}\nVersão: ${s.mcVersion}\nIP: ${enderecoJogo(s, ip)}`;
      const mapa = s.additionalPorts?.find((p) => p.name?.toLowerCase().includes('bluemap'));
      if (mapa?.hostPort) value += `\nBluemap: http://${s.proxyHostnames?.[0] ?? ip}:${mapa.hostPort}/`;
    } else if (s.status === 'SERVER_STATUS_STARTING') {
      value = 'Servidor iniciando...';
    } else if (estaHibernando(s)) {
      value = `Servidor hibernando\nVersão: ${s.mcVersion}\nIP: ${enderecoJogo(s, ip)}`;
    } else {
      value = 'Servidor Offline\n``!start`` para ligar';
    }
    embed.addFields({ name: s.name, value });
  }

  const cor = servidores.some(estaOnline) ? 0x00ff00 : servidores.some(estaHibernando) ? 0xfee75c : 0xff0000;
  return embed.setColor(cor);
}

module.exports = { criarEmbedStatus };