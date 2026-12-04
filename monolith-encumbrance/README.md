# Monolith: Encumbrance

Carga configurável para dnd5e 5.2 (Foundry 13). Substitui o Variant Encumbrance + Midi.

## Como funciona

- O peso carregado vem do próprio dnd5e (itens, moedas, contêineres), com multiplicadores opcionais para itens equipados e não equipados.
- Cada **faixa** tem um limite em vezes a Força (ampliado pelo tamanho e por Constituição Poderosa, se ligado). A faixa aplicada é a de maior limite que o peso ultrapassa.
- A faixa vira um **efeito ativo** no personagem, atualizado sozinho quando itens, moedas, Força ou tamanho mudam.
- Ao abrir o mundo, o módulo oferece desligar a regra de carga do próprio dnd5e, para a redução de deslocamento não contar em dobro. O peso continua sendo calculado.

## Editar as faixas

Configurar Definições > Monolith: Encumbrance > **Editar faixas de carga**. Para cada faixa:

- **Acima de N x Força** define o limite em libras por ponto de Força. O editor mostra o equivalente na unidade de peso do mundo, antes dos ajustes de tamanho. Em mundos métricos, os limites das faixas do livro equivalem a 2,5 kg e 5 kg por ponto de Força.
- **Deslocamento**: sem mudança, reduzir em, multiplicar por ou definir em (na unidade de distância do mundo).
- **Desvantagem**: grade por habilidade (FOR, DES, CON, INT, SAB, CAR) e tipo de rolagem (ataques, testes, resistências). Testes incluem perícias.
- **Efeitos extras**: mudanças livres de efeito ativo, uma por linha, no formato `chave | modo | valor`. Exemplos:
  ```
  system.attributes.ac.bonus | add | -1
  system.bonuses.abilities.skill | add | -2
  system.attributes.init.bonus | add | -2
  ```
  Modos: add, multiply, override, upgrade, downgrade.
- **Ícone** e **descrição** do efeito.

**Restaurar regra de Monolith** volta às faixas do livro. Acima de 5 x Força em libras, o personagem fica Sobrecarregado e perde 10 pés de deslocamento. Acima de 10 x Força em libras, fica Severamente Sobrecarregado, perde 20 pés e tem desvantagem em testes de habilidade, ataques e testes de resistência de FOR, DES e CON. A faixa opcional "Acima da Capacidade" fica desativada.

Ao abrir um mundo com a configuração antiga de unidade salva, o módulo remove essa configuração e avisa o GM ativo em mensagem privada. O GM também recebe um aviso quando os multiplicadores das duas faixas do livro divergem de 5 e 10. As faixas salvas são preservadas.

Console: `game.modules.get("monolith-encumbrance").api` (`faixaAtual(actor)`, `pesoCarregado(actor)`, `limite(actor, faixa)`, `recalcularTodos()`, `abrirEditor()`).

Com este módulo ativo, a Sobrecarga do Monolith: Regras da Casa se desliga sozinha.
