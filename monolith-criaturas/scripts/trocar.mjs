/**
 * Troca de nome em toda a ficha: procura o nome antigo no token (protótipo e os que estão nas cenas),
 * nas habilidades (nome, descrição, atividades e o resto do system), nos efeitos e no texto da própria ficha,
 * e troca pelo novo.
 *
 * Só troca a palavra inteira (Goblin não pega Goblinoide). Com "ajustar maiúsculas" ligado, "goblin" e
 * "GOBLIN" também são trocados, no mesmo formato. Caminhos de imagem e som, identificadores, UUIDs e o
 * que está dentro das tags HTML (atributos, src) nunca são mexidos.
 */

/** Chaves que nunca são texto para o jogador: caminhos, ids e referências. */
const CHAVE_PROIBIDA = /^(_id|_stats|img|src|texture|sound|identifier|uuid|sourceId|_source|folder|sort|ownership|flags|origin|path|thumb|tint)$/i;
/** Valores que parecem caminho de arquivo ou referência de documento. */
const PARECE_CAMINHO = /^(Compendium\.|Actor\.|Item\.|Scene\.|JournalEntry\.|RollTable\.|Macro\.|[\w\-./%~]+\.(webp|png|jpe?g|gif|svg|avif|ogg|mp3|wav|flac|webm|m4a|mp4)$)/i;

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex da palavra inteira, com letras acentuadas contando como letra. */
export function padrao(antigo, ignorarCaixa) {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escapar(antigo)}(?![\\p{L}\\p{N}_])`, ignorarCaixa ? "giu" : "gu");
}

/**
 * O novo nome no formato do trecho achado. Minúsculo não é copiado ("o goblin" vira "o Grak", não "o grak"),
 * porque o nome novo costuma ser nome próprio; texto todo em maiúsculas continua em maiúsculas, e início de
 * frase ganha inicial maiúscula.
 */
function noFormato(achado, antigo, novo) {
  if (achado === antigo) return novo;
  if (achado.length > 1 && achado === achado.toLocaleUpperCase() && antigo !== antigo.toLocaleUpperCase()) return novo.toLocaleUpperCase();
  const ini = achado[0];
  if (ini === ini.toLocaleUpperCase() && novo[0] !== novo[0].toLocaleUpperCase()) return novo[0].toLocaleUpperCase() + novo.slice(1);
  return novo;
}

/** Troca num texto. Em HTML, só nos trechos fora das tags. Devolve [texto, quantas trocas]. */
export function trocarTexto(texto, antigo, novo, ignorarCaixa) {
  if (typeof texto !== "string" || !texto || PARECE_CAMINHO.test(texto.trim())) return [texto, 0];
  const re = padrao(antigo, ignorarCaixa);
  let n = 0;
  const trocar = (parte) => parte.replace(re, (achado) => { n++; return noFormato(achado, antigo, novo); });
  const saida = texto.includes("<") ? texto.split(/(<[^>]*>)/g).map((p) => (p.startsWith("<") ? p : trocar(p))).join("") : trocar(texto);
  return [saida, n];
}

/** Percorre objetos e listas trocando os textos. Devolve [valor novo, quantas trocas]. */
function percorrer(valor, antigo, novo, ignorarCaixa) {
  if (typeof valor === "string") return trocarTexto(valor, antigo, novo, ignorarCaixa);
  if (Array.isArray(valor)) {
    let total = 0;
    const lista = valor.map((v) => { const [nv, n] = percorrer(v, antigo, novo, ignorarCaixa); total += n; return nv; });
    return [total ? lista : valor, total];
  }
  if (valor && typeof valor === "object") {
    let total = 0;
    const obj = {};
    for (const [k, v] of Object.entries(valor)) {
      if (CHAVE_PROIBIDA.test(k)) { obj[k] = v; continue; }
      const [nv, n] = percorrer(v, antigo, novo, ignorarCaixa);
      total += n;
      obj[k] = nv;
    }
    return [total ? obj : valor, total];
  }
  return [valor, 0];
}

/**
 * Atualização de um documento: o nome e, no system, só as chaves de primeiro nível que mudaram
 * (listas inteiras são reenviadas, para não virarem objeto).
 */
function mudancasDoc(dados, antigo, novo, ignorarCaixa, campos = ["name", "description", "system"]) {
  const upd = {};
  let total = 0;
  for (const campo of campos) {
    const atual = dados[campo];
    if (atual === undefined) continue;
    if (campo === "system" && atual && typeof atual === "object") {
      for (const [k, v] of Object.entries(atual)) {
        if (CHAVE_PROIBIDA.test(k)) continue;
        const [nv, n] = percorrer(v, antigo, novo, ignorarCaixa);
        if (n) { upd[`system.${k}`] = nv; total += n; }
      }
      continue;
    }
    const [nv, n] = percorrer(atual, antigo, novo, ignorarCaixa);
    if (n) { upd[campo] = nv; total += n; }
  }
  return [upd, total];
}

/** Os tokens das cenas que são desta ficha (só para fichas do mundo, não de compêndio nem de token). */
function tokensDasCenas(actor) {
  if (actor.pack || actor.isToken) return actor.isToken && actor.token ? [actor.token] : [];
  const lista = [];
  for (const cena of game.scenes) for (const tk of cena.tokens) if (tk.actorId === actor.id) lista.push(tk);
  return lista;
}

/**
 * Monta o plano sem gravar nada: o que muda em cada lugar e quantas trocas.
 * @param {Actor} actor
 * @param {object} op { antigo, novo, ignorarCaixa, ficha, token, cenas, habilidades, efeitos }
 */
export function planejar(actor, op) {
  const { antigo, novo, ignorarCaixa } = op;
  const plano = { actor: {}, itens: [], efeitos: [], efeitosDeItem: [], tokens: [], contagem: { ficha: 0, token: 0, cenas: 0, habilidades: 0, efeitos: 0 }, nomesHabilidades: [] };
  if (!antigo || !novo || antigo === novo) return plano;
  const dados = actor.toObject();

  if (op.ficha) {
    const [upd, n] = mudancasDoc(dados, antigo, novo, ignorarCaixa, ["system"]);
    Object.assign(plano.actor, upd);
    plano.contagem.ficha += n;
  }
  if (op.token) {
    const [nome, n] = trocarTexto(dados.prototypeToken?.name ?? "", antigo, novo, ignorarCaixa);
    if (n) { plano.actor["prototypeToken.name"] = nome; plano.contagem.token += n; }
  }
  if (op.cenas) {
    for (const tk of tokensDasCenas(actor)) {
      const [nome, n] = trocarTexto(tk.name ?? "", antigo, novo, ignorarCaixa);
      if (n) { plano.tokens.push({ tk, upd: { name: nome } }); plano.contagem.cenas += 1; }
    }
  }
  if (op.habilidades) {
    for (const item of actor.items) {
      const [upd, n] = mudancasDoc(item.toObject(), antigo, novo, ignorarCaixa);
      if (n) { plano.itens.push({ _id: item.id, ...upd }); plano.contagem.habilidades += 1; plano.nomesHabilidades.push(upd.name ?? item.name); }
      if (op.efeitos) {
        for (const ef of item.effects) {
          const [eupd, en] = mudancasDoc(ef.toObject(), antigo, novo, ignorarCaixa, ["name", "description"]);
          if (en) { plano.efeitosDeItem.push({ item, upd: { _id: ef.id, ...eupd } }); plano.contagem.efeitos += 1; }
        }
      }
    }
  }
  if (op.efeitos) {
    for (const ef of actor.effects) {
      const [upd, n] = mudancasDoc(ef.toObject(), antigo, novo, ignorarCaixa, ["name", "description"]);
      if (n) { plano.efeitos.push({ _id: ef.id, ...upd }); plano.contagem.efeitos += 1; }
    }
  }
  return plano;
}

export function totalDoPlano(plano) {
  return Object.values(plano.contagem).reduce((a, b) => a + b, 0);
}

/** Grava o plano. O nome da ficha em si já foi trocado por quem chamou (ou vai junto em plano.actor). */
export async function aplicar(actor, plano) {
  const opt = { monolithCriaturas: true };
  if (Object.keys(plano.actor).length) await actor.update(plano.actor, opt);
  if (plano.itens.length) await actor.updateEmbeddedDocuments("Item", plano.itens, opt);
  if (plano.efeitos.length) await actor.updateEmbeddedDocuments("ActiveEffect", plano.efeitos, opt);
  const porItem = new Map();
  for (const { item, upd } of plano.efeitosDeItem) {
    if (!porItem.has(item)) porItem.set(item, []);
    porItem.get(item).push(upd);
  }
  for (const [item, upds] of porItem) await item.updateEmbeddedDocuments("ActiveEffect", upds, opt);
  const porCena = new Map();
  for (const { tk, upd } of plano.tokens) {
    const cena = tk.parent;
    if (!cena) continue;
    if (!porCena.has(cena)) porCena.set(cena, []);
    porCena.get(cena).push({ _id: tk.id, ...upd });
  }
  for (const [cena, upds] of porCena) await cena.updateEmbeddedDocuments("Token", upds, opt);
}
