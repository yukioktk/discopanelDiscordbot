// tenta achar o momento em que o servidor ligou; os nomes dos campos são palpites
const CAMPOS = ['lastStarted', 'startedAt', 'startTime', 'lastStartedAt', 'started'];

function inicioDoServidor(s) {
  for (const campo of CAMPOS) {
    const v = s[campo];
    if (!v) continue;
    let t = /^\d+$/.test(String(v)) ? Number(v) : Date.parse(v);
    if (Number.isNaN(t) || t <= 0) continue;
    if (t < 1e12) t *= 1000; // estava em segundos
    return t;
  }
  return null;
}

function formatarTempo(segundos) {
  const d = Math.floor(segundos / 86400);
  const h = Math.floor((segundos % 86400) / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  return `${d ? `${d}d ` : ''}${h}h ${m}min`;
}

// texto para mostrar; null se o servidor não está ligado
function uptimeServidor(s) {
  const ligado = s.status === 'SERVER_STATUS_RUNNING' || s.status === 'SERVER_STATUS_UNHEALTHY';
  if (!ligado) return null;
  const inicio = inicioDoServidor(s);
  if (!inicio) return 'indisponível';
  return formatarTempo(Math.max(0, (Date.now() - inicio) / 1000));
}

module.exports = { formatarTempo, uptimeServidor };