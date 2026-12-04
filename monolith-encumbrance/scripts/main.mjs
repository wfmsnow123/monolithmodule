import { ID, faixasPadrao, registrarConfiguracoes, definirRecalculo } from "./regras.mjs";
import { atualizarAtor, registrarDesvantagemDeAtaque, faixaAtual, pesoCarregado, limite } from "./carga.mjs";
import { EditorFaixas } from "./editor.mjs";

const pendentes = new Map();

/** Só um cliente aplica: o GM ativo, ou quem fez a mudança se não houver GM online. */
function souResponsavel(userId) {
  const gm = game.users.activeGM;
  return gm ? gm.isSelf : userId === game.user.id;
}

function agendar(actor, userId) {
  if (!actor || !souResponsavel(userId)) return;
  clearTimeout(pendentes.get(actor.id));
  pendentes.set(actor.id, setTimeout(() => {
    pendentes.delete(actor.id);
    atualizarAtor(actor).catch((err) => console.error(`${ID} |`, err));
  }, 150));
}

function recalcularTodos() {
  if (!game.users.activeGM?.isSelf) return;
  for (const a of game.actors) if (["character", "npc"].includes(a.type)) agendar(a, game.user.id);
}

Hooks.once("init", () => {
  registrarConfiguracoes(EditorFaixas);
  definirRecalculo(recalcularTodos);
  registrarDesvantagemDeAtaque();
});

/**
 * Configurações duplicadas: dois documentos do mesmo setting no mundo fazem a escolha "voltar"
 * para o valor antigo depois de recarregar. Mantém o mais recente e apaga os outros.
 */
async function limparDuplicadas() {
  const docs = game.settings.storage.get("world").filter((s) => s.key.startsWith(`${ID}.`));
  const porChave = Map.groupBy ? Map.groupBy(docs, (d) => d.key) : docs.reduce((m, d) => m.set(d.key, [...(m.get(d.key) ?? []), d]), new Map());
  const apagar = [];
  for (const lista of porChave.values()) {
    if (lista.length < 2) continue;
    lista.sort((a, b) => (b._stats?.modifiedTime ?? 0) - (a._stats?.modifiedTime ?? 0));
    apagar.push(...lista.slice(1).map((d) => d.id));
  }
  if (!apagar.length) return;
  await foundry.documents.Setting.deleteDocuments(apagar);
  console.warn(`${ID} | ${apagar.length} configuração(ões) duplicada(s) removida(s); mantido o valor mais recente.`);
}

async function migrarUnidadeRegra() {
  const avisos = [];
  const antigos = game.settings.storage.get("world").filter((s) => s.key === `${ID}.unidadeRegra`);
  if (antigos.length) {
    await foundry.documents.Setting.deleteDocuments(antigos.map((doc) => doc.id));
    avisos.push("A configuração antiga de unidade foi removida. Os multiplicadores agora são sempre em libras, convertidas automaticamente para quilos em mundos métricos.");
  }
  const faixasSalvas = game.settings.get(ID, "faixas");
  if (Array.isArray(faixasSalvas)) {
    for (const padrao of faixasPadrao().filter((f) => f.id === "sobrecarregado" || f.id === "severamente")) {
      if (faixasSalvas.some((f) => f?.id === padrao.id && Number(f.multiplicador) !== padrao.multiplicador)) {
        avisos.push(`A faixa ${padrao.nome} tem um multiplicador diferente de ${padrao.multiplicador}, o valor da regra de Monolith. Revise a faixa no editor.`);
      }
    }
  }
  if (avisos.length) await ChatMessage.create({
    speaker: { alias: "Monolith: Encumbrance" },
    content: avisos.map((aviso) => `<p>${aviso}</p>`).join(""),
    whisper: [game.user.id]
  });
}

Hooks.once("ready", async () => {
  if (game.users.activeGM?.isSelf) {
    await limparDuplicadas().catch((err) => console.error(`${ID} |`, err));
    await migrarUnidadeRegra().catch((err) => console.error(`${ID} |`, err));
  }
  game.modules.get(ID).api = { faixaAtual, pesoCarregado, limite, atualizarAtor, recalcularTodos, abrirEditor: () => new EditorFaixas().render(true) };
  if (game.user.isGM && game.settings.get("dnd5e", "encumbrance") !== "none") {
    const ok = await foundry.applications.api.DialogV2.confirm({ classes: ["mono"], window: { title: "Monolith: Encumbrance" },
      content: "<p>A regra de carga do dnd5e está ligada. Ela aplica sua própria redução de deslocamento, que somaria com as faixas deste módulo.</p><p>Mudar a regra de carga do dnd5e para <b>Nenhuma</b>? O peso continua sendo calculado normalmente.</p>"
    }).catch(() => false);
    if (ok) await game.settings.set("dnd5e", "encumbrance", "none");
  }
  recalcularTodos();
});

Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (foundry.utils.hasProperty(changes, "system.abilities.str") || foundry.utils.hasProperty(changes, "system.currency") || foundry.utils.hasProperty(changes, "system.traits.size") || foundry.utils.hasProperty(changes, "flags.dnd5e.powerfulBuild")) agendar(actor, userId);
});
for (const h of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(h, (item, a, b, c) => {
    const userId = typeof c === "string" ? c : typeof b === "string" ? b : null;
    if (item.parent instanceof Actor) agendar(item.parent, userId);
  });
}
// Efeitos de outras fontes que mudam a Força ou o tamanho.
for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
  Hooks.on(h, (effect, a, b, c) => {
    if (effect.getFlag(ID, "faixa") !== undefined) return;
    const userId = typeof c === "string" ? c : typeof b === "string" ? b : null;
    if (effect.parent instanceof Actor) agendar(effect.parent, userId);
  });
}
