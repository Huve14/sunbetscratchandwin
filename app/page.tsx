'use client';

import { FormEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { MINIMUM_DEPOSIT } from '@/lib/deposit-tiers';
import { venueLabel } from '@/lib/venue-label';

type Step = 'details' | 'pick' | 'scratch' | 'result' | 'recorded';
type PrizeTier = 'gold' | 'silver' | 'bronze';
type Prize = { tier: PrizeTier; name: string; description: string; isWinner: boolean; claimCode: string };

const STEPS: { id: Step; label: string }[] = [
  { id: 'details', label: 'DETAILS' },
  { id: 'pick', label: 'PICK' },
  { id: 'scratch', label: 'SCRATCH' },
  { id: 'result', label: 'RESULT' },
];

type CampaignConfig = {
  open: boolean;
  activationId: string | null;
  endsAt: string | null;
  testMode?: boolean;
  venues: string[];
  rulesUrl: string | null;
  privacyUrl: string | null;
};

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  mobile: '',
  email: '',
  depositAmount: '',
  consent: false,
};

function Progress({ current }: { current: Step }) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);
  return (
    <nav className="steps" aria-label="Competition progress">
      {STEPS.map((step, index) => (
        <div className={`step ${index <= currentIndex ? 'active' : ''}`} key={step.id}>
          <span>{index + 1}</span>
          <b>{step.label}</b>
        </div>
      ))}
    </nav>
  );
}

