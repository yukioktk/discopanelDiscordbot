async function chamar(metodo, corpo = {}) {
  const url = `${process.env.DISCOPANEL_URL}/discopanel.v1.ServerService/${metodo}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DISCOPANEL_TOKEN}`,
    },
    body: JSON.stringify(corpo),
  });
  if (!res.ok) throw new Error(`${metodo}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function listarServidores() {
  const { servers = [] } = await chamar('ListServers', { fullStats: true });
  return servers;
}

const ligar = (id) => chamar('StartServer', { id });
const parar = (id) => chamar('StopServer', { id });
const reiniciar = (id) => chamar('RestartServer', { id });

module.exports = { listarServidores, ligar, parar, reiniciar };