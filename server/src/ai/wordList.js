// A fast first check that needs no network. It holds only words that are abusive in
// any sentence; whatever depends on context is left to the AI.
const WORDS = [
  'fck', 'fuk', 'fuker', 'cunt', 'bastard', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'retard', 'kys',
  'gandu', 'gaandu', 'harami', 'haramkhor', 'lodu', 'lauda', 'lavda', 'lawda',
  'maderchod', 'benchod', 'bhosdi', 'chutia',
  'गांडू', 'गाण्डू', 'रंडी', 'हरामी', 'हरामखोर', 'लौड़ा',
];
// Also matches longer forms: "fucking", "chutiye", "bhosdike".
const STEMS = [
  'fuck', 'motherfuck', 'bitch', 'asshole', 'dickhead',
  'madarchod', 'madarjaat', 'behenchod', 'bhenchod', 'bhosdik', 'bhosadik', 'chutiy',
  'मादरचोद', 'बहनचोद', 'भेनचोद', 'चूतिय', 'चुतिय', 'भोसड़ी',
];
const PHRASES = ['kill yourself', 'go and die', 'mar ja saale'];

const LOOKALIKES = { '@': 'a', $: 's', 0: 'o', 1: 'i', '!': 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

// Hindi letters with a dot can be typed in two ways. This makes them equal.
const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '');
const words = new Set(WORDS.map(normalize));
const stems = STEMS.map(normalize);

const isBlocked = (word) => words.has(word) || stems.some((stem) => word.startsWith(stem));
const lettersOnly = (text) => text.replace(/[^\p{L}\p{M}]/gu, '');

function spellings(token) {
  // Only read digits as letters inside a word, so that a score like "455" stays a number.
  const plain = /\p{L}/u.test(token) ? token.replace(/[@$!013457]/g, (c) => LOOKALIKES[c]) : token;
  const forms = [lettersOnly(token), lettersOnly(plain), ...token.split(/[^\p{L}\p{M}]+/u)];
  // "fuuuuck" and "chutiyaaa": try the stretched letter once and twice.
  return forms.flatMap((form) => [
    form,
    form.replace(/(.)\1{2,}/gu, '$1'),
    form.replace(/(.)\1{2,}/gu, '$1$1'),
  ]);
}

export function hasBlockedWord(text) {
  const clean = normalize(text);
  if (PHRASES.some((phrase) => clean.replace(/\s+/g, ' ').includes(phrase))) return true;

  // "f u c k" becomes one word. A stand-in letter such as "f*ck" is a missing vowel.
  const joined = clean.replace(/(?<=^|\s)(\S(?:\s+\S){2,})(?=\s|$)/gu, (run) => run.replace(/\s+/g, ''));
  return joined
    .split(/\s+/)
    .flatMap((token) => [token, token.replace(/[*#]+/g, 'u')])
    .some((token) => spellings(token).some(isBlocked));
}
