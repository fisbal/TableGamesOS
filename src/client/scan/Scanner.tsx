/** The camera's picture, looking for a QR code of ours: the one of a TV that waits, or of a table. */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { phone } from '../remote/native';
import './scan.css';

/** Our Android game app has no camera yet (its shell belongs to the hub): there the number is typed. The controller app has it since its second version. */
export const canScan = !!navigator.mediaDevices?.getUserMedia && !/androidplatform\.net$/.test(location.hostname);
export const oldApp = !!phone && !phone.camera?.();

export const ScanIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.500 8V5.500a2 2 0 0 1 2-2H8M16 3.500h2.500a2 2 0 0 1 2 2V8M20.500 16v2.500a2 2 0 0 1-2 2H16M8 20.500H5.500a2 2 0 0 1-2-2V16" />
    <path d="M7.500 7.500h3v3h-3zM13.500 7.500h3v3h-3zM7.500 13.500h3v3h-3zM13.500 13.500h.01M16.500 13.500v3h-3" />
  </svg>
);

/** `onText` answers whether that code was one of ours; the camera then stops. */
export function Scanner({ onText }: { onText(text: string): boolean }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const told = useRef(onText);
  told.current = onText;
  const [bad, setBad] = useState('');
  const [other, setOther] = useState(false);
  const [on, setOn] = useState(false);
  const [zoom, setZoom] = useState<{ now: number; max: number } | null>(null);
  const hand = useRef(false);
  const track = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    if (oldApp) return setBad('scan.old');
    let over = false, timer: ReturnType<typeof setTimeout>, nearing: ReturnType<typeof setTimeout>, stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((x) => x.stop());
    void (async () => {
      try {
        const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
        stream = got;
        if (over) return stop();
        const v = video.current!;
        v.srcObject = got;
        await v.play();
        const tr = (track.current = got.getVideoTracks()[0]!);
        const max = Number((tr.getCapabilities?.() as { zoom?: { max: number } } | undefined)?.zoom?.max) || 1;
        // a TV is across the room: the camera comes nearer by itself, until the player says how near
        if (max >= 2) {
          const steps = [2, 1, Math.min(4, max)];
          let i = 0;
          const step = () => {
            if (over || hand.current) return;
            const z = steps[i++ % steps.length]!;
            void tr.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }).then(() => !over && setZoom({ now: z, max }), () => {});
            nearing = setTimeout(step, 3500);
          };
          step();
        }
        setOn(true);
        const read = await (await import('./read')).makeReader();
        const look = async () => {
          if (over) return;
          const s = await read(v).catch(() => '');
          if (over) return;
          if (s) {
            if (told.current(s)) return void ((over = true), stop());
            setOther(true);
          }
          timer = setTimeout(look, 130);
        };
        void look();
      } catch (e) {
        stop();
        if (!over) setBad((e as Error)?.name === 'NotAllowedError' ? 'scan.denied' : 'scan.none');
      }
    })();
    return () => {
      over = true;
      clearTimeout(timer);
      clearTimeout(nearing);
      stop();
    };
  }, []);

  const nearer = () => {
    hand.current = true;
    const next = zoom!.now === 1 ? 2 : zoom!.now === 2 && zoom!.max > 2 ? Math.min(4, zoom!.max) : 1;
    void track.current?.applyConstraints({ advanced: [{ zoom: next } as MediaTrackConstraintSet] }).then(() => setZoom({ ...zoom!, now: next }), () => setZoom(null));
  };

  return (
    <div className="scan" data-testid="scan">
      <div className={'scan-view' + (on ? ' is-on' : '')}>
        <video ref={video} muted playsInline />
        <i aria-hidden />
        {zoom && (
          <button type="button" className="scan-zoom" onClick={nearer} aria-label={t('scan.zoom')} data-testid="scan-zoom">
            {Math.round(zoom.now * 10) / 10}×
          </button>
        )}
        {bad && <p role="alert">{t(bad)}</p>}
      </div>
      <p className={other ? 'tv-warn' : 'muted'}>{t(other ? 'scan.other' : 'scan.note')}</p>
    </div>
  );
}
