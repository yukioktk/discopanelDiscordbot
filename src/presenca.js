const { ActivityType } = require('discord.js');
const { listarServidores } = require('./discopanel');

const INTERVALO = 5_000; // 5 segundos
const online = (s) => ['SERVER_STATUS_RUNNING', 'SERVER_STATUS_UNHEALTHY'].includes(s.status);
const cortar = (t, n = 128) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function iniciarPresenca(client) {
  let indice = 0;
  let ultimo = '';

  const atualizar = async () => {
    try {
      const lista = await listarServidores();
      const ligados = lista.filter(online);
      const hibernando = lista.filter((s) => s.status === 'SERVER_STATUS_PAUSED').length;
      let texto;
      let status = 'online';

      if (!ligados.length) {
        texto = hibernando ? `Nenhum servidor ligado · ${hibernando} hibernando` : 'Nenhum servidor ligado';
        status = 'idle';
      } else {
        const total = ligados.reduce((soma, s) => soma + (s.playersOnline ?? 0), 0);
        const slides = [
          `${plural(ligados.length, 'servidor ligado', 'servidores ligados')} · ${plural(total, 'jogador', 'jogadores')}${hibernando ? ` · ${hibernando} hibernando` : ''}`,
          ...ligados.map((s) => {
            const nomes = (s.playerSample ?? []).join(', ');
            return `${s.name}: ${s.playersOnline ?? 0}/${s.maxPlayers ?? '?'}${nomes ? ` · ${nomes}` : ''}`;
          }),
        ];
        texto = slides[indice++ % slides.length];
      }

      const chave = `${status}|${texto}`;
      if (chave === ultimo) return; // nada mudou: não gasta o limite do Discord
      ultimo = chave;

      client.user.setPresence({
        status,
        activities: [{ name: 'Minecraft', type: ActivityType.Custom, state: cortar(texto) }],
      });
    } catch {
      // painel fora do ar: mantém o status anterior
    }
  };

  atualizar();
  setInterval(atualizar, INTERVALO);
}

module.exports = { iniciarPresenca };