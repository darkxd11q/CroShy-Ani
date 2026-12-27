// Türkçe özel isimlere ünlü uyumu ve kaynaştırma harfine göre doğru iyelik eki ekler.
// Örnekler: dark -> dark'ın, cro -> cro'nun, ahmet -> ahmet'in, ayşe -> ayşe'nin, ömer -> ömer'in, gül -> gül'ün, yusuf -> yusuf'un
const VOWELS = 'aeıioöuü';

function lastVowelOf(word) {
  const lower = String(word || '').toLocaleLowerCase('tr');
  // Sayı ile bitiyorsa Türkçe okunuşunun son ünlüsü
  const digitMap = {
    '0': 'ı', // sıfır
    '1': 'i', // bir
    '2': 'i', // iki
    '3': 'ü', // üç
    '4': 'ö', // dört
    '5': 'e', // beş
    '6': 'ı', // altı
    '7': 'i', // yedi
    '8': 'i', // sekiz
    '9': 'u', // dokuz
  };
  const trimmed = lower.replace(/[^a-zçğıöşü0-9]+$/g, '');
  if (!trimmed) return { vowel: 'e', endsWithVowel: false };

  const lastCh = trimmed[trimmed.length - 1];
  if (digitMap[lastCh]) {
    if (lastCh === '0') {
      const numMatch = trimmed.match(/(\d+)$/);
      const digits = numMatch ? numMatch[1] : '0';
      if (/000$/.test(digits) && Number(digits) >= 1000) return { vowel: 'i', endsWithVowel: false }; // bin
      if (/00$/.test(digits) && Number(digits) >= 100) return { vowel: 'ü', endsWithVowel: false }; // yüz
      const tens = digits.length >= 2 ? digits.slice(-2) : '0';
      const tensMap = {
        '10': { vowel: 'o', endsWithVowel: false }, // on
        '20': { vowel: 'i', endsWithVowel: true },  // yirmi
        '30': { vowel: 'u', endsWithVowel: false }, // otuz
        '40': { vowel: 'ı', endsWithVowel: false }, // kırk
        '50': { vowel: 'i', endsWithVowel: true },  // elli
        '60': { vowel: 'ı', endsWithVowel: false }, // altmış
        '70': { vowel: 'i', endsWithVowel: false }, // yetmiş
        '80': { vowel: 'e', endsWithVowel: false }, // seksen
        '90': { vowel: 'a', endsWithVowel: false }, // doksan
      };
      if (tensMap[tens]) return tensMap[tens];
      return { vowel: 'ı', endsWithVowel: false }; // sıfır
    }
    const vowelEndingDigits = new Set(['2', '6', '7']);
    return { vowel: digitMap[lastCh], endsWithVowel: vowelEndingDigits.has(lastCh) };
  }

  const endsWithVowel = VOWELS.includes(lastCh);
  for (let i = trimmed.length - 1; i >= 0; i--) {
    if (VOWELS.includes(trimmed[i])) {
      return { vowel: trimmed[i], endsWithVowel };
    }
  }
  // Ünlü yoksa (örn. kısaltma "x", "kr") -> ince düz 'e' okunuşu ("in")
  return { vowel: 'e', endsWithVowel: false };
}

function possessiveTr(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const { vowel, endsWithVowel } = lastVowelOf(raw);
  let suffixVowel = 'in';
  if (vowel === 'a' || vowel === 'ı') suffixVowel = 'ın';
  else if (vowel === 'e' || vowel === 'i') suffixVowel = 'in';
  else if (vowel === 'o' || vowel === 'u') suffixVowel = 'un';
  else if (vowel === 'ö' || vowel === 'ü') suffixVowel = 'ün';

  const buffer = endsWithVowel ? 'n' : '';
  return `${raw}'${buffer}${suffixVowel}`;
}

module.exports = { possessiveTr };
