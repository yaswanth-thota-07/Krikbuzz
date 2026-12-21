import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;

const PROBLEMS = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings.',
  'service-not-allowed': 'The microphone is blocked. Allow it in your browser settings.',
  'audio-capture': 'No microphone was found.',
  'no-speech': 'Nothing was heard. Try again.',
  network: 'Voice needs a connection. Check yours and try again.',
};

// "111/3" would be read as "111 slash 3".
export const toSpeech = (text) => text.replace(/(\d+)\/(\d+)/g, '$1 for $2');

export function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(toSpeech(text));
  utterance.lang = 'en-IN';
  window.speechSynthesis.speak(utterance);
}
export const stopSpeaking = () => window.speechSynthesis?.cancel();

// Turns speech into text with the browser's own recognition.
//   onText(text)      what has been heard so far
//   onDone(question)  once, when the fan stops talking
export function useVoice({ onText, onDone }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognition = useRef(null);
  const handlers = useRef({});
  handlers.current = { onText, onDone };

  const listen = useCallback((lang) => {
    stopSpeaking(); // or it would hear itself
    setError(null);
    const session = new (Recognition())();
    recognition.current = session;
    session.lang = lang;
    session.interimResults = true;
    let heard = '';
    session.onresult = ({ results }) => {
      heard = [...results].map(([best]) => best.transcript).join(' ').trim();
      handlers.current.onText(heard);
    };
    session.onerror = ({ error: code }) => {
      if (code === 'aborted') return;
      heard = '';
      setError(PROBLEMS[code] ?? 'Voice did not work. Type your question instead.');
    };
    session.onend = () => {
      if (recognition.current !== session) return;
      recognition.current = null;
      setListening(false);
      if (heard) handlers.current.onDone(heard);
    };
    try {
      session.start();
      setListening(true);
    } catch {
      recognition.current = null;
      setError('Voice did not work. Type your question instead.');
    }
  }, []);

  const stop = useCallback(() => recognition.current?.stop(), []);

  // Leaving the page ends the session without asking anything.
  useEffect(
    () => () => {
      const session = recognition.current;
      recognition.current = null;
      session?.abort();
      stopSpeaking();
    },
    [],
  );

  return { supported: Boolean(Recognition()), listening, error, listen, stop };
}
