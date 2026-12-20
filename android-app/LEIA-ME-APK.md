# Pro Palco — APK Android (offline)

O app abre sem internet: a interface fica dentro do APK e os dados ficam em **SQLite** no aparelho.
Quando a internet volta, as alterações são enviadas ao servidor (Render) e as novidades de outros aparelhos são baixadas.

## 1) Atualizar o servidor no Render (obrigatório, uma vez)
O servidor ganhou CORS, login por token e `/api/ping`. Suba o código para o GitHub (`git add . && git commit -m "app android" && git push`);
o Render faz o deploy sozinho. Teste: abra `https://SEU-APP.onrender.com/api/ping` → deve mostrar `{"ok":1}`.
(Opcional: no Render, health check path = `/api/ping`.)

## 2) Informar a URL do servidor
Edite `android-app/api-url.txt` e deixe só a URL HTTPS do Render, sem barra no final:
`https://SEU-APP.onrender.com`

## 3) Gerar o APK (escolha um)
**A) GitHub Actions (mais fácil, sem instalar nada)**
1. `git push` do projeto. 2. No GitHub: aba **Actions → Gerar APK Android → Run workflow**.
3. Ao terminar (~5 min), abra a execução → **Artifacts → pro-palco-apk** → baixe o zip e extraia `app-debug.apk`.

**B) No seu Linux**
```bash
sudo apt install openjdk-17-jdk nodejs npm unzip
# Android SDK: instale o Android Studio, ou as "command line tools" e rode:
#   sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"
export ANDROID_HOME=$HOME/Android/Sdk
cd android-app && ./build-apk.sh        # gera ../apk/pro-palco.apk
```

## 4) Instalar no celular
Copie o `.apk`, abra no aparelho e permita "instalar apps desconhecidos". É um APK de teste (assinatura debug): serve para uso próprio.

## 5) Primeiro uso e rotina
- **O primeiro login precisa de internet** (o servidor gratuito pode levar até 1 min para acordar). Depois disso o app abre direto, mesmo sem internet.
- Offline você pode cadastrar, editar e excluir repertórios, músicas, shows e documentos. Aparece "Sem conexão" na conta; nada se perde.
- Ao voltar a internet (ou ao abrir o app/voltar para ele), a sincronização é automática (também tenta a cada 30 s).
- Conta (nome/senha) e recuperação de senha só funcionam online.
- Exportar: abre o menu Compartilhar do Android para salvar/enviar o arquivo.
- Sair da conta apaga os dados deste aparelho (se houver alterações não enviadas o app avisa antes).

## 6) Atualizar o app depois
Mudou algo em `public/`? Gere o APK de novo (passo 3) e instale por cima (mantém os dados).
Mudou a URL do Render? Atualize `api-url.txt` e gere de novo.

## Testes recomendados no aparelho
1. Entrar online → ver seus repertórios. 2. Modo avião → criar música, editar outra, excluir uma → fechar e abrir o app (dados continuam).
3. Desligar o modo avião → em até 30 s o servidor recebe tudo (confira na versão web).
