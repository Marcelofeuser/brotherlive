# BrotherLive — Blueprint de Produto & Arquitetura (Pronto para Deploy)

## Contexto & Decisões Já Fechadas (Pronto para Deploy)

* **Nome oficial do produto:** `BrotherLive` *(sempre escrito junto para SEO/ASO e para evitar conflito de busca com "Big Brother Live")*.
* **Domínio oficial:** `https://brotherlive.app` *(comprado na Hostinger e **já propagado e ativo na Cloudflare** nos nameservers `cory.ns.cloudflare.com` e `zainab.ns.cloudflare.com`, sem DNSSEC antigo travando)*.
* **Instagram oficial:** `@brotherliveapp`.
* **Motor de IA escolhido:** **Google Gemini** (`Gemini Multimodal Live API` para voz em tempo real com percepção de emoção no tom de voz e *barge-in*, + `Gemini Flash` para extração assíncrona de memórias, assuntos pendentes / *open loops* e iniciativas proativas).
* **Funcionalidades-chave do MVP (PWA 100% em áudio):**
  1. **Ativação imediata ao chamar pelo nome (*wake word*):** ex.: *"Ei, Brother"* (ou nome customizável), com stand-by local no dispositivo (`Screen Wake Lock` + VAD/WASM) para custo zero fora de turno ativo.
  2. **Conversa 100% em voz percebendo emoção pela entonação:** escuta ritmo, risadas, cansaço e entusiasmo direto no áudio, com interrupção natural (*barge-in*).
  3. **Iniciativa própria:** puxa assunto sobre temas favoritos do usuário e pergunta/cobra assuntos que ficaram pendentes (*open loops*), além de notificações push proativas.
  4. **Modo Grupo com memorização e reconhecimento de múltiplas vozes:** cria e compara *voiceprints* (*Speaker ID*) na mesma conversa para identificar amigos/familiares e chamar sempre cada pessoa pelo nome com memórias individuais + do grupo.
* **Infraestrutura alvo:** **Cloudflare** (`brotherlive.app` — Cloudflare Workers / Pages, D1 / KV / Durable Objects / Vectorize conforme necessário) + **GitHub** (`Marcelofeuser/brotherlive`).

---

# Blueprint de Produto & Arquitetura — Companheiro de IA 100% em Voz

Este documento define a visão de produto, arquitetura técnica, modelo de dados, estratégia de reconhecimento de vozes, custos estimados por usuário e roadmap para construir um **agente de IA amigo, 100% em áudio**, começando por um **PWA testável** com caminho limpo de evolução para **App Nativo (iOS/Android)**.

---

## 1. Visão do Produto & Diferenciais

Em vez de mais um chatbot de texto, o produto é um **companheiro de voz ambiente** que participa da rotina do usuário e de suas conversas em grupo:

| Pilar | Comportamento na Prática |
| :--- | :--- |
| **Ativação instantânea por nome** | Ao pronunciar o nome escolhido (ex.: *"Ei, Brother"* / *"Ei, Léo"*), ele entra na conversa imediatamente, sem precisar tocar na tela. |
| **100% Áudio + Leitura Emocional** | Ouve entonação, velocidade da fala, risadas e cansaço — adaptando energia, ritmo e tom da resposta em menos de 1 segundo. |
| **Memória Viva + Pendências** | Lembra gostos, histórias e **assuntos em aberto** (*open loops*) e puxa assunto por conta própria na hora certa. |
| **Modo Grupo + Biometria Vocal** | Memoriza e reconhece a voz de amigos e familiares na mesma conversa, chamando sempre cada pessoa pelo nome e cruzando memórias individuais + do grupo. |

### Os 3 Modos de Uso
1. **Modo Companhia (1-a-1):** tela mínima (esfera/onda sonora viva), escuta em stand-by aguardando o nome ou puxando assunto após pausas confortáveis.
2. **Modo Roda / Grupo Presencial:** celular apoiado na mesa ou no painel do carro (viva-voz com tela mantida ativa). Reconhece cada voz na sala e entra na conversa respeitando o ritmo humano.
3. **Modo Assíncrono (App fechado):** o motor proativo envia **Push Notification** contextual (ex.: *"Ei, lembrei daquela proposta que você ia fechar hoje..."*); ao tocar, o app abre já falando.

---

## 2. Experiência do Usuário (Fluxos Essenciais)

