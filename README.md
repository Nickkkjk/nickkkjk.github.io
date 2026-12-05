# Fichas de RPG

Site estático (HTML, CSS e JavaScript) para GitHub Pages, com login e nuvem opcionais pelo Firebase.
Sem o Firebase configurado, as fichas ficam só no navegador.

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

## Como o salvamento funciona
- Sem login: fichas no navegador.
- Com login: fichas na sua conta, separadas das fichas locais. No primeiro acesso, com a conta vazia,
  o site oferece copiar as fichas do navegador.
- Se a mesma ficha for editada em dois aparelhos ao mesmo tempo, vale a última alteração.
- Em computador compartilhado, uma cópia em cache pode permanecer no navegador mesmo após sair.
- **Exportar** continua sendo útil como backup.
