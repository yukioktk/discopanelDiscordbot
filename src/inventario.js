const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const nbt = require('nbt');
const AdmZip = require('adm-zip');

const RAIZ = path.join(__dirname, '..', 'assets');

// ---------------------------------------------------------------- assets (texturas e modelos do jar do cliente)
const preparando = new Map();

async function baixarAssets(versao) {
  const pasta = path.join(RAIZ, versao);
  if (fs.existsSync(path.join(pasta, '.ok'))) return pasta;

  const manifesto = await (await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')).json();
  const v = manifesto.versions.find((x) => x.id === versao);
  if (!v) throw new Error(`Versão ${versao} não encontrada na Mojang`);
  const info = await (await fetch(v.url)).json();
  const jar = Buffer.from(await (await fetch(info.downloads.client.url)).arrayBuffer());

  const zip = new AdmZip(jar);
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue;
    if (/^assets\/minecraft\/(textures\/(item|block)|models|items)\//.test(e.entryName)) {
      const destino = path.join(pasta, e.entryName.replace('assets/minecraft/', ''));
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.writeFileSync(destino, e.getData());
    }
  }
  fs.writeFileSync(path.join(pasta, '.ok'), '');
  return pasta;
}

function prepararAssets(versao) {
  if (!preparando.has(versao)) {
    const p = baixarAssets(versao).catch((e) => { preparando.delete(versao); throw e; });
    preparando.set(versao, p);
  }
  return preparando.get(versao);
}

// ---------------------------------------------------------------- modelos
const lerJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const semNamespace = (r) => String(r).replace(/^minecraft:/, '');

// 1.21.4+: items/<id>.json aponta para o modelo; procura o modelo "normal" (não o de "usando")
function acharModelo(n) {
  if (!n || typeof n !== 'object') return null;
  if (typeof n.model === 'string') return n.model;
  if (typeof n.base === 'string') return n.base; // itens especiais (baú, cama...): modelo-base
  for (const k of ['fallback', 'on_false', 'model']) {
    if (n[k] && typeof n[k] === 'object') { const r = acharModelo(n[k]); if (r) return r; }
  }
  for (const k of ['cases', 'entries', 'models', 'on_true']) {
    const v = n[k];
    if (Array.isArray(v)) for (const x of v) { const r = acharModelo(x); if (r) return r; }
    else if (v && typeof v === 'object') { const r = acharModelo(v); if (r) return r; }
  }
  return null;
}

function nomeDoModelo(pasta, id) {
  const def = lerJson(path.join(pasta, 'items', `${id}.json`));
  const daDef = def && acharModelo(def.model ?? def);
  if (daDef) return semNamespace(daDef);
  if (fs.existsSync(path.join(pasta, 'models', 'item', `${id}.json`))) return `item/${id}`;
  if (fs.existsSync(path.join(pasta, 'models', 'block', `${id}.json`))) return `block/${id}`;
  return null;
}

function resolverModelo(pasta, nome) {
  const texturas = {};
  let atual = nome;
  for (let i = 0; atual && i < 12; i++) {
    const m = lerJson(path.join(pasta, 'models', `${semNamespace(atual)}.json`));
    if (!m) break;
    for (const [k, v] of Object.entries(m.textures ?? {})) if (!(k in texturas)) texturas[k] = v;
    atual = m.parent;
  }
  const resolver = (v) => {
    for (let n = 0; typeof v === 'string' && v.startsWith('#') && n < 10; n++) v = texturas[v.slice(1)];
    return typeof v === 'string' && !v.startsWith('#') ? semNamespace(v) : null;
  };
  return { texturas, resolver };
}

// ---------------------------------------------------------------- desenho dos ícones
const imagens = new Map();
async function carregarTextura(pasta, ref) {
  const chave = `${pasta}|${ref}`;
  if (!imagens.has(chave)) {
    const arq = path.join(pasta, 'textures', `${ref}.png`);
    imagens.set(chave, fs.existsSync(arq) ? loadImage(fs.readFileSync(arq)).catch(() => null) : Promise.resolve(null));
  }
  return imagens.get(chave);
}

// recorta o primeiro quadro de texturas animadas (imagem mais alta que larga)
function quadro(img) {
  return { sx: 0, sy: 0, sw: img.width, sh: Math.min(img.height, img.width) };
}

function corTinta(ref) {
  if (/grass_block_top|short_grass|tall_grass|fern|sugar_cane|lily_pad/.test(ref)) return '#7cbd6b';
  if (/leaves|vine/.test(ref)) return '#59ae30';
  return null;
}

async function texturaTintada(pasta, ref) {
  const img = await carregarTextura(pasta, ref);
  if (!img) return null;
  const q = quadro(img);
  const c = createCanvas(q.sw, q.sh);
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(img, q.sx, q.sy, q.sw, q.sh, 0, 0, q.sw, q.sh);
  const cor = corTinta(ref);
  if (cor) {
    const copia = createCanvas(q.sw, q.sh);
    copia.getContext('2d').drawImage(c, 0, 0);
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = cor;
    x.fillRect(0, 0, q.sw, q.sh);
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(copia, 0, 0);
    x.globalCompositeOperation = 'source-over';
  }
  return c;
}

