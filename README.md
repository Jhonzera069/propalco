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

## Novidades
- **Renomear bloco direto**: na tela do repertório, toque no nome do bloco (ou no ✎ ao lado) e digite o novo nome — todas as músicas do bloco mudam de uma vez. Se o nome já existir, os dois blocos são unidos (com confirmação).
- **PDF do repertório**: 📤 em cada repertório (ou “📤 PDF” dentro dele) gera um PDF com a lista por blocos (tom e BPM) e, se quiser, as cifras completas já no tom escolhido. O PDF guarda os dados num anexo (`propalco.json`); “📥 Importar PDF” (aba Repertórios) recria o repertório como um novo. Só importa PDFs gerados pelo app (e que não foram reeditados/recomprimidos por outro programa).
- **Tons em pot-pourri**: no campo Tom, escreva `C / D` (aceita `/`, vírgula, `+`). Ao transpor, **todos** os tons mudam (`C / D` +2 → `D / E`). A grafia dos acordes (sustenido/bemol) segue o primeiro tom.
# propalco
