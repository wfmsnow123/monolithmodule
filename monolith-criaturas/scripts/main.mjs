import { planejar, aplicar, totalDoPlano } from "./trocar.mjs";

/*
 * Monolith: Creatures & Monsters.
 * Trocar o nome de uma ficha leva o nome novo para o token, os tokens nas cenas, as habilidades,
 * os efeitos e o texto da ficha. Ao renomear, uma janela mostra o que foi achado e pede confirmação
 * (ou aplica direto, pela configuração). Também dá para fazer à mão, pelo cabeçalho da ficha ou pelo
 * menu da ficha na barra lateral, com nome antigo e novo livres.
 */

const ID = "monolith-criaturas";
const t = (k, d) => (d ? game.i18n.format(`MONOLITH_CRIATURAS.${k}`, d) : game.i18n.localize(`MONOLITH_CRIATURAS.${k}`));
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const cfg = (k) => game.settings.get(ID, k);

const LUGARES = ["token", "cenas", "habilidades", "efeitos", "ficha"];

Hooks.once("init", () => {
  const reg = (k, type, def, extra = {}) => game.settings.register(ID, k, {
    name: `MONOLITH_CRIATURAS.cfg.${k}.nome`, hint: `MONOLITH_CRIATURAS.cfg.${k}.dica`,
    scope: "world", config: true, type, default: def, ...extra
  });
  reg("modo", String, "perguntar", { choices: { perguntar: "MONOLITH_CRIATURAS.cfg.modo.perguntar", direto: "MONOLITH_CRIATURAS.cfg.modo.direto", desligado: "MONOLITH_CRIATURAS.cfg.modo.desligado" } });
  reg("ignorarCaixa", Boolean, true);
  for (const l of LUGARES) reg(`lugar.${l}`, Boolean, true);
  game.modules.get(ID).api = { trocar: abrirJanela, planejar, aplicar };
});

/* ---------- Ao renomear a ficha ---------- */

Hooks.on("preUpdateActor", (actor, changes, options) => {
  if (typeof changes.name === "string" && changes.name !== actor.name && actor.name) options.monolithNomeAntigo = actor.name;
});

Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (userId !== game.user.id || options.monolithCriaturas || !options.monolithNomeAntigo) return;
  const modo = cfg("modo");
  if (modo === "desligado") return;
  const antigo = options.monolithNomeAntigo;
  const novo = actor.name;
  if (modo === "direto") {
    const plano = planejar(actor, opcoesSalvas(antigo, novo));
    if (!totalDoPlano(plano)) return;
    return aplicar(actor, plano).then(() => avisar(plano, antigo, novo));
  }
  // Só abre a janela se houver o que trocar com as opções salvas ou com a caixa ignorada.
  const plano = planejar(actor, { ...opcoesSalvas(antigo, novo), ignorarCaixa: true, ...Object.fromEntries(LUGARES.map((l) => [l, true])) });
  if (!totalDoPlano(plano)) return;
  abrirJanela(actor, { antigo, novo, automatico: true });
});

function opcoesSalvas(antigo, novo) {
  return { antigo, novo, ignorarCaixa: cfg("ignorarCaixa"), ...Object.fromEntries(LUGARES.map((l) => [l, cfg(`lugar.${l}`)])) };
}

function avisar(plano, antigo, novo) {
  const c = plano.contagem;
  ui.notifications.info(t("feito", { antigo, novo, habilidades: c.habilidades, tokens: c.token + c.cenas, efeitos: c.efeitos, ficha: c.ficha }));
}

/* ---------- Janela ---------- */

function resumo(plano) {
  const c = plano.contagem;
  const linha = (l, n) => `<li class="${n ? "" : "mcr-zero"}"><span>${t(`lugar.${l}`)}</span><b>${n}</b></li>`;
  const nomes = plano.nomesHabilidades.length
    ? `<p class="mcr-nomes">${plano.nomesHabilidades.slice(0, 12).map(esc).join(", ")}${plano.nomesHabilidades.length > 12 ? ", …" : ""}</p>`
    : "";
  return `<ul class="mcr-contagem">${linha("token", c.token)}${linha("cenas", c.cenas)}${linha("habilidades", c.habilidades)}${linha("efeitos", c.efeitos)}${linha("ficha", c.ficha)}</ul>${nomes}`;
}

function lerForm(form) {
  const f = new foundry.applications.ux.FormDataExtended(form).object;
  return {
    antigo: String(f.antigo ?? "").trim(),
    novo: String(f.novo ?? "").trim(),
    ignorarCaixa: !!f.ignorarCaixa,
    ...Object.fromEntries(LUGARES.map((l) => [l, !!f[`lugar.${l}`]]))
  };
}

/**
 * Janela de troca. No automático, o nome antigo e o novo vêm da renomeação e ficam só para leitura.
 * À mão, o "De" sugere o nome do token quando ele está diferente do da ficha.
 */
