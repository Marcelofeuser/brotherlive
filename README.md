# BrotherLive

**Seu companheiro de IA 100% em voz para o dia a dia e para a roda de amigos.**

* **Domínio oficial:** [https://brotherlive.app](https://brotherlive.app)
* **Instagram oficial:** [@brotherliveapp](https://instagram.com/brotherliveapp)

---

## O que já está implementado nesta versão

1. **Landing Page Oficial (`/`)** — apresentação editorial do BrotherLive, simulador interativo do **Modo Roda** com leitura de emoção e resposta em voz alta PT-BR, tabela de planos e formulário funcional de **Lista VIP** (`/api/waitlist`).
2. **Protótipo PWA 100% em Voz (`/?mode=app`)** — instalável em Android e iOS (`public/manifest.webmanifest` + `public/sw.js`), com `Screen Wake Lock` e interface centrada na Esfera Acústica (`src/components/AcousticOrb.tsx`).
3. **Ativação pelo nome (*Wake Word* local):** escuta contínua no navegador procurando `"Ei, Brother"` (ou o nome configurado nos ajustes) e entrada imediata no turno de voz, com interrupção natural (*barge-in*).
4. **Leitura de Emoção & Biometria Vocal (*Speaker ID*):** módulo Web Audio DSP (`src/services/audioBiometrics.ts`) que estima pitch ($F_0$), cadência prosódica e extrai um vetor acústico L2-normalizado de 32 bandas para memorizar e reconhecer múltiplas vozes na mesma conversa, sem guardar áudio bruto (LGPD).
5. **Motor Duplo Google Gemini (`src/services/geminiEngine.ts`):**
   * **Gemini Multimodal Live API (WebSocket bidirecional PCM 16kHz / 24kHz)** ao vivo.
   * **Gemini 2.5 Flash** para conversa e extração automática de memórias e **assuntos pendentes** (*open loops*), além de um **Modo Demo PT-BR zero-config** que responde em voz alta mesmo antes de inserir uma chave API.
6. **Iniciativa Própria & Privacidade LGPD:** disparo proativo cobrando assuntos pendentes, suporte a notificação push de teste e painel com exclusão total de *voiceprints* e memórias em 1 toque.

---

## Estrutura do Projeto

* `src/components/LandingView.tsx` — Landing page, simulador de grupo e Lista VIP
* `src/components/VoiceCompanionApp.tsx` — Protótipo PWA ambiente em voz + gavetas de Vozes, Memórias/Pendências e Ajustes Gemini
* `src/components/AcousticOrb.tsx` — Esfera acústica Canvas 60fps reativa ao microfone e fala
* `src/services/audioBiometrics.ts` — DSP de espectro, pitch, prosódia emocional e *voiceprints* de 32 dimensões
* `src/services/geminiEngine.ts` — Gemini Live WebSocket, Gemini 2.5 Flash, síntese PT-BR e motor demo local
* `src/services/storage.ts` — Persistência local e controle LGPD
* `worker/index.ts` e `wrangler.jsonc` — Worker Cloudflare com Static Assets (`./dist`) e rotas `/api/health` e `/api/waitlist`
* [`docs/BLUEPRINT.md`](docs/BLUEPRINT.md) — Blueprint completo de produto, arquitetura, *unit economics* e roadmap

---

## Rodando Localmente

```bash
npm install
npm run dev
```

* Landing Page: `http://localhost:5173/`
* Protótipo PWA direto: `http://localhost:5173/?mode=app`

Para validar tipos, lint e build de produção:

```bash
npm run build
npm run lint
```

---

## Deploy na Cloudflare (`brotherlive.app`)

O repositório já está configurado em [`wrangler.jsonc`](wrangler.jsonc) com `name: "brotherlive"`, `assets.directory: "./dist"`, `build.command: "npm run build"` e rotas de domínio personalizado para `brotherlive.app` e `www.brotherlive.app`.

* **Via painel Cloudflare (Connect to Git):** em *Workers & Pages → Create → Workers → Connect to Git*, selecione `Marcelofeuser/brotherlive` (branch `main`). A Cloudflare executará `npm run build` e publicará automaticamente em `brotherlive.app`.
* **Via CLI / plugin Cloudflare:** autentique e rode `npm run build && npx wrangler deploy`.