const TAM_ICONE = 48;

async function desenharIcone(pasta, id) {
  const icone = createCanvas(TAM_ICONE, TAM_ICONE);
  const ctx = icone.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const modelo = nomeDoModelo(pasta, id);
  const { texturas, resolver } = modelo ? resolverModelo(pasta, modelo) : { texturas: {}, resolver: () => null };

  const cubo = ['all', 'top', 'up', 'end', 'side', 'north', 'front', 'bottom'].some((k) => k in texturas) && !('layer0' in texturas);

  if (cubo) {
    const topo = resolver('#top') ?? resolver('#up') ?? resolver('#end') ?? resolver('#all') ?? resolver('#particle');
    const lado = resolver('#side') ?? resolver('#north') ?? resolver('#front') ?? resolver('#all') ?? resolver('#particle');
    const frente = resolver('#front') ?? resolver('#north') ?? lado;
    const [tTopo, tEsq, tDir] = await Promise.all([
      topo && texturaTintada(pasta, topo),
      lado && texturaTintada(pasta, lado),
      frente && texturaTintada(pasta, frente),
    ]);
    if (tTopo && tEsq && tDir) {
      const S = TAM_ICONE;
      const hx = S * 0.4375; // 21 em 48
      const hy = S * 0.21875; // 10.5 em 48
      const meio = S / 2;
      const topoY = S * 0.0625;
      const face = async (img, ox, oy, ux, uy, vx, vy, sombra) => {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + ux, oy + uy);
        ctx.lineTo(ox + ux + vx, oy + uy + vy);
        ctx.lineTo(ox + vx, oy + vy);
        ctx.closePath();
        ctx.clip();
        ctx.setTransform(ux / img.width, uy / img.width, vx / img.height, vy / img.height, ox, oy);
        ctx.drawImage(img, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (sombra) { ctx.fillStyle = `rgba(0,0,0,${sombra})`; ctx.fillRect(0, 0, S, S); }
        ctx.restore();
      };
      const esq = meio - hx;
      const y0 = topoY + hy;
      await face(tTopo, esq, y0, hx, -hy, hx, hy, 0);          // topo
      await face(tEsq, esq, y0, hx, hy, 0, S * 0.4375, 0.22);  // lado esquerdo
      await face(tDir, meio, y0 + hy, hx, -hy, 0, S * 0.4375, 0.42); // lado direito
      return icone;
    }
  }

  // item "chato": camadas layer0, layer1...
  let desenhou = false;
  const camadas = Object.keys(texturas).filter((k) => /^layer\d+$/.test(k)).sort();
  const lista = camadas.length ? camadas.map((k) => resolver(`#${k}`)) : [
    resolver('#cross') ?? resolver('#plant') ?? resolver('#texture') ?? resolver('#particle') ?? resolver('#all') ?? resolver('#side') ?? resolver('#top'),
  ];
  for (const ref of lista) {
    if (!ref) continue;
    const t = await texturaTintada(pasta, ref);
    if (!t) continue;
    ctx.drawImage(t, 0, 0, t.width, t.height, 0, 0, TAM_ICONE, TAM_ICONE);
    desenhou = true;
  }
  if (desenhou) return icone;

  // último recurso: textura com o mesmo nome do item, em item/ ou block/
  for (const ref of [`item/${id}`, `block/${id}`, `block/${id}_top`, `block/${id}_side`, `block/${id}_front`]) {
    const t = await texturaTintada(pasta, ref);
    if (t) { ctx.drawImage(t, 0, 0, t.width, t.height, 0, 0, TAM_ICONE, TAM_ICONE); return icone; }
  }
  return null; // sem ícone
}

// cache de ícones por versão
const cacheIcones = new Map();
async function icone(pasta, id) {
  const chave = `${pasta}|${id}`;
  if (!cacheIcones.has(chave)) cacheIcones.set(chave, desenharIcone(pasta, id).catch(() => null));
  return cacheIcones.get(chave);
}

// ---------------------------------------------------------------- números (fonte de pixels, não depende de fontes do sistema)
const DIGITOS = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '001', '001', '001'],
  8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'],
};

function numero(ctx, texto, xDireita, yBaixo, px = 3) {
  const largura = texto.length * 4 * px - px;
  let x = xDireita - largura;
  const y = yBaixo - 5 * px;
  for (const ch of texto) {
    const mapa = DIGITOS[ch];
    for (const [dx, cor] of [[px, '#3f3f3f'], [0, '#ffffff']]) {
      ctx.fillStyle = cor;
      mapa.forEach((linha, r) => [...linha].forEach((b, c) => {
        if (b === '1') ctx.fillRect(x + c * px + dx, y + r * px + dx, px, px);
      }));
    }
    x += 4 * px;
  }
}

