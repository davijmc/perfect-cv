# Perfect CV

Aplicação web local para criação, adaptação inteligente e gestão de currículos de alta conversão (ATS-friendly) com IA multi-provedor (Gemini, OpenAI, Claude, Groq, Ollama e OmniRoute), auto-preenchimento via upload de currículo antigo e carrossel de 5 estilos visuais.

---

## ⚡ Como Rodar Localmente

### Pré-requisitos
* [Node.js 18+](https://nodejs.org/) instalado.

### 1. Instalar Dependências e Iniciar
Abra o terminal na pasta do projeto e execute:

```bash
npm install
npm run dev
```

Acesse **`http://localhost:3000`** no seu navegador.

---

## 🚀 Como Começar em 3 Passos

1. **Configurar IA**: Acesse a aba **Configurações**, escolha seu provedor (ex: [chave gratuita do Google Gemini](https://aistudio.google.com/app/apikey)), teste a conexão e salve.
2. **Preencher Perfil**: Acesse a aba **Meu Perfil** e suba seu currículo atual (PDF ou Word) para a IA preencher seus dados automaticamente.
3. **Gerar e Exportar**: Acesse a aba **Gerador de CV**, informe a vaga alvo, escolha o nível de detalhe (Enxuto vs. Detalhado), alterne entre os 5 estilos no carrossel e clique em **Exportar PDF**.

---

## 🔒 Privacidade e Armazenamento Local

* Todas as chaves de API, perfil mestre e currículos gerados ficam salvos exclusivamente no seu computador na pasta local `data/`.
* A pasta `data/` está estritamente protegida no `.gitignore` para garantir que seus dados pessoais e credenciais nunca sejam expostos no Git.

---

## 🛡️ Segurança local

* **Bind restrito a loopback**: os scripts `npm run dev` e `npm run start` iniciam o Next.js preso em `127.0.0.1` (`-H 127.0.0.1`), evitando exposição acidental na rede local.
* **Proteção nas rotas `/api/*`**: o proxy (`proxy.ts`) valida todas as requisições de API contra DNS rebinding e CSRF:
  * **Host**: aceita apenas `localhost`, `127.0.0.1` e `[::1]` (bloqueando acesso por IP de rede ou domínios externos com `403`).
  * **Origin / Sec-Fetch-Site**: em métodos que alteram dados (`POST`, `PUT`, `PATCH`, `DELETE`), exige que `Origin` pertença à lista permitida e coincida com o `Host` (incluindo porta), e bloqueia `Sec-Fetch-Site: cross-site` com `403`.
  * **Content-Type**: exige `application/json` em `POST`/`PUT`/`PATCH` (retornando `415` caso contrário), exceto nas rotas de upload (`/api/profile/upload` e `/api/profile/photo`), que aceitam `multipart/form-data`.
* **Validação do `baseUrl` e proteção contra desvio de chave**:
  * **Formato e esquemas permitidos**: o `baseUrl` de cada provedor (`lib/ai/base-url.ts`) pode ficar vazio (usa o padrão do provedor) ou deve ser uma URL absoluta válida sem credenciais embutidas (`user:pass@`), sem query string (`?`) e sem fragmento (`#`). Apenas `https://` é aceito para hosts externos; `http://` é permitido somente para loopback explícito (`localhost`, `127.0.0.1` ou `[::1]`, mantendo o Ollama local). Hosts de metadados e link-local (`169.254.0.0/16`, `metadata.google.internal`, `fe80::/10`) são bloqueados mesmo em `https://`, e a mesma validação é aplicada defensivamente em `lib/ai/client.ts`.
  * **Reinformar chave ao trocar `baseUrl`**: ao alterar o `baseUrl` de um provedor que já possui chave salva em `POST /api/config`, é obrigatório informar a chave de API novamente (ou enviar `clearApiKey: true`). Em `POST /api/config/test-connection`, a chave salva em disco só é reutilizada se o `baseUrl` enviado coincidir (normalizado, tratando vazio como padrão) com o `baseUrl` salvo do provedor.
* **Docker ou proxy reverso (`PERFECT_CV_ALLOWED_HOSTS`)**: caso precise expor o app em container ou atrás de um proxy reverso, ajuste o bind passando `-H` (ex.: `npx next start -H 0.0.0.0`) e libere os hosts extras na variável de ambiente `PERFECT_CV_ALLOWED_HOSTS` (lista separada por vírgula, ex.: `PERFECT_CV_ALLOWED_HOSTS=cv.local,192.168.1.50`).

---

## 📚 Documentação Adicional

* [Arquitetura Técnica Detalhada](docs/architecture.md)
* [Guia do Usuário Completo](docs/user-guide.md)
* [Especificação de Design](docs/superpowers/specs/2026-10-27-perfect-cv-architecture.md)