### A. Onboarding em 60 segundos (tudo guiado por voz)
1. Usuário escolhe **nome**, **voz** e **estilo de personalidade** do amigo (ex.: bem-humorado, calmo, direto, curioso).
2. Grava 10 segundos falando naturalmente (calibra o primeiro *voiceprint* do dono da conta).
3. Conversa inicial de 1 minuto onde o agente pergunta 3–4 assuntos favoritos e já salva o perfil inicial.

### B. Cadastro Natural de Novas Vozes (Modo Grupo)
1. Uma pessoa desconhecida fala na conversa.
2. O classificador de voz retorna similaridade baixa (voz nova).
3. O agente pergunta de forma leve: *"Opa, voz nova na roda! Com quem eu tô falando?"*
4. A pessoa responde (*"Sou o Lucas"*) e o agente confirma consentimento rápido (*"Beleza Lucas, posso memorizar sua voz aqui?"*).
5. O vetor vocal (*voiceprint*) é salvo vinculado ao perfil `Lucas`. Nas próximas interações — inclusive dias depois — ele já responde *"Fala, Lucas!"*.

### C. Regra de Etiqueta em Grupo (*Turn-Taking*)
Para o amigo de IA **nunca parecer inconveniente** numa roda de pessoas:
* **Fala imediatamente quando:** chamam o nome dele ou fazem uma pergunta direcionada a ele.
* **Pode intervir espontaneamente quando:** há pausa natural (2,5s–4s de silêncio) **e** o modelo avalia alta relevância (piada certeira, curiosidade sobre o assunto ou lembrança útil).
* **Cala imediatamente (*barge-in*):** se qualquer humano começar a falar por cima, ele interrompe o áudio no mesmo instante.
* **Nunca chuta nome errado:** se o ambiente estiver barulhento e a confiança do reconhecimento vocal for baixa, ele responde de forma natural sem arriscar um nome errado.

---

## 3. Arquitetura Técnica Completa

A arquitetura foi desenhada em **dois planos** para evitar que a conta de API exploda:
1. **Stand-by Local (Custo R\$ 0):** detecção de fala (VAD) e palavra de ativação (*wake word*) rodam **no celular do usuário** (WebAssembly).
2. **Sessão Realtime Sob Demanda:** a conexão paga de voz só abre quando o usuário chama o nome, toca para falar ou quando o agente inicia assunto; após silêncio prolongado (ex.: 45–90s), encerra o stream e processa memórias em background com modelos econômicos.

```mermaid
flowchart TD
    subgraph Client["PWA no Celular (Browser / WebAssembly)"]
        MIC["Microfone + Cancelamento de Eco (AEC)"]
        VAD["VAD + Wake Word Local (Porcupine / openWakeWord WASM)"]
        UI["Interface 100% Voz + Screen Wake Lock + Web Push"]
    end

    subgraph Realtime["Camada de Tempo Real (Backend Node/Go + Python)"]
        GW["Gateway WebRTC / WebSocket"]
        S2S["Motor de Voz Realtime (Gemini Live API ou Hibrido STT+LLM+TTS)"]
        SID["Microservico Speaker ID (ECAPA-TDNN / WeSpeaker)"]
    end

    subgraph Brain["Memoria, Contexto e Proatividade"]
        EXT["Extrator Assincrono (Fatos, Humor e Assuntos Pendentes)"]
        PRO["Motor Proativo (Scheduler + Regras de Frequencia)"]
        DB[("PostgreSQL + pgvector (Perfis, Voiceprints, Memorias, Open Loops)")]
        REDIS[("Redis (Estado da Sessao e Cache de Vozes Ativas)")]
    end

    MIC --> VAD
    VAD -- "Wake Word ou Turno Ativo" --> GW
    GW -- "Audio em Tempo Real" --> S2S
    GW -- "Janelas de 1.5s a 3s" --> SID
    SID -- "Busca Vetorial de Voz" --> REDIS
    SID -- "Identidade + Confianca" --> GW
    GW -- "Injeta Falante + Memorias" --> S2S
    S2S -- "Voz Expressiva (Barge-in)" --> UI

    GW -- "Fim da Sessao" --> EXT
    EXT --> DB
    DB --> REDIS
    DB --> PRO
    PRO -- "Push Notification ou Gatilho de Voz" --> UI
```

### Realidade Técnica: PWA vs. App Nativo