// ---------------------------------------------------------------- NBT
// converte a estrutura {type, value} do pacote nbt em objetos simples
function simplificar(tag) {
  switch (tag.type) {
    case 'compound':
      return Object.fromEntries(Object.entries(tag.value).map(([k, v]) => [k, simplificar(v)]));
    case 'list':
      return tag.value.value.map((v) => simplificar({ type: tag.value.type, value: v }));
    default:
      return tag.value;
  }
}

function lerNbt(arquivo) {
  const dados = fs.readFileSync(arquivo);
  return new Promise((resolve, reject) => {
    nbt.parse(dados, (err, res) => (err ? reject(err) : resolve(simplificar({ type: 'compound', value: res.value }))));
  });
}

const encantado = (c = {}) => {
  const e = c['minecraft:enchantments'] ?? c['minecraft:stored_enchantments'];
  if (!e) return false;
  return Object.keys(e.levels ?? e).length > 0;
};

// ---------------------------------------------------------------- imagem final
const SLOT = 64;
const MARGEM = 16;

function desenharSlot(ctx, x, y) {
  ctx.fillStyle = '#8b8b8b';
  ctx.fillRect(x, y, SLOT, SLOT);
  ctx.fillStyle = '#373737';
  ctx.fillRect(x, y, SLOT, 3);
  ctx.fillRect(x, y, 3, SLOT);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y + SLOT - 3, SLOT, 3);
  ctx.fillRect(x + SLOT - 3, y, 3, SLOT);
}

async function gerarImagemInventario(arquivoDat, versao) {
  const pasta = await prepararAssets(versao);
  const jogador = await lerNbt(arquivoDat);
  const itens = new Map();
  for (const it of jogador.Inventory ?? []) itens.set(it.Slot, it);

  const largura = MARGEM * 2 + SLOT * 9;
  const altura = MARGEM * 2 + SLOT * 5 + 12 + 12; // armadura + 3 linhas + hotbar + espaços
  const canvas = createCanvas(largura, altura);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#c6c6c6';
  ctx.fillRect(0, 0, largura, altura);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, 4);
  ctx.fillRect(0, 0, 4, altura);
  ctx.fillStyle = '#555555';
  ctx.fillRect(0, altura - 4, largura, 4);
  ctx.fillRect(largura - 4, 0, 4, altura);

  // posições: [slot, coluna, linha(em slots, com espaçamentos)]
  const posicoes = [];
  [103, 102, 101, 100].forEach((s, i) => posicoes.push([s, i, 0]));
  posicoes.push([-106, 8, 0]); // mão secundária
  for (let l = 0; l < 3; l++) for (let c = 0; c < 9; c++) posicoes.push([9 + l * 9 + c, c, 1 + l]);
  for (let c = 0; c < 9; c++) posicoes.push([c, c, 4]);

  const yDe = (linha) => MARGEM + linha * SLOT + (linha >= 1 ? 12 : 0) + (linha >= 4 ? 12 : 0);

  for (const [slot, col, linha] of posicoes) {
    const x = MARGEM + col * SLOT;
    const y = yDe(linha);
    desenharSlot(ctx, x, y);

    const it = itens.get(slot);
    if (!it) continue;
    const id = semNamespace(it.id);
    const ic = await icone(pasta, id);

    if (ic) {
      const off = (SLOT - TAM_ICONE) / 2;
      if (encantado(it.components)) {
        const t = createCanvas(TAM_ICONE, TAM_ICONE);
        const tc = t.getContext('2d');
        tc.drawImage(ic, 0, 0);
        tc.globalCompositeOperation = 'source-atop';
        tc.fillStyle = 'rgba(150,90,255,0.4)';
        tc.fillRect(0, 0, TAM_ICONE, TAM_ICONE);
        ctx.drawImage(t, x + off, y + off);
      } else {
        ctx.drawImage(ic, x + off, y + off);
      }
    } else {
      // sem textura: quadrado com a cor do nome, para não ficar vazio
      let h = 0;
      for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
      ctx.fillStyle = `hsl(${h},45%,45%)`;
      ctx.fillRect(x + 14, y + 14, SLOT - 28, SLOT - 28);
    }

    const qtd = it.count ?? it.Count ?? 1;
    if (qtd > 1) numero(ctx, String(qtd), x + SLOT - 6, y + SLOT - 5);
  }

  return canvas.toBuffer('image/png');
}

module.exports = { gerarImagemInventario, prepararAssets };

// teste: node src/inventario.js <arquivo.dat> <versão>
if (require.main === module) {
  const [arq, versao] = process.argv.slice(2);
  if (!arq || !versao) { console.log('uso: node src/inventario.js <arquivo.dat> <versao>'); process.exit(1); }
  gerarImagemInventario(arq, versao)
    .then((b) => { fs.writeFileSync('inventario.png', b); console.log('ok: inventario.png'); })
    .catch((e) => { console.error(e); process.exit(1); });
}