# Limbus RPG

Site estático (HTML, CSS e JavaScript) para GitHub Pages, com login e nuvem opcionais pelo Firebase.
O site exige o Firebase configurado.

## 1. Publicar no GitHub Pages
1. Crie um repositório no GitHub e envie todos estes arquivos para a raiz.
2. Em **Settings > Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Anote o endereço, por exemplo `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

## 2. Criar o projeto no Firebase
1. Em https://console.firebase.google.com crie um projeto (o Google Analytics é dispensável).
2. Na visão geral, clique no ícone **Web** (`</>`), dê um apelido e registre o app.
3. Copie os valores de `firebaseConfig` para o arquivo `firebase-config.js` (mantenha o `export`).

## 3. Ativar o login
Em **Authentication > Método de login (Sign-in method)**:
- **Google**: ative, escolha o e-mail de suporte e salve.
- **GitHub**: ative e copie a URL de callback mostrada (`https://SEU-PROJETO.firebaseapp.com/__/auth/handler`).
  1. No GitHub: **Settings > Developer settings > OAuth Apps > New OAuth App**.
  2. *Homepage URL*: o endereço do GitHub Pages. *Authorization callback URL*: a URL copiada.
  3. Gere um *Client Secret* e cole o **Client ID** e o **Client Secret** no Firebase. Salve.
  O Client Secret vai somente no Console do Firebase, nunca nos arquivos do site.

Em **Authentication > Configurações > Domínios autorizados**, adicione `SEU-USUARIO.github.io`
(só o domínio, sem `https://` e sem o nome do repositório).

## 4. Criar o banco de dados
1. Em **Databases & Storage > Firestore**, clique em **Create database**.
2. Se pedir a edição, escolha **Standard**. Local: `southamerica-east1` (São Paulo).
3. Escolha o **modo de produção**.
4. Na aba **Regras**, substitua tudo pelo conteúdo de `firestore.rules` e clique em **Publicar**.

## 5. Testar
Envie o `firebase-config.js` preenchido ao GitHub, abra o site e entre. Confira em outro aparelho.
Para testar no computador, use um servidor local (`python -m http.server`) e abra `http://localhost:8000`;
abrindo o `index.html` direto, o login não funciona. Se o domínio `localhost` não estiver na lista de
domínios autorizados, adicione-o.

## Acesso restrito (lista de e-mails)
O login é obrigatório. Para liberar alguém, no Firestore crie a coleção `permitidos` e, nela, um documento
cujo **ID é o e-mail em letras minúsculas** (campo qualquer, por exemplo `nome`). Para remover, apague o documento.
Publique também as regras de `firestore.rules`: são elas que fazem o bloqueio.

## Ícones dos ataques
A pasta `icones/` precisa ir junto para o repositório. Os nomes diferenciam maiúsculas de minúsculas.

## Visual, imagens e sons
Envie também as pastas `ui/` e `sons/`. Foto do personagem e E.G.O.s são recortados em quadrado; imagens de
itens ficam inteiras. Todas são reduzidas para até 480 px e salvas em `usuarios/{id}/imagens`.
Ao enviar uma imagem, um editor permite arrastar o quadro de recorte, redimensioná-lo (livre nos itens, quadrado em foto e E.G.O.) e escolher o tamanho final (96 a 480 px). Os sons podem ser desligados no menu.

## Efeitos de status
Edite o `efeitos.txt` (as instruções estão no topo do arquivo). Ícones próprios ficam na pasta `efeitos/` (já com 35 ícones;
`efeitos-novos-modelo.txt` traz um bloco pronto para cada um). Nas caixas de texto, e também dentro de `descricao` no próprio arquivo, escreva
`[Nome do efeito]`. Na aba **Efeitos** da ficha ficam os efeitos ativos no personagem.
Ao atualizar o site, não substitua o seu `efeitos.txt` já editado.

## Formatação de texto
`**negrito**`, `*itálico*`, `__sublinhado__` e `{18:texto maior}` (tamanhos de 10 a 40).
Os botões acima das caixas fazem isso no trecho selecionado (ou Ctrl+B, Ctrl+I, Ctrl+U).

