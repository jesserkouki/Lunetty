'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Glasses, ImagePlus, X } from 'lucide-react';
import styles from './advisor.module.css';
import { ChatImage, ChatMessage, fileToImage, sendChat } from './api';
import CameraCapture from './CameraCapture';
import ProductCard from './ProductCard';
import { getRecommendationCollectionUrl } from '@/lib/advisor-recommendations';
import { useReducedMotion } from '@/lib/motion/useReducedMotion';

const WELCOME: ChatMessage = {
  role: 'assistant',
  content:
    "Bonjour ! Je suis le conseiller Lunetty. Envoyez un selfie ou indiquez votre forme de visage, votre budget et votre style : je vous aiderai à choisir une monture.",
};

const FACE_CHOICES = [
  { label: 'Visage rond', shape: 'round', advice: 'Rond : les montures angulaires équilibrent les courbes.' },
  { label: 'Visage carré', shape: 'square', advice: 'Carré : les formes rondes adoucissent les lignes.' },
  { label: 'Visage ovale', shape: 'oval', advice: 'La plupart des formes vous vont très bien.' },
  { label: 'Je ne sais pas', shape: 'unknown', advice: 'Un selfie nous aidera à trouver la forme.' },
] as const;
type FaceChoice = (typeof FACE_CHOICES)[number];

/** Réponses rapides selon la dernière question posée par l'assistant. */
function quickReplies(lastAssistant?: string): string[] {
  if (!lastAssistant) return [];
  const q = (lastAssistant.match(/[^.!?\n]*\?/g) || []).pop()?.toLowerCase() ?? '';
  if (/budget|prix|dinar|tnd/.test(q)) return ['Moins de 100 TND', '100 à 200 TND', '200 à 350 TND', 'Plus de 350 TND'];
  if (/pour qui|pour vous|homme|femme|enfant/.test(q)) return ['Pour une femme', 'Pour un homme', 'Mixte', 'Pour un enfant'];
  if (/usage|utiliser|quotidien|écran|ecran|travail/.test(q)) return ['Au quotidien', 'Au travail', 'Devant les écrans', 'Sport', 'Conduite'];
  if (/style|look|classique|tendance/.test(q)) return ['Classique', 'Tendance', 'Discret', 'Affirmé'];
  if (/mati|couleur|taille/.test(q)) return ['Métal', 'Acétate', 'Peu importe'];
  return [];
}

function FaceIcon({ shape }: { shape: FaceChoice['shape'] }) {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {shape === 'round' && <path d="M24 5c-8 0-13 6-13 15v4c0 11 5 18 13 18s13-7 13-18v-4C37 11 32 5 24 5Z" />}
      {shape === 'square' && <path d="M15 5h18l5 8v13c0 10-6 16-14 16S10 36 10 26V13l5-8Z" />}
      {shape === 'oval' && <path d="M24 4c-9 0-14 8-14 20s5 18 14 18 14-6 14-18S33 4 24 4Z" />}
      {shape === 'unknown' && <><circle cx="24" cy="24" r="19" /><path d="M19 18a5 5 0 0 1 10 1c0 4-5 5-5 9m0 6h.01" /></>}
      {shape !== 'unknown' && <><path d="M16 21h6m4 0h6M22 21h4" /><path d="M24 22v7m-3 5h6" /></>}
    </svg>
  );
}

const CameraIcon = ({ className = 'h-5 w-5' }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h3l1.6-2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

const ImageIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m21 16-5-5-9 9" />
  </svg>
);

const SendIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 19V5" />
    <path d="m5 12 7-7 7 7" />
  </svg>
);

