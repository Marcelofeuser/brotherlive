# BrotherLive

**Seu companheiro de IA 100% em voz para o dia a dia e para a roda de amigos.**

* **Site / App (PWA):** [https://brotherlive.app](https://brotherlive.app)
* **Instagram oficial:** [@brotherliveapp](https://instagram.com/brotherliveapp)

---

## Os 4 Pilares do BrotherLive

1. **Ativação instantânea pelo nome (*Wake Word*):** basta chamar pelo nome (ex.: *"Ei, Brother"*) para iniciar a conversa na hora, com detecção local no dispositivo (`Screen Wake Lock` + VAD/WASM) para custo zero fora do turno ativo.
2. **100% Áudio com Percepção Emocional (*Google Gemini Live*):** escuta ritmo, risadas, cansaço e entusiasmo direto na entonação da voz e responde em português natural com interrupção instantânea (*barge-in*).
3. **Memória Viva & Iniciativa Própria (*Gemini Flash*):** guarda gostos, histórias e **assuntos pendentes** (*open loops*), puxando conversa por conta própria no momento certo e via notificações push.
4. **Modo Grupo com Reconhecimento de Vozes (*Speaker ID*):** memoriza e reconhece múltiplas vozes (*voiceprints*) na mesma conversa presencial ou em grupo, chamando cada pessoa pelo nome e cruzando memórias individuais + coletivas.

---

## Stack Planejada

* **Frontend (PWA):** Next.js (React + TypeScript) + Tailwind + Web Audio API / WebRTC + Serwist (PWA & Web Push)
* **Wake Word & VAD Local:** Silero VAD (ONNX Web) + Porcupine / openWakeWord (WASM)
* **Motor de Voz & Inteligência:** Google Gemini (`Gemini Multimodal Live API` para áudio em tempo real + `Gemini Flash` para extração de memórias e motor proativo)
* **Biometria Vocal (*Speaker ID*):** Microserviço Python com *voiceprint embeddings* (WeSpeaker / SpeechBrain ECAPA-TDNN)
* **Infraestrutura & Domínio:** Cloudflare (`brotherlive.app` — Workers / Pages, Durable Objects, D1 / KV / Vectorize)

---

## Documentação & Arquitetura

Consulte o blueprint completo de produto, fluxos de UX, arquitetura técnica, modelo de dados, *unit economics*, LGPD e roadmap em:

* [`docs/BLUEPRINT.md`](docs/BLUEPRINT.md)
