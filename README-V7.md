# BINGO 75 — V7 (V6 + layout adaptativo por dispositivo)

> **Atenção antes de subir para o GitHub:** se o seu `config-V7.js` já está configurado e funcionando com o `apiKey` completo (39 caracteres) no projeto `bingo-f3c70`, **não substitua** esse arquivo — mantenha o seu `config-V7.js` atual ou copie suas credenciais do Console do Firebase (`Configurações do projeto → Seus aplicativos → Web`) para o `config-V7.js` deste pacote.

Tem todas as correções do V6 mais detecção de aparelho:
- **Controle:** celular · tablet · PC
- **Telão:** celular · tablet · TV · projetor

| Aparelho | Layout |
|---|---|
| Controle celular | 1 coluna, botões grandes, barra Sortear/Enviar fixa no rodapé, grade 5 colunas |
| Controle tablet | deitado: 2 colunas; em pé: 1 coluna com barra fixa; alvos de toque maiores |
| Controle PC | 2 colunas, atalhos `S` / `Enter` / `L` |
| Telão celular | em pé: bola no topo + 5 colunas B-I-N-G-O; deitado: compacto |
| Telão tablet | em pé/4:3: bola em faixa no topo + grade; deitado largo: bola à esquerda |
| Telão TV | bola e números grandes, margem de segurança (overscan), sem botões/cursor após inatividade |
| Telão projetor | fundo preto, alto contraste, células apagadas legíveis; 4:3 usa faixa no topo |

## Detecção — seja realista
Por user-agent + tipo de ponteiro + tamanho de tela. Celular/tablet/TV Box/Smart TV são bem detectados. **TV x projetor não são distinguíveis com certeza**: computador comum → *projetor*; monitor ≥ 2560 px → *TV*. Se errar: menu **Layout** no cabeçalho, tecla **L**, ou `?layout=tv|projetor|tablet|celular|pc` na URL (fica salvo no aparelho).

## Testar V6 e V7 juntos
Mesma pasta/origem: o Service Worker é compartilhado (o último aberto assume), mas os caches de cada versão são preservados (`bingo75-v7-*`). Para teste limpo, use pastas separadas.

---

## Atualização final (desempate seguro + offline reforçado)
- **Pop-up ao sair do desempate:** "Voltar ao Bingo?" (Ficar no desempate / Voltar ao Bingo). Vale no controle e na tela dedicada. `Esc` ou toque fora cancela.
- **Pop-up ao entrar:** "Abrir desempate no telão?" evita troca acidental do telão ao vivo.
- **Saída sempre liberada:** funciona antes, durante e depois da contagem, e mesmo com bola pendente (a bola continua pendente e pode ser enviada depois).
- **Corrigido:** sair no meio da contagem fazia o telão ser puxado de volta ao desempate cerca de 5 s depois. Agora, ao voltar ao bingo (ou enviar uma bola), o desempate é encerrado de vez (`rodadaId` incrementado e timer cancelado).
- **Sem Internet:** a página abre na hora (`sw-V7.js` com timeout de 3,5 s); bolas ficam salvas no aparelho (`localStorage` + `IndexedDB` + fila FIFO) e sincronizam sozinhas via `transaction()` idempotente quando a conexão volta, sem perder nada.

## Publicação no GitHub Pages
1. Suba os arquivos na raiz do repositório (mantendo seu `config-V7.js` atual com o `apiKey` completo).
2. No Console do Firebase (`bingo-f3c70`), publique o conteúdo de `regras-firebase-V7.json` em **Realtime Database → Regras**.
3. No GitHub, confirme **Settings → Pages → Branch: `main` / `(root)`**.