export async function abrirJanela(actor, { antigo, novo, automatico = false } = {}) {
  if (!actor?.isOwner) return;
  antigo ??= actor.prototypeToken?.name && actor.prototypeToken.name !== actor.name ? actor.prototypeToken.name : "";
  novo ??= actor.name;
  const salvas = opcoesSalvas(antigo, novo);
  const caixa = (nome, rotulo, marcado) => `<label class="mcr-caixa"><input type="checkbox" name="${nome}" ${marcado ? "checked" : ""}> ${rotulo}</label>`;
  const content = `
    <div class="mcr-janela">
      <p class="mcr-texto">${t(automatico ? "janela.textoAuto" : "janela.texto")}</p>
      <div class="mcr-nomes-campos">
        <label>${t("janela.de")}<input type="text" name="antigo" value="${esc(antigo)}" ${automatico ? "readonly" : ""} autocomplete="off"></label>
        <i class="fa-solid fa-arrow-right"></i>
        <label>${t("janela.para")}<input type="text" name="novo" value="${esc(novo)}" ${automatico ? "readonly" : ""} autocomplete="off"></label>
      </div>
      <fieldset class="mcr-lugares">
        <legend>${t("janela.onde")}</legend>
        ${LUGARES.map((l) => caixa(`lugar.${l}`, t(`lugar.${l}`), salvas[l])).join("")}
      </fieldset>
      ${caixa("ignorarCaixa", t("janela.ignorarCaixa"), salvas.ignorarCaixa)}
      <div class="mcr-previa">${resumo(planejar(actor, salvas))}</div>
    </div>`;

  const atualizarPrevia = (form) => {
    const op = lerForm(form);
    form.querySelector(".mcr-previa").innerHTML = resumo(planejar(actor, op));
  };

  const op = await foundry.applications.api.DialogV2.wait({
    window: { title: t("janela.titulo", { nome: actor.name }), icon: "fa-solid fa-signature" },
    classes: ["mono", "monolith-criaturas"],
    position: { width: 460 },
    content,
    rejectClose: false,
    render: (_ev, dialog) => {
      const form = dialog.element.querySelector("form");
      form?.addEventListener("change", () => atualizarPrevia(form));
      form?.addEventListener("input", foundry.utils.debounce(() => atualizarPrevia(form), 250));
    },
    buttons: [
      { action: "trocar", label: t("janela.trocar"), icon: "fa-solid fa-check", default: true, callback: (_ev, botao) => lerForm(botao.form) },
      { action: "nao", label: t(automatico ? "janela.soFicha" : "janela.cancelar"), icon: "fa-solid fa-xmark" }
    ]
  });
  if (!op || typeof op !== "object") return;
  if (!op.antigo || !op.novo || op.antigo === op.novo) return ui.notifications.warn(t("aviso.nomes"));

  // Lembra as escolhas para a próxima vez.
  await game.settings.set(ID, "ignorarCaixa", op.ignorarCaixa);
  for (const l of LUGARES) await game.settings.set(ID, `lugar.${l}`, op[l]);

  const plano = planejar(actor, op);
  if (!totalDoPlano(plano)) return ui.notifications.info(t("aviso.nada", { antigo: op.antigo }));
  await aplicar(actor, plano);
  avisar(plano, op.antigo, op.novo);
}

/* ---------- Atalhos: cabeçalho da ficha e menu da barra lateral ---------- */

// Fichas V2 que não são Tidy (dnd5e padrão e outras).
Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
  if (app.options?.classes?.includes("tidy5e-sheet")) return;
  const actor = app.document ?? app.actor;
  if (!(actor instanceof Actor) || !game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-signature", label: "MONOLITH_CRIATURAS.janela.botao", action: "monolithCriaturasTrocar", onClick: () => abrirJanela(actor) });
});

// Tidy 5e: menu do cabeçalho de todas as fichas de ator.
Hooks.once("tidy5e-sheet.ready", (api) => {
  try {
    api.registerActorHeaderControls?.({
      controls: [{
        icon: "fa-solid fa-signature",
        label: "MONOLITH_CRIATURAS.janela.botao",
        visible() { return game.user.isGM; },
        async onClickAction() { abrirJanela(this.document ?? this.actor); }
      }]
    });
  } catch (err) { console.warn(`${ID} | Tidy`, err); }
});

Hooks.on("getActorSheetHeaderButtons", (app, botoes) => {
  if (!game.user.isGM || !app.actor) return;
  botoes.unshift({ label: t("janela.botao"), class: "monolith-criaturas", icon: "fa-solid fa-signature", onclick: () => abrirJanela(app.actor) });
});

Hooks.on("getActorContextOptions", (_app, opcoes) => {
  opcoes.push({
    name: "MONOLITH_CRIATURAS.janela.botao",
    icon: '<i class="fa-solid fa-signature"></i>',
    condition: () => game.user.isGM,
    callback: (li) => {
      const el = li instanceof HTMLElement ? li : li?.[0];
      const actor = game.actors.get(el?.dataset.entryId ?? el?.dataset.documentId);
      if (actor) abrirJanela(actor);
    }
  });
});
