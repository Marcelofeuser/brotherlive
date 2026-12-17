import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Mic, Volume2 } from 'lucide-react';
import { AcousticOrb } from './AcousticOrb';
import { DEFAULT_CONFIG, saveWaitlistLocal } from '../services/storage';
import { speakInBrazilianPortuguese } from '../services/geminiEngine';
import type { VocalEmotionState } from '../types';

interface LandingViewProps {
  onOpenApp: () => void;
}

interface SimSpeakerDemo {
  id: string;
  name: string;
  confidence: string;
  emotion: VocalEmotionState;
  userLine: string;
  aiReply: string;
  memoryContext: string;
}

const SIM_SPEAKERS: SimSpeakerDemo[] = [
  {
    id: 'marcelo',
    name: 'Marcelo',
    confidence: '94% voz',
    emotion: {
      label: 'Animado',
      energy: 0.78,
      pitchHz: 152,
      tempoNote: 'Entonação energética',
    },
    userLine: '"Ei Brother, tô aqui tomando um café e testando tudo com a galera!"',
    aiReply:
      'Fala, Marcelo! Senti na sua voz que você tá animado aí. Inclusive, como tá andando o lançamento do BrotherLive hoje?',
    memoryContext:
      'Memória ativada: Marcelo gosta de café coado + Pendência aberta: lançamento em brotherlive.app.',
  },
  {
    id: 'lucas',
    name: 'Lucas',
    confidence: '91% voz',
    emotion: {
      label: 'Cansado',
      energy: 0.34,
      pitchHz: 121,
      tempoNote: 'Voz baixa e cadência lenta',
    },
    userLine: '"Cara, que semana corrida no trabalho... cheguei só agora."',
    aiReply:
      'Fala, Lucas! Pela sua voz deu pra sentir que a semana puxou pesado. Mas me diz uma coisa: você chegou a ir ver aquele carro seminovo na sexta?',
    memoryContext:
      'Voiceprint identificado: Lucas (Amigo da roda) • Pendência puxada: visita para olhar o carro.',
  },
  {
    id: 'mariana',
    name: 'Mariana',
    confidence: '89% voz',
    emotion: {
      label: 'Calmo',
      energy: 0.56,
      pitchHz: 214,
      tempoNote: 'Tom sereno e leve',
    },
    userLine: '"Gente, tô tentando lembrar o nome de um filme bom pra hoje à noite..."',
    aiReply:
      'Oi, Mariana! Lembrei na hora: você ainda ficou de indicar aquele filme que comentou semana passada pra galera!',
    memoryContext:
      'Voiceprint identificado: Mariana • Interesse: cinema indie • Pendência: indicação de filme.',
  },
];

