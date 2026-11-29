# NOTAH CINE TV - Versão PC / Notebook (Windows)

Aplicativo desktop para Windows baseado no **NOTAH CINE TV**, com entrada exclusiva por **DNS, Usuário e Senha** e gerenciador interno de servidores DNS.

## Servidores DNS pré-cadastrados
- **Pulse Black 1:** `http://dns2.ppblack.com`
- **Pulse Black 2:** `http://dns.pulseblack.cc`
- **Pulse PP:** `http://dns.pulsepp.com`
- **Servidor Neflex:** `http://seven.srvz.top`
- **Servidor Neotv:** `http://neotvv.ddns.net:80`
- **Servidor Conect:** `http://connstar.xyz`

Você pode adicionar novos DNS ou remover antigos diretamente na tela de login clicando em **"+ Adicionar / Gerenciar DNS"**.

## Como gerar o instalador Windows (`.exe`) pelo GitHub Actions
1. Crie um repositório novo no GitHub (ex.: `NotahCinePC`).
2. Extraia este ZIP no seu computador e **arraste as pastas e arquivos da raiz** (`assets`, `renderer`, `main.js`, `preload.js`, `package.json`, `README.md`) para o repositório (são apenas 9 arquivos — bem abaixo do limite do navegador).
3. Crie o arquivo `.github/workflows/build-windows.yml` com o conteúdo que está dentro da pasta `.github/workflows/` do ZIP (ou faça upload dele também).
4. Abra a aba **Actions** no GitHub, aguarde o build ficar verde e baixe o artefato **`NOTAH-CINE-TV-Windows-Instalador`** contendo o **`NOTAH-CINE-TV-Setup-1.0.0.exe`**.
