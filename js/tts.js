// Japanese text-to-speech through the browser (Android: Google TTS). No audio files needed.
let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang));
  // prefer an on-device voice (works offline), then any Japanese one
  voice = vs.find((v) => v.localService) || vs[0] || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}
export const ttsSupported = () => 'speechSynthesis' in window;
export const hasJaVoice = () => !!voice;

/** Speak Japanese text. rate 1 = normal. Resolves when finished (or failed). */
export function speak(text, rate = 0.9) {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve(false);
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean(text));
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    speechSynthesis.speak(u);
  });
}
export const stopSpeaking = () => { if (ttsSupported()) speechSynthesis.cancel(); };
// drop spacing and markup used in the question banks
export function clean(t) {
  return String(t).replace(/__/g, '').replace(/[ 　]+/g, '').replace(/[＿_★]/g, '');
}
