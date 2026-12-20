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