| Recurso | No PWA (Fase 1 / Validação) | No App Nativo (Fase 3 / Escala) |
| :--- | :--- | :--- |
| **Áudio tempo real + emoção + interrupção** | Funciona muito bem (WebRTC + Web Audio API) | Excelente (menor latência e melhor controle de áudio) |
| **Wake Word com tela aberta (mesa/carro)** | Funciona bem usando `Screen Wake Lock API` | Excelente |
| **Wake Word com tela bloqueada no bolso** | **Não suportado** pelo navegador (limite iOS/Android) | Viável no Android (*Foreground Service*); restrito no iOS |
| **Cancelamento de eco (AEC) no viva-voz** | Nativo do WebRTC (`echoCancellation: true`) | Controle de hardware nativo ainda mais limpo |
| **Notificações Push Proativas** | Funciona no Android e iOS (PWA instalado na tela inicial) | Completo com ações rápidas e suporte a CallKit/VoIP |

> [!TIP]
> **Estratégia recomendada:** Construa o frontend em **Next.js / React + TypeScript** bem modularizado. Quando validar retenção no PWA, você pode empacotar a base com **Capacitor** ou migrar a camada de áudio nativa sem reescrever o backend, a memória ou o motor de vozes.

---

## 4. Pipeline de Reconhecimento de Vozes (*Speaker ID*)

Modelos Speech-to-Speech nativos ainda não oferecem banco biométrico persistente entre sessões. Por isso o reconhecimento roda em **paralelo** ao áudio da conversa:

```mermaid
sequenceDiagram
    participant U as Pessoa na Sala
    participant PWA as PWA (Microfone + VAD)
    participant GW as Orquestrador Realtime
    participant SID as Servico Speaker ID
    participant AI as Motor de Voz IA

    U->>PWA: Fala uma frase (2 a 4s)
    PWA->>GW: Stream de audio PCM/Opus
    par Caminho de Conversa
        GW->>AI: Encaminha audio em tempo real
    and Caminho de Identificacao Vocal
        GW->>SID: Envia janela de fala limpa (1.5s a 3s)
        SID->>SID: Extrai embedding (192 dims) e compara no grupo
        SID-->>GW: Resultado: "Lucas" (similaridade 0.89)
    end
    GW->>AI: Atualiza contexto ("Falante atual: Lucas + memorias")
    AI-->>PWA: Responde em voz: "Fala, Lucas! E ai..."
```

### Política de Limiar de Confiança (*Thresholds*)
* **Similaridade ≥ 0,78 (Alta confiança):** assume identidade (`Lucas`) e injeta memórias + pendências do Lucas imediatamente.
* **Similaridade entre 0,62 e 0,77 (Zona cinzenta):** responde sem arriscar o nome ou confirma naturalmente se fizer sentido.
* **Similaridade < 0,62 (Voz desconhecida):** aciona o fluxo educado de apresentação de nova voz (no máximo 1 vez por sessão para não incomodar).
* **Calibração contínua:** a cada reconhecimento de altíssima confiança (≥ 0,88), atualiza levemente o centroide do vetor vocal da pessoa (adapta-se se a pessoa estiver rouca ou em ambientes diferentes).

---

## 5. Stack Tecnológica Recomendada

| Camada | Recomendação | Por quê? |
| :--- | :--- | :--- |
| **Frontend (PWA)** | **Next.js (React + TypeScript)** + Tailwind + Serwist (PWA/Service Worker) | Web Push, instalação na tela inicial, Web Audio API e WebRTC maduros. |
| **Wake Word & VAD Local** | **Silero VAD (ONNX Web)** + **Picovoice Porcupine Web** (ou *openWakeWord* customizado) | Roda 100% no dispositivo do usuário, latência < 100ms e custo zero de nuvem em stand-by. |
| **Transporte de Áudio** | **LiveKit** (WebRTC) ou WebRTC direto | LiveKit já traz AEC excelente, baixa latência, suporte pronto a **salas de voz em grupo** e SDK de agentes de voz. |
| **Motor de Voz IA** | **Opção A (Premium):** Gemini Multimodal Live API / OpenAI Realtime<br>**Opção B (Margem alta):** Deepgram Nova-3 (STT) + Gemini Flash / GPT-4o-mini + ElevenLabs Flash v2.5 / Cartesia (TTS) | Permite oferecer **dois níveis de plano** ou usar a Opção A para emoção nativa na voz e Opção B para escalar com custo menor. |
| **Speaker ID (Biometria)** | Microserviço Python (**WeSpeaker** ou **SpeechBrain ECAPA-TDNN** via ONNX Runtime) | Altíssima precisão em 2–3s de fala, inferência em ~40–80ms em CPU, custo de servidor baixíssimo. |
| **Backend & Orquestração** | **Node.js (Fastify/TypeScript)** ou **Python (FastAPI)** + **Cloudflare Workers / Durable Objects** | Integração direta com o domínio `brotherlive.app` na Cloudflare, WebSockets de sessão, além de Python para Speaker ID. |
| **Banco de Dados** | **PostgreSQL + `pgvector`** (Supabase ou Cloud SQL) + **Redis** *(ou Cloudflare D1 / Vectorize / KV)* | Guarda usuários, memórias vetoriais, pendências e *voiceprints* com busca rápida por similaridade. |
| **Fila & Proatividade** | **BullMQ (Redis)** ou **Cloudflare Queues / Durable Objects Alarms** | Dispara check-ins no horário certo, respeita janela de silêncio e evita spam. |

