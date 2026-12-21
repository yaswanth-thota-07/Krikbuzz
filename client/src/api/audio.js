// Phones allow sound only if it starts inside a tap, so this must be called in the click
// that opens the stadium. Returns null if the browser has no audio.
export function openAudio() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return null;
  const context = new Context();
  context.resume();
  return context;
}
