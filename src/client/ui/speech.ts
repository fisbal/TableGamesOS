/** The androids' voice: the device's own speech, when it has one (browsers and desktop; not inside the Android app). */
const KEY = 'tgos.speech';
export const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
export const voiceOn = () => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};
export const setVoice = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* not kept */
  }
  if (!on && canSpeak()) speechSynthesis.cancel();
};

const HER = /female|femme|zira|aria|jenny|samantha|amelie|am[ée]lie|audrey|hortense|julie|caroline|sylvie|denise|karen|moira|google (fran|us)/i;
const HIM = /\bmale|homme|david|mark|guy|thomas|paul|claude|henri|antoine|jean|daniel|alex|fred|google uk english male/i;

export function speak(text: string, lang: string, she: boolean, pitch: number) {
  if (!canSpeak() || !voiceOn()) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
    const near = all.filter((v) => (she ? HER : HIM).test(v.name) && !(she ? HIM : HER).test(v.name));
    const v = near[0] ?? all[0];
    if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === 'fr' ? 'fr-CA' : 'en-CA');
    u.pitch = pitch;
    u.rate = 1.02;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* silent */
  }
}