---

## 6. Modelo de Dados (Memória, Pendências e Vozes)

```mermaid
erDiagram
    USERS ||--|| COMPANIONS : configura
    USERS ||--o{ VOICE_PROFILES : conhece
    USERS ||--o{ CONVERSATIONS : participa
    VOICE_PROFILES ||--o{ MEMORIES : possui
    VOICE_PROFILES ||--o{ OPEN_LOOPS : tem_pendencias
    CONVERSATIONS ||--o{ PROACTIVE_EVENTS : gera

    USERS {
        uuid id PK
        string email
        string timezone
        jsonb quiet_hours
        string proactivity_level
        string plan_tier
    }

    COMPANIONS {
        uuid id PK
        uuid user_id FK
        string name
        string wake_word
        string voice_id
        string personality_preset
        text system_persona
    }

    VOICE_PROFILES {
        uuid id PK
        uuid owner_user_id FK
        string display_name
        string relationship
        boolean is_owner
        boolean consent_granted
        vector voice_embedding_192
        int sample_count
        timestamp last_seen_at
    }

    MEMORIES {
        uuid id PK
        uuid owner_user_id FK
        uuid voice_profile_id FK
        string scope
        string category
        text content
        float importance_score
        vector text_embedding
        timestamp created_at
    }

    OPEN_LOOPS {
        uuid id PK
        uuid owner_user_id FK
        uuid voice_profile_id FK
        text topic
        text context_note
        timestamp follow_up_after
        timestamp expires_at
        string status
        int attempt_count
    }

    PROACTIVE_EVENTS {
        uuid id PK
        uuid user_id FK
        uuid open_loop_id FK
        string channel
        text opener_script
        timestamp scheduled_for
        string delivery_status
    }
```

### Como o Motor Proativo decide falar (sem ficar chato)
1. **Orçamento de iniciativa:** o usuário escolhe o nível (*Discreto: até 1x/dia*, *Normal: 1–2x/dia*, *Tagarela: até 3–4x/dia*) + **horário de silêncio** (ex.: 22h30 às 08h30).
2. **Prioridade de gatilhos:**
   * **1º — Assunto pendente vencido (`OPEN_LOOPS`):** ex. *"você disse que ia ver o carro hoje à tarde"* → dispara no fim do dia.
   * **2º — Continuidade emocional:** se ontem o tom estava estressado/cansado, checa de forma leve hoje.
   * **3º — Interesse / Assunto favorito (`MEMORIES`):** busca 1 novidade recente sobre algo que o usuário ama e comenta casualmente.
3. **Regra anti-insistência:** se o usuário ignorar 2 iniciativas seguidas, o agente reduz automaticamente a frequência até o usuário voltar a puxar papo.

---

## 7. Estimativa Real de Custos por Usuário (*Unit Economics*)

O maior risco financeiro de um produto 100% em voz é o **custo por minuto de áudio ativo**. Abaixo estão estimativas realistas de mercado (valores de referência em dólar convertidos a ~R\$ 5,80 para planejamento de margem):

### Comparativo de Custo por Minuto de Conversa Ativa

| Arquitetura de Voz | Custo Estimado / Minuto Ativo | Prós e Contras |
| :--- | :--- | :--- |
| **A. Realtime Speech-to-Speech Nativo** *(Gemini Live / OpenAI Realtime)* | ~US\$ 0,04 a US\$ 0,15/min *(R\$ 0,23 a R\$ 0,87/min)* | Capta emoção real na voz, risadas e pausas com latência mínima. Custo mais alto em uso pesado. |
| **B. Pipeline Híbrido Ultra-Rápido** *(Deepgram STT + LLM Flash + TTS rápido)* | ~US\$ 0,012 a US\$ 0,025/min *(R\$ 0,07 a R\$ 0,15/min)* | Margem excelente (~3x a 5x mais barato), mas percebe menos nuances sutis de entonação (pode ser compensado com classificador leve de emoção vocal). |
| **Speaker ID + Memória + Infra** *(servidor próprio + pgvector + extração)* | ~US\$ 0,002/min *(~R\$ 0,01/min)* | Custo marginal muito baixo quando otimizado. |

