# Pro Palco — servidor Node.js + MySQL

App de repertório, cifras e modo show com **contas de usuário** e dados salvos em **MySQL**.
Qualquer página ou rota da API sem login redireciona para `/login.html` (a API responde 401).

## Rodar (Node 18+ e MySQL 8 / MariaDB 10.5+)
1. `npm install`
2. Copie `.env.example` para `.env` e preencha `JWT_SECRET` (gere com o comando do próprio arquivo) e os dados do MySQL.
3. Crie o banco: o servidor tenta criar sozinho; se o seu usuário não tiver permissão, rode `mysql -u root -p < schema.sql`.
4. `npm start` e abra http://localhost:3000 → crie sua conta.

## Rodar com Docker (sobe MySQL + app)
```
export JWT_SECRET=$(openssl rand -hex 32) DB_PASS=uma-senha-forte
docker compose up -d --build
```

## No celular Android
- Mesma rede Wi‑Fi: abra `http://IP-DO-COMPUTADOR:3000` no Chrome.
- Para instalar como app e usar offline é preciso **HTTPS** (Render, Railway, VPS com Caddy/Nginx etc.). Com HTTPS defina `COOKIE_SECURE=true`.
- Menu do Chrome → “Instalar app” / “Adicionar à tela inicial”.

## Como funciona
- Senhas com bcrypt; sessão em cookie `httpOnly` (JWT, 30 dias); limite de 10 tentativas de login falhas / 15 min por IP.
- Tabelas: `users`, `repertoires`, `songs`, `shows` e `prefs`. O app envia só as linhas que mudaram (`POST /api/sync`), em uma transação; a última alteração de cada linha vale. Contas da versão anterior (tabela `app_data`, em JSON) são convertidas automaticamente no primeiro acesso.
- Sem internet o app continua funcionando e envia as alterações na próxima gravação.
- API: `POST /api/register|login|logout`, `GET /api/me`, `GET /api/data`, `POST /api/sync`, `PATCH /api/me`, `POST /api/password`.

## Recuperar senha
Na tela de login, “Esqueci minha senha” envia um link (válido por 1 hora, uso único) para o e-mail da conta.
- Para enviar e-mails de verdade, preencha `SMTP_*` e `APP_URL` no `.env` (Gmail: senha de app; ou Brevo, Mailgun, etc.).
- Sem SMTP configurado, o link aparece no **console do servidor** (útil para testar no seu computador).
- Tabelas novas: `docs` (relatórios, lixeira e versões de músicas) e `password_resets`. Colunas novas: `songs.sg` (tom por cantor) e `shows.fin` (financeiro).

## Cifras (embutido no index.html)
Reconhecimento, transposição e renderização de acordes ficam em o bloco "chords.js" embutido em `public/index.html` (cópia para testes em `tests/chords.js`) (sem dependências, funciona offline).
Entende notação brasileira e internacional: `C#m7`, `Bb7(9)`, `F#m7(b5)`, `A7M`, `C7M(9)`, `E7/9`, `E7(4/9)`, `Ab6/9`, `Bº`, `G7+`, `Bbmaj7`, `Csus4`, `D/F#` etc.
A grafia (sustenido ou bemol) segue o tom de destino. Linhas como `[Intro] Am  F  C  G` e `Intro: C  G` também são reconhecidas.

## Blocos, exportação e pot-pourri
- **Renomear bloco:** botão ✎ no título do bloco. Renomeia em todas as músicas do bloco; se o nome já existir, oferece juntar.
- **Exportar / importar repertório:** ⬇ no cartão do repertório (ou "Exportar" na tela de músicas) gera `nome.propalco.json` com cifras, blocos e tons. "⬆ Importar" na tela Repertórios adiciona como novo repertório, sem apagar nada. Também aceita arquivo de backup completo.
- **Pot-pourri:** cada parte começa com um marcador de seção contendo o tom, por exemplo `[Eu te Seguro - Tom: G]`. O tom mostrado vira `G → D → Em`, a transposição move todas as partes juntas e cada parte usa a grafia (# ou b) do seu próprio tom. Use "🎼 Pot-pourri" na tela de músicas para juntar músicas existentes, ou "+ Parte de pot-pourri" no editor da cifra.

## Tom com vários tons (pot-pourri)
No campo **Tom** você pode digitar `C / D`, `Dm/Em` ou `G, D e Em`. Ao transpor, todos os tons são ajustados (`C / D` +2 → `D / E`).
Para trocar o tom no meio da cifra, marque a parte com `[Nome - Tom: D]` ou uma linha `Tom: D`.
