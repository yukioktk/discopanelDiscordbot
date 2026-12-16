const { EmbedBuilder } = require('discord.js');

async function mostrarHelp(message) {
  const descricao = [
    '__**Servidor**__',
    '**status**: Detalhes dos servidores de Minecraft',
    '**ip**: IPs dos servidores e link do BlueMap',
    '**start**: Iniciar um servidor de Minecraft',
    '**stop**: Desligar um servidor de Minecraft',
    '**restart**: Reiniciar um servidor de Minecraft',
    '',
    '__**Estatísticas**__',
    '**player**: Exibir as estatísticas dos jogadores',
    '**leaderboard**: Rankings dos jogadores',
    '',
    '__**Máquina**__',
    '**btop**: Monitor de recursos',
    '**ping**: Pong',
    '',
    '__**Administração**__',
    '**console**: Transformar este canal no console de um servidor',
    '**ponte**: Ligar este canal ao chat de um ou mais servidores',
  ].join('\n');

  const embed = new EmbedBuilder()
    .setColor(0x00a2ff)
    .setTitle('Comandos')
    .setDescription(descricao)
    .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }));

  await message.reply({ embeds: [embed] });
}

module.exports = { mostrarHelp };