function Avatar({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <div
      className={`grid shrink-0 place-items-center border border-accent/35 bg-accent/10 text-accent ${
        size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'mt-0.5 h-7 w-7 rounded-xl'
      }`}
    >
      <Glasses className={size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5'} aria-hidden="true" />
    </div>
  );
}

const iconBtn =
  'grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-background text-muted transition hover:border-accent hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none';
const chip =
  'inline-flex min-h-11 items-center rounded-full border border-line bg-background px-4 py-2 text-sm text-foreground transition hover:-translate-y-px hover:border-accent hover:bg-accent/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none';

export default function FrameAdvisorChat({
  compact = false,
  onClose,
}: {
  compact?: boolean;
  onClose?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pendingShape, setPendingShape] = useState<FaceChoice | null>(null);
  const [correctingMessage, setCorrectingMessage] = useState<number | null>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const conversation = conversationRef.current;
    if (!conversation) return;

    const handleWheel = (event: WheelEvent) => {
      if (conversation.scrollHeight <= conversation.clientHeight) return;

      const lineHeight = 16;
      const delta =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * lineHeight
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * conversation.clientHeight
            : event.deltaY;

      event.preventDefault();
      event.stopPropagation();
      conversation.scrollTop = Math.max(
        0,
        Math.min(
          conversation.scrollHeight - conversation.clientHeight,
          conversation.scrollTop + delta,
        ),
      );
    };

    conversation.addEventListener('wheel', handleWheel, { passive: false });
    return () => conversation.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) {
      conversation.scrollTo({
        top: conversation.scrollHeight,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  }, [messages, loading, reducedMotion]);

  async function submit(userMsg: ChatMessage) {
    if (loading) return;
    const next = [...messages, userMsg];
    setMessages(next);
    setInput('');
    setError(null);
    setLoading(true);
    try {
      // Le message d'accueil local est écarté côté serveur (l'historique doit commencer par "user").
      const { reply, products } = await sendChat(next);
      setMessages([...next, { role: 'assistant', content: reply, products }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Une erreur est survenue.');
    } finally {
      setLoading(false);
    }
  }

  function onSend(text = input) {
    const t = text.trim();
    if (t) submit({ role: 'user', content: t });
  }

  function faceShapeIn(text: string): FaceChoice | null {
    const normalized = text.toLocaleLowerCase('fr');
    if (/\b(rond|ronde)\b/.test(normalized)) return FACE_CHOICES[0];
    if (/\b(carré|carrée|carree)\b/.test(normalized)) return FACE_CHOICES[1];
    if (/\b(ovale|oval)\b/.test(normalized)) return FACE_CHOICES[2];
    return null;
  }

  function recommendationReason(face: FaceChoice | null, frameShape: string | null) {
    if (!face || face.shape === 'unknown') return 'Sélectionnée avec le conseiller selon vos préférences.';
    const frame = (frameShape ?? '').toLocaleLowerCase('fr');
    if (face.shape === 'round' && /(carr|rectang|géométr|geometr|angul)/.test(frame)) {
      return 'Sa forme angulaire équilibre les courbes d’un visage rond.';
    }
    if (face.shape === 'square' && /(rond|ovale|panto)/.test(frame)) {
      return 'Ses lignes arrondies adoucissent un visage carré.';
    }
    if (face.shape === 'oval') return 'Une forme qui met en valeur l’équilibre d’un visage ovale.';
    return 'Choisie par le conseiller pour accompagner la forme de votre visage.';
  }

  function sendPhoto(r: { image: ChatImage; preview: string }) {
    setCameraOpen(false);
    setPendingShape(null);
    submit({
      role: 'user',
      content: input.trim() || 'Voici mon selfie, quelle est la forme de mon visage ?',
      image: r.image,
      preview: r.preview,
    });
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      sendPhoto(await fileToImage(file));
    } catch {
      setCameraOpen(false);
      setError('Impossible de lire cette image.');
    }
  }

  const isFirstTurn = messages.length === 1 && !loading;
  const last = messages[messages.length - 1];
  const replies = !loading && last.role === 'assistant' && !isFirstTurn ? quickReplies(last.content) : [];

  return (
    <div
      className={`${styles.advisorTheme} w-full text-foreground ${
        compact ? 'h-full' : ''
      } ${
        compact ? '' : 'mx-auto max-w-3xl'
      }`}
    >
      <div
        className={`flex ${
          compact
            ? 'h-full min-h-0 rounded-[20px] border border-line shadow-[0_20px_64px_-28px_rgba(28,25,23,0.35)] max-[639px]:rounded-none'
            : 'h-[min(720px,calc(100dvh-300px))] min-h-[420px]'
        } flex-col overflow-hidden bg-background`}
      >
        {/* En-tête */}
          <header className="relative z-10 flex items-center gap-3 border-b border-line bg-background/90 px-4 py-3 shadow-sm backdrop-blur-md sm:px-5">
          <Avatar size="lg" />
          <div className="min-w-0 flex-1">
              <h2 className="truncate font-sans text-base tracking-wide sm:text-lg">
              {compact ? 'Conseil optique' : 'Conseil optique Lunetty'}
            </h2>
              <p className="flex items-center gap-2 text-xs font-medium text-muted">
                <span className="h-2 w-2 rounded-full bg-emerald-700" aria-hidden="true" />
                {compact ? 'Conseils personnalisés' : 'Conseiller en ligne'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Analyser mon visage"
            onClick={() => setCameraOpen(true)}
            disabled={loading}
              className={`flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line text-xs font-semibold text-foreground transition hover:border-accent hover:bg-accent/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 motion-reduce:transition-none ${
              compact ? 'w-10' : 'gap-2 px-3'
            }`}
          >
            <CameraIcon className="h-4 w-4" />
            {!compact && 'Analyser mon visage'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le conseiller"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-background text-foreground transition hover:border-accent hover:bg-accent/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          )}
        </header>

        {/* Conversation */}
        <div
          ref={conversationRef}
          data-lenis-prevent
          aria-label="Conversation avec le conseiller"
          tabIndex={0}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-y-contain bg-background/70 px-3 py-5 outline-none [scrollbar-color:#d6cdbd_transparent] [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/30 sm:px-5"
        >
          {messages.map((m, i) => (
            <div key={i} className={`flex flex-col gap-3 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div className={`flex max-w-full items-start gap-2.5 ${m.role === 'user' ? 'justify-end' : ''}`}>
                {m.role === 'assistant' && <Avatar />}
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words text-[15px] leading-relaxed sm:max-w-[34rem] ${
                    m.role === 'user'
                  ? 'rounded-2xl rounded-br-md border border-foreground bg-foreground px-4 py-3 text-background'
                  : 'border-transparent bg-transparent px-0 py-0 text-foreground'
                  }`}
                >
                  {m.preview && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.preview} alt="Votre selfie" className="mb-2 h-36 w-36 rounded-xl object-cover" />
                  )}
                  {m.content}
                </div>
              </div>

              {m.products?.length ? (() => {
                const precedingUser = messages.slice(0, i).reverse().find((message) => message.role === 'user');
                const isPhotoAnalysis = Boolean(precedingUser?.image);
                const detectedShape = isPhotoAnalysis && /\b(visage|forme)\b/i.test(m.content)
                  ? faceShapeIn(m.content)
                  : null;
                const face = (precedingUser && faceShapeIn(precedingUser.content)) ?? detectedShape;
                return (
                  <>
                    {isPhotoAnalysis && detectedShape && (
                      <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 sm:ml-9 sm:w-[calc(100%-2.25rem)]">
                        <p className="text-sm text-foreground">
                          Forme détectée : <strong>{detectedShape.label.replace('Visage ', '')}</strong>
                        </p>
                        <button
                          type="button"
                          onClick={() => setCorrectingMessage(correctingMessage === i ? null : i)}
                          className="min-h-11 rounded-full border border-accent/50 px-4 text-sm font-semibold text-foreground transition hover:bg-accent/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                          aria-expanded={correctingMessage === i}
                        >
                          Corriger
                        </button>
                      </div>
                    )}
                    {isPhotoAnalysis && correctingMessage === i && (
                      <div className="grid w-full grid-cols-2 gap-2 sm:ml-9 sm:w-[calc(100%-2.25rem)]">
                        {FACE_CHOICES.slice(0, 3).map((choice) => (
                          <button
                            key={choice.shape}
                            type="button"
                            onClick={() => {
                              setCorrectingMessage(null);
                              onSend(`Correction : mon visage est ${choice.label.replace('Visage ', '')}.`);
                            }}
                            className="min-h-11 rounded-xl border border-line bg-background px-3 py-2 text-left text-sm text-foreground transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                          >
                            {choice.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex w-full flex-col gap-3.5 sm:pl-9">
                      <div className={`grid grid-cols-1 gap-3.5 ${compact ? '' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
                        {m.products.map((p) => (
                          <div key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-background">
                            <ProductCard product={p} />
                            <p className="border-t border-line bg-accent/5 px-4 py-3 text-sm leading-relaxed text-foreground">
                              {recommendationReason(face, p.shape)}
                            </p>
                          </div>
                        ))}
                      </div>
                      {m.products.length > 1 && (
                        <Link
                          href={getRecommendationCollectionUrl(m.products.map((product) => product.id))}
                          className="inline-flex min-h-11 w-fit items-center justify-center rounded-full border border-accent bg-accent/10 px-5 text-sm font-semibold text-foreground transition hover:bg-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                        >
                          Voir ces montures dans la collection
                        </Link>
                      )}
                    </div>
                  </>
                );
              })() : null}
            </div>
          ))}

          {/* Écran d'accueil : selfie prioritaire, formes en réponses rapides */}
          {isFirstTurn && (
            <div className="flex flex-col gap-3 sm:pl-9">
              <div className="relative flex min-h-40 items-center overflow-hidden rounded-2xl border border-line bg-foreground p-4 text-background shadow-lg sm:min-h-36">
                <svg className="pointer-events-none absolute right-3 top-1/2 h-32 w-24 -translate-y-1/2 text-[#d7b76d]" viewBox="0 0 100 140" fill="none" aria-hidden="true">
                  <ellipse cx="50" cy="68" rx="35" ry="55" stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 5" />
                  <path d="M38 59h9m6 0h9m-9 0h0M50 61v18m-7 12c4 3 10 3 14 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <div className="relative z-10 w-[calc(100%-5.5rem)]">
                  <p className="text-base font-semibold">Un conseil à votre image</p>
                  <p className="mt-1 text-sm leading-snug text-background/80">Un selfie nous aide à trouver la forme de votre visage.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d7b76d] px-4 text-sm font-semibold text-[#1c1917] transition hover:bg-[#e2c989] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d7b76d] motion-reduce:transition-none"
                    >
                      <CameraIcon className="h-4 w-4" />
                      Ouvrir la caméra
                    </button>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-background/35 px-4 text-sm font-medium text-background transition hover:bg-background/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background motion-reduce:transition-none"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      Importer une photo
                    </button>
                  </div>
                </div>
              </div>
              <p className="mt-1 text-xs font-medium text-muted">Ou choisissez une forme :</p>
              <div className="flex flex-wrap gap-2">
                {FACE_CHOICES.map((f) => (
                  <button
                    key={f.shape}
                    type="button"
                    onClick={() => setPendingShape(f)}
                    aria-pressed={pendingShape?.shape === f.shape}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none ${
                      pendingShape?.shape === f.shape
                        ? 'border-accent bg-accent/10 text-foreground shadow-sm'
                        : 'border-line bg-background text-foreground hover:border-accent/70 hover:bg-accent/5'
                    }`}
                  >
                    <FaceIcon shape={f.shape} />
                    {f.label === 'Visage rond' ? 'Rond' : f.label === 'Visage carré' ? 'Carré' : f.label === 'Visage ovale' ? 'Ovale' : f.label}
                  </button>
                ))}
              </div>
              {pendingShape && (
                <div className="rounded-2xl border border-accent/30 bg-accent/5 p-4" role="status">
                  <p className="text-sm text-foreground">
                    Forme choisie : <strong>{pendingShape.label}</strong>
                  </p>
                  <p className="mt-1 text-xs text-muted">{pendingShape.advice}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onSend(pendingShape.label)}
                      className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background transition hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                    >
                      Continuer
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingShape(null)}
                      className="min-h-11 rounded-full px-4 text-sm font-semibold text-foreground transition hover:bg-accent/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                    >
                      Corriger
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {replies.length > 0 && (
            <div className="flex flex-wrap gap-2 sm:pl-9">
              {replies.map((r) => (
                <button key={r} type="button" onClick={() => onSend(r)} className={chip}>
                  {r}
                </button>
              ))}
            </div>
          )}

          {loading &&
            (last.image ? (
              <div
                className="flex w-full flex-col gap-3 rounded-2xl border border-line bg-background p-4 sm:ml-9 sm:w-[calc(100%-2.25rem)]"
                role="status"
                aria-label="Analyse de votre selfie en cours"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
                  Analyse de votre visage…
                </div>
                <div className="flex gap-3">
                  <div className="h-20 w-20 animate-pulse rounded-xl bg-foreground/10 motion-reduce:animate-none" />
                  <div className="flex flex-1 flex-col justify-center gap-2">
                    <div className="h-3 w-3/4 animate-pulse rounded-full bg-foreground/10 motion-reduce:animate-none" />
                    <div className="h-3 w-1/2 animate-pulse rounded-full bg-foreground/10 motion-reduce:animate-none" />
                    <div className="h-3 w-2/3 animate-pulse rounded-full bg-foreground/10 motion-reduce:animate-none" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <Avatar />
                <div
                  className="flex gap-1.5 rounded-2xl border border-line bg-background px-4 py-4"
                  role="status"
                  aria-label="L'assistant écrit"
                >
                  <span className="h-2 w-2 animate-bounce rounded-full bg-accent motion-reduce:animate-none" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-accent [animation-delay:150ms] motion-reduce:animate-none" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-accent [animation-delay:300ms] motion-reduce:animate-none" />
                </div>
              </div>
            ))}

          {error && (
            <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100">
              <p>{error}</p>
              <p className="mt-1 text-xs">Vérifiez votre connexion ou essayez une autre photo si nécessaire.</p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-2 min-h-11 rounded-full border border-current px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Choisir une autre photo
              </button>
            </div>
          )}
        </div>

        {/* Saisie */}
        <form
          className="mx-3 mb-2 mt-auto flex shrink-0 items-center gap-2 rounded-full border border-line bg-background/95 p-1.5 shadow-lg backdrop-blur-md sm:mx-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSend();
          }}
        >
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
          <button type="button" className={iconBtn} aria-label="Importer une image" onClick={() => fileRef.current?.click()} disabled={loading}>
            <ImageIcon />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Écrivez votre message…"
            maxLength={2000}
            disabled={loading}
            className="min-h-11 min-w-0 flex-1 rounded-full border-0 bg-transparent px-3 py-2 text-[15px] placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          <button
            type="submit"
            aria-label="Envoyer"
            disabled={loading || !input.trim()}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-foreground text-background transition hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
          >
            <SendIcon />
          </button>
        </form>
        <p className="shrink-0 px-4 pb-2 text-center text-xs leading-snug text-muted">
          Votre photo sert uniquement à l&apos;analyse de la forme du visage et n&apos;est pas conservée.
        </p>
      </div>

      {cameraOpen && (
        <CameraCapture
          onCapture={sendPhoto}
          onClose={() => setCameraOpen(false)}
          onPickFile={() => fileRef.current?.click()}
        />
      )}
    </div>
  );
}