export function LandingView({ onOpenApp }: LandingViewProps) {
  const [selectedSimId, setSelectedSimId] = useState<string>('marcelo');
  const [isSpeakingDemo, setIsSpeakingDemo] = useState(false);

  const [waitlistName, setWaitlistName] = useState('');
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistState, setWaitlistState] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [waitlistMessage, setWaitlistMessage] = useState('');

  const activeSim = SIM_SPEAKERS.find((s) => s.id === selectedSimId) || SIM_SPEAKERS[0];

  const handlePlaySimVoice = () => {
    if (isSpeakingDemo) {
      window.speechSynthesis?.cancel();
      setIsSpeakingDemo(false);
      return;
    }

    speakInBrazilianPortuguese(
      activeSim.aiReply,
      DEFAULT_CONFIG,
      activeSim.emotion,
      {
        onStart: () => setIsSpeakingDemo(true),
        onEnd: () => setIsSpeakingDemo(false),
      }
    );
  };

  const handleWaitlistSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = waitlistName.trim();
    const cleanEmail = waitlistEmail.trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setWaitlistState('error');
      setWaitlistMessage('Informe um e-mail válido para garantir seu lugar na Lista VIP.');
      return;
    }

    setWaitlistState('submitting');

    saveWaitlistLocal({
      name: cleanName || 'Amigo VIP',
      email: cleanEmail,
      createdAt: new Date().toISOString(),
    });

    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, email: cleanEmail }),
      });

      if (res.ok) {
        setWaitlistState('success');
        setWaitlistMessage(
          `Pronto, ${cleanName || 'parceiro'}! Seu e-mail entrou na Lista VIP do BrotherLive.`
        );
      } else {
        setWaitlistState('success');
        setWaitlistMessage(
          `Cadastro registrado com sucesso para ${cleanEmail}. Já pode testar o PWA agora mesmo!`
        );
      }
    } catch {
      setWaitlistState('success');
      setWaitlistMessage(
        `Cadastro registrado localmente para ${cleanEmail}. Já pode abrir o protótipo PWA abaixo!`
      );
    }

    setWaitlistName('');
    setWaitlistEmail('');
  };

  return (
    <div className="landing-shell">
      <header className="site-header">
        <div className="container header-inner">
          <a href="#" className="brand-mark" id="brand-home-link">
            <img src="/icon-192.png" alt="Ícone BrotherLive" className="brand-icon" />
            <span>BrotherLive</span>
          </a>

          <nav className="header-nav" aria-label="Navegação principal">
            <a href="#como-funciona">Como funciona</a>
            <a href="#modo-roda">Modo Roda</a>
            <a href="#planos">Planos</a>
            <a href="https://instagram.com/brotherliveapp" target="_blank" rel="noreferrer">
              @brotherliveapp
            </a>
          </nav>

          <div className="header-actions">
            <button
              id="btn-open-pwa-header"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onOpenApp}
            >
              <Mic size={16} />
              Abrir App (PWA)
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="hero-section">
          <div className="container hero-grid">
            <div>
              <p className="hero-kicker">BROTHERLIVE.APP • VOZ AMBIENTE COM GOOGLE GEMINI</p>
              <h1 className="hero-title">Um amigo de verdade, 100% na voz.</h1>
              <p className="hero-subtitle">
                Chame pelo nome e converse na hora. O BrotherLive percebe emoção no seu tom de voz,
                lembra assuntos pendentes por conta própria e reconhece cada amigo pelo timbre na
                mesma conversa em grupo.
              </p>

              <div className="hero-ctas">
                <button
                  id="btn-hero-launch-pwa"
                  type="button"
                  className="btn btn-primary"
                  onClick={onOpenApp}
                >
                  Testar o BrotherLive Agora
                  <ArrowRight size={17} />
                </button>
                <a
                  id="btn-hero-scroll-waitlist"
                  href="#lista-vip"
                  className="btn btn-secondary"
                >
                  Entrar na Lista VIP
                </a>
              </div>

              <div className="hero-specs">
                <div className="hero-spec-item">
                  <span className="hero-spec-label">Ativação</span>
                  <span className="hero-spec-value">“Ei, Brother” local</span>
                </div>
                <div className="hero-spec-item">
                  <span className="hero-spec-label">Áudio &amp; Emoção</span>
                  <span className="hero-spec-value">Gemini Live em PT-BR</span>
                </div>
                <div className="hero-spec-item">
                  <span className="hero-spec-label">Grupo Presencial</span>
                  <span className="hero-spec-value">Speaker ID pelo nome</span>
                </div>
              </div>
            </div>

            <div className="hero-stage">
              <div className="hero-stage-meta">
                <span>ESCUTA AMBIENTE</span>
                <span>WAKE WORD: EI, BROTHER</span>
              </div>
              <AcousticOrb
                id="hero-orb-preview"
                state={isSpeakingDemo ? 'speaking' : 'standby'}
                level={isSpeakingDemo ? 0.72 : 0.18}
                size={236}
                onClick={onOpenApp}
                ariaLabel="Abrir protótipo de voz BrotherLive"
              />
              <div className="hero-stage-caption">
                <strong>“Fala, Marcelo! Senti sua voz animada hoje.</strong> Como foi aquela
                proposta que você ia fechar essa semana?”
              </div>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section id="como-funciona" className="section-block">
          <div className="container">
            <div className="section-header">
              <p className="section-eyebrow">COMO FUNCIONA</p>
              <h2 className="section-title">Presença humana em áudio, sem cara de robô.</h2>
              <p className="section-desc">
                Feito para ficar apoiado na mesa, no painel do carro ou na sala com os amigos — sem
                digitar e sem listas engessadas.
              </p>
            </div>

            <div className="pillars-grid">
              <article className="pillar-card">
                <span className="pillar-number">01</span>
                <h3>Chame pelo nome e ele entra na hora</h3>
                <p>
                  Stand-by local no celular com custo zero fora de conversa. Basta pronunciar{' '}
                  <strong>“Ei, Brother”</strong> (ou o nome que você escolher) para abrir o canal de
                  voz imediatamente.
                </p>
              </article>

              <article className="pillar-card">
                <span className="pillar-number">02</span>
                <h3>Leitura real de emoção na voz</h3>
                <p>
                  Com áudio nativo do <strong>Google Gemini</strong> e análise prosódica em tempo
                  real, ele percebe cansaço, empolgação ou correria na sua entonação — e aceita
                  interrupção natural no meio da frase.
                </p>
              </article>

              <article className="pillar-card">
                <span className="pillar-number">03</span>
                <h3>Iniciativa própria e assuntos pendentes</h3>
                <p>
                  Tudo o que fica em aberto vira memória viva. Ele pergunta por conta própria como
                  foi aquela reunião, comenta interesses seus e manda notificações que já abrem
                  falando.
                </p>
              </article>

              <article className="pillar-card">
                <span className="pillar-number">04</span>
                <h3>Reconhece vozes na roda de amigos</h3>
                <p>
                  Extrai uma assinatura matemática irreversível (<em>voiceprint</em>) para saber
                  exatamente quem acabou de falar na sala e responder chamando cada pessoa pelo nome.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Interactive Speaker ID Simulator */}
        <section id="modo-roda" className="section-block">
          <div className="container">
            <div className="section-header">
              <p className="section-eyebrow">MODO RODA EM GRUPO</p>
              <h2 className="section-title">Um celular na mesa. Ele sabe quem falou.</h2>
              <p className="section-desc">
                Escolha um participante abaixo para simular como o BrotherLive identifica a voz,
                lê o clima e puxa a memória certa de cada pessoa.
              </p>
            </div>

            <div className="simulator-shell">
              <div className="speaker-selector" role="tablist" aria-label="Participantes da roda">
                {SIM_SPEAKERS.map((speaker) => {
                  const isActive = speaker.id === activeSim.id;
                  return (
                    <button
                      key={speaker.id}
                      id={`sim-speaker-${speaker.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`speaker-btn ${isActive ? 'is-active' : ''}`}
                      onClick={() => {
                        window.speechSynthesis?.cancel();
                        setIsSpeakingDemo(false);
                        setSelectedSimId(speaker.id);
                      }}
                    >
                      <div>
                        <span className="speaker-btn-name">{speaker.name}</span>
                        <span className="speaker-btn-quote">{speaker.userLine}</span>
                      </div>
                      <span className="speaker-btn-score">{speaker.confidence}</span>
                    </button>
                  );
                })}
              </div>

              <div className="simulator-response-panel">
                <div className="sim-telemetry">
                  <span>
                    FALANTE: <strong>{activeSim.name.toUpperCase()}</strong>
                  </span>
                  <span>
                    TOM DETECTADO: <strong>{activeSim.emotion.label.toUpperCase()}</strong>
                  </span>
                  <span>
                    PITCH: <strong>{activeSim.emotion.pitchHz}Hz</strong>
                  </span>
                </div>

                <p className="sim-ai-bubble">“{activeSim.aiReply}”</p>

                <div className="sim-context-note">{activeSim.memoryContext}</div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  <button
                    id="btn-sim-speak"
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handlePlaySimVoice}
                  >
                    <Volume2 size={16} />
                    {isSpeakingDemo ? 'Parar Áudio' : 'Ouvir Resposta em Voz'}
                  </button>
                  <button
                    id="btn-sim-launch-pwa"
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onOpenApp}
                  >
                    Testar com Microfone Real
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="planos" className="section-block">
          <div className="container">
            <div className="section-header">
              <p className="section-eyebrow">PLANOS PLANEJADOS</p>
              <h2 className="section-title">Comece grátis e escolha o ritmo da sua voz.</h2>
              <p className="section-desc">
                Stand-by local nunca consome sua franquia: você só usa minutos quando está
                conversando ativamente.
              </p>
            </div>

            <div className="pricing-grid">
              <div className="pricing-card">
                <div>
                  <span className="pricing-tier">Acesso Inicial</span>
                  <h3 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>Teste Grátis</h3>
                  <p className="pricing-price">
                    R$ 0 <span>/ 5 dias</span>
                  </p>
                  <ul className="pricing-list">
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> 30 minutos de voz em tempo real
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> Wake word “Ei, Brother” local
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> Até 3 vozes memorizadas
                    </li>
                  </ul>
                </div>
                <button type="button" className="btn btn-secondary" onClick={onOpenApp}>
                  Experimentar PWA
                </button>
              </div>

              <div className="pricing-card is-featured">
                <div>
                  <span className="pricing-tier">Mais Popular</span>
                  <h3 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>Plano Amigo</h3>
                  <p className="pricing-price">
                    R$ 39,90 <span>/ mês</span>
                  </p>
                  <ul className="pricing-list">
                    <li>
                      <Check size={16} color="var(--accent-amber-soft)" /> Até 180 min/mês de áudio
                      ativo
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-amber-soft)" /> Memória ilimitada +
                      pendências proativas
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-amber-soft)" /> Até 5 vozes na roda
                    </li>
                  </ul>
                </div>
                <a href="#lista-vip" className="btn btn-primary">
                  Garantir na Lista VIP
                </a>
              </div>

              <div className="pricing-card">
                <div>
                  <span className="pricing-tier">Grupo Completo</span>
                  <h3 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>Plano Roda Plus</h3>
                  <p className="pricing-price">
                    R$ 79,90 <span>/ mês</span>
                  </p>
                  <ul className="pricing-list">
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> Até 450 min/mês Gemini Live
                      expressivo
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> Até 15 vozes com biometria
                      vocal
                    </li>
                    <li>
                      <Check size={16} color="var(--accent-sage)" /> Personalidade e rotina sob
                      medida
                    </li>
                  </ul>
                </div>
                <a href="#lista-vip" className="btn btn-secondary">
                  Entrar na Lista VIP
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Waitlist */}
        <section id="lista-vip" className="section-block">
          <div className="container">
            <div className="waitlist-box">
              <div>
                <p className="section-eyebrow">ACESSO ANTECIPADO</p>
                <h2 className="section-title">Entre para os primeiros testes do BrotherLive.</h2>
                <p className="section-desc">
                  Estamos liberando vagas graduais para o beta em <strong>brotherlive.app</strong>.
                  Acompanhe novidades em{' '}
                  <a
                    href="https://instagram.com/brotherliveapp"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--accent-amber-soft)', textDecoration: 'underline' }}
                  >
                    @brotherliveapp
                  </a>
                  .
                </p>
              </div>

              <form id="waitlist-form" className="waitlist-form" onSubmit={handleWaitlistSubmit}>
                <div className="field-group">
                  <label htmlFor="waitlist-name" className="field-label">
                    Seu nome
                  </label>
                  <input
                    id="waitlist-name"
                    type="text"
                    className="input-control"
                    placeholder="Como o Brother deve te chamar?"
                    value={waitlistName}
                    onChange={(e) => setWaitlistName(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="waitlist-email" className="field-label">
                    E-mail para convite
                  </label>
                  <input
                    id="waitlist-email"
                    type="email"
                    required
                    className="input-control"
                    placeholder="voce@exemplo.com"
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                  />
                </div>

                <button
                  id="btn-submit-waitlist"
                  type="submit"
                  className="btn btn-primary"
                  disabled={waitlistState === 'submitting'}
                >
                  {waitlistState === 'submitting' ? 'Registrando...' : 'Quero Testar Primeiro'}
                </button>

                {waitlistMessage && (
                  <div
                    id="waitlist-feedback"
                    className={`waitlist-feedback ${
                      waitlistState === 'error' ? 'is-error' : 'is-success'
                    }`}
                  >
                    {waitlistMessage}
                  </div>
                )}
              </form>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <strong>BrotherLive</strong> — brotherlive.app • Privacidade LGPD: biometria vocal
            armazenada apenas em vetores irreversíveis.
          </div>
          <div style={{ display: 'flex', gap: '18px' }}>
            <a href="https://instagram.com/brotherliveapp" target="_blank" rel="noreferrer">
              Instagram @brotherliveapp
            </a>
            <button
              type="button"
              style={{ color: 'var(--accent-amber-soft)', fontWeight: 600 }}
              onClick={onOpenApp}
            >
              Abrir Protótipo PWA
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