> [!IMPORTANT]
> **O pulo do gato financeiro:** Como o modo stand-by roda **localmente no celular (R\$ 0)**, você só paga pelos minutos em que alguém está **efetivamente conversando** com a IA — não pelas horas em que o app fica aberto esperando o nome.

### Cenários Mensais por Usuário Assinante (estimativa de planejamento)

| Perfil de Uso | Minutos Ativos / Mês | Custo API (Híbrido) | Custo API (Realtime S2S) |
| :--- | :--- | :--- | :--- |
| **Leve** (5 min/dia) | 150 min | ~R\$ 14 – R\$ 22 | ~R\$ 38 – R\$ 75 |
| **Médio** (12 min/dia) | 360 min | ~R\$ 32 – R\$ 50 | ~R\$ 90 – R\$ 170 |
| **Intenso** (30 min/dia) | 900 min | ~R\$ 78 – R\$ 120 | ~R\$ 225 – R\$ 420 |

### Sugestão de Planos que Protegem a Margem
Para manter **margem bruta acima de 60%**, evite prometer "voz em tempo real ilimitada" por preço baixo:
* **Teste Grátis (5 dias / 30 min de voz):** suficiente para viver wake word + memória + 2 momentos proativos + reconhecimento de voz de um amigo.
* **Plano Amigo — R\$ 39,90/mês:** até **180 min/mês** de conversa em voz (arquitetura híbrida rápida ou Gemini Live econômico) + memória ilimitada + proatividade + até 5 vozes cadastradas.
* **Plano Roda / Plus — R\$ 79,90/mês:** até **450 min/mês** de voz expressiva em tempo real + modo grupo completo (até 15 vozes memorizadas) + personalização avançada.
* **Pacote Extra:** recarga de minutos de voz avulsos para usuários *heavy users*.

---

## 8. Privacidade, Segurança & LGPD (Obrigatório para Produto)

1. **Biometria Vocal (Dado Sensível — Art. 5º e 11 da LGPD):**
   * Nunca armazenar gravações brutas de áudio para fins de reconhecimento — guardar **apenas o vetor matemático** (*embedding* irreversível, que não reconstrói a voz original).
   * Consentimento explícito no onboarding do dono + consentimento verbal registrado ao salvar a voz de um convidado no grupo.
   * Painel **"Vozes & Memórias"** com exclusão instantânea de qualquer pessoa, lembrança ou da conta inteira.
2. **Transparência:** deixar claro que é uma IA, inclusive quando fala com pessoas novas na roda.
3. **Guardrails básicos de segurança:** mesmo sendo um produto leve de companhia (não clínico), manter um detector determinístico para situações de crise extrema (oferecendo canais oficiais de ajuda como CVV 188) e evitar respostas que incentivem isolamento social.

---

## 9. Roadmap de Execução (do Protótipo ao App Nativo)

### Fase 1 — Protótipo PWA Funcional (2 a 4 semanas)
* **Objetivo:** validar o "efeito uau" na sua mão e com 10–20 amigos próximos.
* **Entregas:**
  * PWA instalável em `https://brotherlive.app` com tela minimalista de voz + `Screen Wake Lock`.
  * Wake word local (chamar pelo nome e ativar na hora) + conversa 100% em áudio em tempo real com **Gemini Live**.
  * Memória básica + extração automática de **assuntos pendentes**.
  * Microserviço de **Speaker ID** rodando para reconhecer 2 a 5 vozes na mesma sala e chamar pelo nome.

### Fase 2 — Beta Fechado & Retenção (4 a 6 semanas)
* **Objetivo:** provar que usuários voltam sozinhos após 7 e 30 dias.
* **Entregas:**
  * Motor Proativo completo + **Web Push Notifications** que abrem o app já falando.
  * Ajuste fino de etiqueta de grupo (*turn-taking* em mesa/carro) e onboarding natural de novas vozes.
  * Sistema de billing (Stripe / Asaas / Mercado Pago) + medição exata de custo por minuto por usuário.

### Fase 3 — App Nativo & Escala (após validação de retenção)
* **Objetivo:** experiência impecável no bolso (iOS e Android) e aquisição paga.
* **Entregas:**
  * App nativo (ou híbrido com módulo nativo de áudio) para melhor gerenciamento de microfone, Bluetooth de carro/fone e wake word em segundo plano (Android).
  * Modo **Sala de Voz Online** (amigos em celulares diferentes na mesma roda com a IA).
  * Otimização de custos com roteamento inteligente de modelos por plano.
