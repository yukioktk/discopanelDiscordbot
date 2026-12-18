const { EmbedBuilder } = require('discord.js');
const { listarServidores } = require('./discopanel');

async function ipPublico() {
  try {
    const r = await fetch('https://api.ipify.org');
    return (await r.text()).trim();
  } catch {
    return null;
  }
}

async function mostrarIp(message) {
  const servidores = await listarServidores();
  if (!servidores.length) {
    await message.reply('Nenhum servidor cadastrado.');
    return;
  }

  const ip = await ipPublico();
  if (!ip) {
    await message.reply('Não consegui descobrir o IP público agora. Tente de novo em instantes.');
    return;
  }

  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle('🌐 Endereços dos servidores');

  for (const s of servidores) {
    const online = s.status === 'SERVER_STATUS_RUNNING' || s.status === 'SERVER_STATUS_UNHEALTHY';
    const hibernando = s.status === 'SERVER_STATUS_PAUSED';

    // Se o servidor tem hostname no proxy, usa ele; senão cai para o IP, como antes
    const hostname = s.proxyHostnames?.[0];
    const host = hostname ?? ip;
    const enderecoJogo = hostname
      ? (s.proxyPort && s.proxyPort !== 25565 ? `${hostname}:${s.proxyPort}` : hostname)
      : `${ip}:${s.port}`;

    const linhas = [`🎮 \`${enderecoJogo}\``];

    // BlueMap: só aparece se houver uma porta adicional com "bluemap" no nome
    const bluemap = s.additionalPorts?.find((p) => p.name?.toLowerCase().includes('bluemap'));
    if (bluemap) linhas.push(`🗺️ http://${host}:${bluemap.hostPort}`);

    embed.addFields({
      name: `${online ? '🟢' : hibernando ? '💤' : '🔴'} ${s.name}`,
      value: linhas.join('\n'),
    });
  }

  await message.reply({ embeds: [embed] });
}

module.exports = { mostrarIp };