## Fórmulas de Vida, Sanidade e Energia
Em **Status > Editar**: máximo = base + (nível − 1) × por nível. Aceitam números, `+ - * / ( )` e os
nomes dos atributos. Resultados quebrados são arredondados para baixo.

## Administrador (ver e editar as fichas de todos)
1. Publique o `firestore.rules` atual.
2. No Firestore, abra o documento do seu e-mail em `permitidos` e adicione o campo `admin`,
   tipo **boolean**, valor **true**.
3. Recarregue o site. Abaixo de **Minhas fichas** aparece **Contas registradas**: clique em uma conta
   para ver e editar as fichas dela.

Para conferir, abra o menu ☰: ao lado do seu e-mail deve estar escrito **Administrador**.
O nome e o e-mail de cada jogador aparecem depois que ele entrar uma vez na versão nova.
Se duas pessoas editarem a mesma ficha ao mesmo tempo, vale a última alteração.

## Combate
Só o administrador cria e apaga combates (tela de fichas, painel **Combates**) e escolhe quem participa.
Cada ficha tem a aba **Combate** com os combates em que está.
- Jogadores veem na lista só nome, foto, nível, Vida, Sanidade e PE dos outros jogadores, e a ficha completa apenas da própria. Só o administrador abre a ficha de qualquer um. As **Anotações** nunca são compartilhadas.
- Fichas do administrador entram ocultas (só a iniciativa aparece). Libere item por item em **O que os jogadores veem**.
- A cópia mostrada no combate é atualizada quando o dono da ficha (ou o administrador) a salva com o site aberto.
- Cada combate tem **Rodada** e **Turno**; **Próximo turno** avança na ordem de iniciativa. Com a caixa marcada, ao fim de cada rodada todos rolam a iniciativa de novo (só quem tem as Perícias visíveis).
- Em **O que os jogadores veem** dá para liberar ataques um a um.
- Para vários inimigos iguais, duplique a ficha: cada uma tem a própria Vida.

## Overlay para o OBS
1. Publique o `firestore.rules` atualizado e envie `overlay.html`, `overlay.css` e `overlay.js`.
2. Entre como administrador. No painel **Combates**, clique em **Criar link do overlay** e copie o link.
3. No combate desejado, clique em **Mostrar no overlay**.
4. No OBS: **Fontes > + > Navegador**, cole o link, largura 1920 e altura 1080. O fundo é transparente.

À esquerda aparece a iniciativa (atual, próximo e último); embaixo, a mão do jogador da vez; à direita, os recursos de pecado dele.
Mão e recursos só aparecem no turno de jogadores. O overlay atualiza enquanto o site estiver aberto na sua conta.
O link é secreto: quem o tiver vê o overlay (sem login). **Gerar novo link** invalida o anterior.

## Humanitas e Chance de Corrosão
Humanitas pode passar do limite: abaixo do limite é Estável; a partir de 1×, Instável; de 2×, Perigo; de 3×, Crítico.
Chance de Corrosão (aba E.G.O.s): 2% para cada 1% de Sanidade abaixo de 50%, até 100%.

## Como o salvamento funciona
- As fichas ficam na sua conta. No primeiro acesso, com a conta vazia,
  o site oferece copiar as fichas do navegador.
- Se a mesma ficha for editada em dois aparelhos ao mesmo tempo, vale a última alteração.
- Em computador compartilhado, uma cópia em cache pode permanecer no navegador mesmo após sair.
- **Exportar** continua sendo útil como backup.

## Cartões minimizáveis e edição limpa

- Itens, E.G.O.s, Presentes, Habilidades e Ataques começam minimizados (foto e nome); clique no cartão para expandir.
- "Excluir" fica dentro da janela de **Editar** de cada cartão/variante. Os "×" de Resistências/Fraquezas aparecem só no modo editar da Defesa, e o de Perícias só no novo botão ✎ Editar da aba.
- Ataques e variantes têm **Crítico** (inteiro de 1 a 20) e **Multiplicador** (número); o subtítulo mostra apenas Dano · Crítico · Mult., abaixo do nome.