function ScratchSurface({ prize, onReveal }: { prize: Prize | null; onReveal: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const triggered = useRef(false);
  const moves = useRef(0);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const gradient = ctx.createLinearGradient(0, 0, rect.width, rect.height);
    gradient.addColorStop(0, '#d8d8d5');
    gradient.addColorStop(.34, '#f3f3ef');
    gradient.addColorStop(.62, '#aaa9a5');
    gradient.addColorStop(1, '#e5e4df');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 1;
    for (let line = -rect.height; line < rect.width; line += 18) {
      ctx.beginPath();
      ctx.moveTo(line, 0);
      ctx.lineTo(line + rect.height, rect.height);
      ctx.stroke();
    }
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.max(24, rect.width / 13)}px Arial Black, Arial`;
    ctx.fillText('SCRATCH HERE', rect.width / 2, rect.height / 2 - 8);
    ctx.font = `800 ${Math.max(11, rect.width / 38)}px Arial`;
    ctx.fillText('USE YOUR FINGER', rect.width / 2, rect.height / 2 + 30);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, []);

  useEffect(() => {
    paint();
    const observer = new ResizeObserver(paint);
    if (canvasRef.current) observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [paint]);

  function scratch(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || triggered.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / rect.width;
    const point = { x: (event.clientX - rect.left) * ratio, y: (event.clientY - rect.top) * ratio };
    const previous = lastPoint.current ?? { x: point.x - .1, y: point.y - .1 };
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 50 * ratio;
    ctx.beginPath();
    ctx.moveTo(previous.x, previous.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.restore();
    lastPoint.current = point;
    moves.current += 1;

    if (moves.current % 7 === 0) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let cleared = 0;
      let sampled = 0;
      for (let index = 3; index < pixels.length; index += 64) {
        sampled += 1;
        if (pixels[index] < 40) cleared += 1;
      }
      if (cleared / sampled > .28) {
        triggered.current = true;
        onReveal();
      }
    }
  }

  return (
    <div className={`scratch-surface tier-${prize?.tier ?? 'hidden'} ${prize ? 'revealed' : ''}`}>
      <div className="prize-under" aria-live="polite">
        {prize && <b className="tier-badge">{prize.tier} tier</b>}
        <span>{prize?.isWinner ? 'YOU QUALIFIED!' : prize ? 'THANKS FOR PLAYING' : 'KEEP GOING…'}</span>
        <strong>{prize?.name ?? 'YOUR REVEAL IS UNDER HERE'}</strong>
        <p>{prize?.description ?? 'Scratch away the silver to see what is waiting.'}</p>
      </div>
      <canvas
        ref={canvasRef}
        aria-label="Scratch the silver surface to reveal your result"
        onPointerDown={(event) => { drawing.current = true; lastPoint.current = null; event.currentTarget.setPointerCapture(event.pointerId); scratch(event); }}
        onPointerMove={scratch}
        onPointerUp={() => { drawing.current = false; }}
        onPointerCancel={() => { drawing.current = false; }}
      />
      {!prize && <button className="accessible-reveal" type="button" onClick={() => { triggered.current = true; onReveal(); }}>Tap to reveal instead</button>}
    </div>
  );
}

export default function Home() {
  const [step, setStep] = useState<Step>('details');
  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [campaignError, setCampaignError] = useState(false);
  const [kioskVenue, setKioskVenue] = useState('');
  const [venueError, setVenueError] = useState('');
  const venueKey = campaign?.activationId ? `sunbet-kiosk-venue:${campaign.activationId}` : null;
  const entryRequest = useRef<{ details: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/config', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Campaign settings unavailable');
        const config = await response.json() as CampaignConfig;
        if (config.open && config.activationId) {
          try {
            const savedVenue = window.localStorage.getItem(`sunbet-kiosk-venue:${config.activationId}`);
            if (savedVenue && config.venues.includes(savedVenue)) setKioskVenue(savedVenue);
          } catch {
            setVenueError('Site storage is unavailable. Ask the promoter to check this kiosk.');
          }
        }
        setCampaign(config);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCampaignError(true);
      });
    return () => controller.abort();
  }, []);

  const [form, setForm] = useState(EMPTY_FORM);
  const [playId, setPlayId] = useState('');
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(90);

  const reset = useCallback(() => {
    entryRequest.current = null;
    setForm(EMPTY_FORM);
    setPlayId('');
    setSelectedCard(null);
    setPrize(null);
    setError('');
    setBusy(false);
    setCountdown(90);
    setStep('details');
  }, []);

  useEffect(() => {
    if (step !== 'result' && step !== 'recorded') return;
    const timer = window.setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    const resetTimer = window.setTimeout(reset, 90_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(resetTimer);
    };
  }, [step, reset]);

  useEffect(() => {
    if (!campaign?.open || !venueKey) return;
    function syncVenue(event: StorageEvent) {
      if (event.key === venueKey && event.newValue && campaign?.venues.includes(event.newValue)) {
        setKioskVenue(event.newValue);
      }
    }
    window.addEventListener('storage', syncVenue);
    return () => window.removeEventListener('storage', syncVenue);
  }, [campaign, venueKey]);

  function selectVenue(venue: string) {
    if (!venueKey || kioskVenue || !campaign?.open || !campaign.venues.includes(venue)) return;
    try {
      const savedVenue = window.localStorage.getItem(venueKey);
      const selected = savedVenue && campaign.venues.includes(savedVenue) ? savedVenue : venue;
      window.localStorage.setItem(venueKey, selected);
      setKioskVenue(selected);
      setVenueError('');
    } catch {
      setVenueError('This kiosk could not save the venue. Ask the promoter to check site storage.');
    }
  }

  async function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !campaign?.open || !kioskVenue) return;
    if (campaign.endsAt && Date.parse(campaign.endsAt) <= Date.now()) {
      setError('This campaign is currently closed.');
      return;
    }
    const amount = Number(form.depositAmount);
    if (!form.depositAmount.trim() || (amount > 0 && amount < MINIMUM_DEPOSIT)) {
      setError('Enter R0 for a recorded visit, or R50 or more to play.');
      return;
    }
    const entry = { ...form, store: kioskVenue };
    const details = JSON.stringify(entry);
    if (!entryRequest.current || entryRequest.current.details !== details) {
      entryRequest.current = { details, id: crypto.randomUUID() };
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...entry, requestId: entryRequest.current.id }),
      });
      const data = await response.json() as { playId?: string; eligibleToPlay?: boolean; error?: string };
      if (!response.ok || !data.playId) throw new Error(data.error || 'Please check the entry and try again.');
      if (data.eligibleToPlay === false) {
        setStep('recorded');
      } else {
        setPlayId(data.playId);
        setStep('pick');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseCard(card: number) {
    if (busy || selectedCard !== null || !playId) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/plays/${playId}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardChoice: card }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'That card could not be selected.');
      setSelectedCard(card);
      window.setTimeout(() => setStep('scratch'), 420);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function reveal() {
    if (busy || prize || !playId) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/plays/${playId}/reveal`, { method: 'POST' });
      const data = await response.json() as { prize?: Prize; error?: string };
      if (!response.ok || !data.prize) throw new Error(data.error || 'Your result could not be revealed.');
      setPrize(data.prize);
      window.setTimeout(() => setStep('result'), 1900);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Please ask the promoter to try again.');
    } finally {
      setBusy(false);
    }
  }

  const currentStep = STEPS.findIndex((item) => item.id === step) + 1;
  const testMode = campaign?.testMode === true;

  return (
    <main className={`kiosk-shell state-${step}`}>
      <header className="topbar">
        <Image className="brand-logo" src="/sunbet-logo.svg" alt="Sunbet" width={124} height={64} priority />
        <div className={`campaign-lockup${testMode ? ' kiosk-test-label' : ''}`}><span className="campaign-dot" /> {testMode ? 'KIOSK TEST MODE' : 'SCRATCH & WIN'}</div>
      </header>
      <div className="brand-stripe" aria-hidden="true" />

      <section className="experience-grid">
        <div className="copy-column">
          <h1>SCRATCH.<br />REVEAL.<br /><em>WIN.</em></h1>
          <p className="intro">{testMode
            ? 'Use sample details and a test deposit amount. Pick a card and scratch to check your result.'
            : 'Deposit at least R50 to play. If you did not make a deposit, enter R0 to record your visit without a scratch card or prize.'}</p>
          {step !== 'recorded' && <Progress current={step} />}
        </div>

        <section className={`main-card panel-${step}`} aria-label={step === 'recorded' ? 'Visit recorded' : `Step ${currentStep}: ${step}`}>
          {step === 'details' && (
            <>
              <div className="panel-heading">
                <div><p>STEP 1 OF 4</p><h2>ENTER TO PLAY</h2></div>
              </div>
              <form className="entry-form" onSubmit={submitEntry}>
                <label>FIRST NAME<input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="e.g. Thando" autoComplete="given-name" /></label>
                <label>LAST NAME<input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="e.g. Mokoena" autoComplete="family-name" /></label>
                <label>MOBILE NUMBER<input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} inputMode="tel" placeholder="082 123 4567" autoComplete="tel" /></label>
                <label><span className="field-label">EMAIL <small>(OPTIONAL)</small></span><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" placeholder="you@example.com" autoComplete="email" /></label>
                <label className="wide">DEPOSIT AMOUNT (R)<input required type="number" min={0} step="0.01" value={form.depositAmount} onChange={(e) => setForm({ ...form, depositAmount: e.target.value })} inputMode="decimal" placeholder="0.00 or 50.00+" /><small>R0 records the visit only. R50 or more qualifies to play.</small></label>
                <label className="wide">VENUE
                  {kioskVenue ? <input readOnly value={venueLabel(kioskVenue)} /> : (
                    <>
                      <select required disabled={!campaign?.open || !venueKey} value="" onChange={(e) => selectVenue(e.target.value)}>
                        <option value="">Choose the Sunbet venue</option>
                        {campaign?.venues.map((venue) => <option key={venue} value={venue}>{venueLabel(venue)}</option>)}
                      </select>
                      {campaign?.open && <small>Choose once for this kiosk. The venue stays set until the activation ends.</small>}
                    </>
                  )}
                </label>
                {venueError && <p className="form-error wide" role="alert">{venueError}</p>}
                <label className="consent wide"><input required type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} /> <span>{testMode ? 'I agree to save these sample details as a kiosk test entry.' : <>{campaign?.rulesUrl && <>I agree to the <a href={campaign.rulesUrl} target="_blank" rel="noreferrer">competition rules</a>. </>}I consent to Sunbet using my details for this promotion. {campaign?.privacyUrl && <a href={campaign.privacyUrl} target="_blank" rel="noreferrer">Privacy notice</a>}</>}</span></label>
                {campaignError && <p className="form-error wide" role="alert">Campaign settings are unavailable. Refresh or ask the promoter for help.</p>}
                {!campaignError && !campaign?.open && <p className="campaign-status wide" role="status">{campaign ? 'This campaign is currently closed.' : 'Checking campaign availability…'}</p>}
                {error && <p className="form-error wide" role="alert">{error}</p>}
                <button className="primary-button wide" disabled={busy || !campaign?.open || !kioskVenue} type="submit">{busy ? 'SAVING YOUR ENTRY…' : form.depositAmount.trim() && Number(form.depositAmount) === 0 ? 'RECORD VISIT' : 'CONTINUE TO THE CARDS'} <span>→</span></button>
              </form>
            </>
          )}

          {step === 'pick' && (
            <div className="pick-panel">
              <div className="panel-heading centered"><div><p>STEP 2 OF 4</p><h2>PICK YOUR CARD</h2></div></div>
              <p className="panel-intro">Pick any card to reveal the tier you qualified for with your deposit.</p>
              <div className="scratch-card-grid">
                {[1, 2, 3].map((card) => (
                  <button className={`scratch-card-choice card-${card} ${selectedCard === card ? 'chosen' : ''}`} disabled={busy || selectedCard !== null} onClick={() => chooseCard(card)} type="button" key={card} aria-label={`Choose scratch card ${card}`}>
                    <span className="card-number">0{card}</span>
                    <Image className="card-brand" src="/sunbet-logo.svg" alt="" width={72} height={37} />
                    <b>PICK ME</b>
                    <i>✦</i>
                  </button>
                ))}
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
            </div>
          )}

          {step === 'scratch' && (
            <div className="scratch-panel">
              <div className="panel-heading centered"><div><p>STEP 3 OF 4 · CARD 0{selectedCard}</p><h2>SCRATCH TO REVEAL</h2></div></div>
              <p className="panel-intro">Rub the silver surface with your finger.</p>
              <ScratchSurface prize={prize} onReveal={reveal} />
              {busy && <p className="loading-copy" role="status">Revealing your result…</p>}
              {error && <><p className="form-error" role="alert">{error}</p><button className="retry-button" onClick={reveal}>TRY AGAIN</button></>}
            </div>
          )}

          {step === 'recorded' && (
            <div className="result-panel no-win">
              <p role="status">VISIT RECORDED</p>
              <h2>THANK YOU</h2>
              <p className="panel-intro">Your R0 visit was saved. No scratch card or prize was issued.</p>
              <div className="result-actions">
                <button className="primary-button next-customer" onClick={reset} type="button">NEXT CUSTOMER <span>→</span></button>
                <p className="reset-note">This kiosk resets automatically in {countdown}s.</p>
              </div>
            </div>
          )}

          {step === 'result' && prize && (
            <div className={`result-panel tier-${prize.tier} ${prize.isWinner ? 'winner' : 'no-win'}`}>
              <div className="burst" aria-hidden="true">✦</div>
              <p>STEP 4 OF 4 · REVEALED</p>
              <h2>{prize.isWinner ? 'YOU QUALIFIED!' : 'THANKS FOR PLAYING'}</h2>
              <div className="result-prize"><b className="tier-badge">{prize.tier} tier</b><span>{prize.isWinner ? 'YOU UNLOCKED' : 'YOUR RESULT'}</span><strong>{prize.name}</strong><p>{prize.description}</p></div>
              {prize.isWinner && <div className="claim-ticket"><span>{testMode ? 'TEST CLAIM CODE' : 'SHOW THIS TO THE PROMOTER'}</span><b>{prize.claimCode}</b><small>{testMode ? 'This code is for testing only.' : 'Keep this screen open so the promoter can record your result.'}</small></div>}
              {!prize.isWinner && <p className="result-reference">Play reference: {prize.claimCode}</p>}
              <div className="result-actions">
                <button className="primary-button next-customer" onClick={reset} type="button">NEXT CUSTOMER <span>→</span></button>
                <p className="reset-note">This kiosk resets automatically in {countdown}s.</p>
              </div>
            </div>
          )}
        </section>
      </section>

      <footer>ONE PLAY PER QUALIFYING DEPOSIT <span>•</span> R50 MINIMUM</footer>
    </main>
  );
}
