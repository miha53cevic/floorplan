// Voice's pure parts, used by the server (cli/whisper.ts) and the page (the Integrations dialog): the
// word list, the prompt Whisper is given from it, and the clean-up of what it hands back.
// Also the doubtful words (under UNSURE_P), what each likely was (`suggestFixes`, from the reader's words), and
// `shiftSpans`, which keeps a take's marks on their words as the box is edited.
// The models offered for download come from whisper-models.json.
import models from './whisper-models.json' with { type: 'json' };

/** Whisper reads at most 224 prompt tokens; this leaves room for the sentence around the words */
export const PROMPT_BUDGET = 200;
export const MAX_WORDS = 300;
const MAX_WORD_LENGTH = 60;

/** The word list as saved: trimmed, NFC, 1–60 characters, no repeats (ignoring case), at most MAX_WORDS. */
export function cleanWords(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const word = item.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!word || word.length > MAX_WORD_LENGTH) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
    if (words.length === MAX_WORDS) break;
  }
  return words;
}

/** The dialog's text, one word per line, as a list */
export const wordsOfText = (text: string): string[] => cleanWords(text.split('\n'));

/** A rough count, characters ÷ 3.2: no tokenizer is shipped for an exact one */
export const promptTokens = (prompt: string): number => Math.ceil(prompt.length / 3.2);

const sentence = (words: string[]): string => `Glossary: ${words.join(', ')}.`;

/**
 * The prompt Whisper is given: the words as a sentence (Whisper copies the prompt's style, so a bare
 * list would come back without punctuation), as many as fit the budget, the first ones first.
 */
export function buildPrompt(words: string[]): { prompt: string | null; used: number; tokens: number } {
  let used = 0;
  while (used < words.length && promptTokens(sentence(words.slice(0, used + 1))) <= PROMPT_BUDGET) used++;
  if (used === 0) return { prompt: null, used: 0, tokens: 0 };
  const prompt = sentence(words.slice(0, used));
  return { prompt, used, tokens: promptTokens(prompt) };
}

/** What Whisper writes on near-silence, from its training on subtitles */
const STOCK = new Set([
  'thank you',
  'thanks',
  'thank you very much',
  'thanks for watching',
  'thank you for watching',
  'thank you so much for watching',
  'please subscribe',
  'bye',
  'you',
  'okay',
]);

/** A clip shorter than this whose whole text is a stock phrase is taken as noise */
const STOCK_CLIP_SECONDS = 4;

/**
 * Whisper's output as text to insert: its non-speech marks (`[BLANK_AUDIO]`, `(upbeat music)`) and
 * line breaks gone, and a short clip that came back as only a stock phrase dropped.
 */
export function cleanTranscript(raw: string, seconds: number): string {
  const text = raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const bare = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!bare) return '';
  if (seconds < STOCK_CLIP_SECONDS && STOCK.has(bare)) return '';
  return text;
}

/** Inserts dictated text at `at` in `text`, with a space either side where a word would otherwise touch it. */
export function insertAt(text: string, at: number, insert: string): { text: string; caret: number; start: number } {
  const place = Math.max(0, Math.min(at, text.length));
  const before = text.slice(0, place);
  const after = text.slice(place);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^[\s.,;:!?]/.test(after) ? ' ' : '';
  const joined = `${before}${lead}${insert}${trail}`;
  return { text: joined + after, caret: joined.length, start: before.length + lead.length };
}

export type WhisperModel = { file: string; label: string; size: string; hint: string; recommended?: boolean };

/**
 * The models the Integrations dialog offers, the recommended first (whisper-models.json, edited by hand and checked by
 * `bun run release`). `size` is only a label: a model is whole once its `.bin` exists, as modelCommand renames it last.
 */
export const WHISPER_REPO: string = models.repo;
export const WHISPER_MODELS: WhisperModel[] = models.models;

export const knownModel = (file: string): WhisperModel | undefined =>
  WHISPER_MODELS.find((model) => model.file === file);

/** Decimal megabytes, as Hugging Face and Finder count them */
export const megabytes = (bytes: number): string => `${Math.round(bytes / 1_000_000)} MB`;

const MODELS_DIR = '~/.floorplan/whisper';

/**
 * The download, run by the reader: into `<file>.part`, renamed only once curl succeeds, so a `.bin` is always whole.
 * `-f`: an HTTP error fails instead of being saved; `-C-`: run again, it carries on where it stopped.
 */
export const modelCommand = (file: string): string =>
  `curl -fLC- --create-dirs -o ${MODELS_DIR}/${file}.part ${WHISPER_REPO}/resolve/main/${file} && mv ${MODELS_DIR}/${file}.part ${MODELS_DIR}/${file}`;

/** A file name typed into Other model: a ggml model, nothing with a path */
export const isOtherModel = (value: string): boolean => /^ggml-[\w.-]{1,110}\.bin$/.test(value);

export const BREW_COMMAND = 'brew install whisper-cpp';

/** A model's file name as the settings keep it: a `.bin` in the models folder, nothing with a path */
export const isModelFile = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w.-]{1,120}\.bin$/.test(value);

// ---- what Whisper wasn't sure of, and what it likely was ----

/** A token as whisper-cli's `-ojf` JSON has it: its text and how sure Whisper was of it (0–1) */
export type Token = { text: string; p: number };
export type Segment = { text: string; tokens: Token[] };
/** A word or run of words (offsets into the transcript) Whisper wasn't sure of; `p`: its least sure token */
export type Unsure = { start: number; end: number; p: number };
export type Transcript = { text: string; unsure: Unsure[] };

/** Below this, a word is marked; clear speech comes back near 1 on every word */
const UNSURE_P = 0.5;
/** A mark covers at most this many neighbouring words */
const MAX_RUN = 3;

/** Short words a doubtful reading of costs nothing: never marked */
const STOP = new Set(
  'a an and are as at be but by do for from had has have he her his i if in is it its me my no not of on or our she so than that the their them then there they this to up us was we were what when which who will with you your'.split(
    ' ',
  ),
);

/** whisper.cpp's own tokens (`[_BEG_]`, `[_TT_150]`, `[_EOT_]`): not text */
const SPECIAL = /^\[_[^\]]*\]$/;

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu;

/** The segments of whisper-cli's `-ojf` JSON; null when it isn't that shape */
export function segmentsOf(json: unknown): Segment[] | null {
  const list = (json as { transcription?: unknown } | null)?.transcription;
  if (!Array.isArray(list)) return null;
  const out: Segment[] = [];
  for (const item of list as { text?: unknown; tokens?: unknown }[]) {
    if (typeof item?.text !== 'string') return null;
    const tokens = Array.isArray(item.tokens)
      ? (item.tokens as { text?: unknown; p?: unknown }[]).flatMap((token) =>
          typeof token?.text === 'string' && typeof token.p === 'number' && Number.isFinite(token.p)
            ? [{ text: token.text, p: token.p }]
            : [],
        )
      : [];
    out.push({ text: item.text, tokens });
  }
  return out;
}

/**
 * The transcript and its doubtful words, from the tokens: each character keeps its token's p, the clean-up
 * (`cleanTranscript`'s) runs on them, and a word's p is its least sure character's, so a word Whisper split
 * into pieces (“s” “ue”) counts its weakest piece. A segment whose tokens don't spell its text (a character
 * split across tokens) goes in as its text, unmarked.
 */
export function transcriptOf(segments: Segment[], seconds: number): Transcript {
  const chars: string[] = [];
  const probs: number[] = [];
  const push = (text: string, p: number) => {
    for (let at = 0; at < text.length; at++) {
      chars.push(text[at]!);
      probs.push(p);
    }
  };
  for (const segment of segments) {
    const tokens = segment.tokens.filter((token) => !SPECIAL.test(token.text));
    if (tokens.map((token) => token.text).join('') !== segment.text) push(segment.text, 1);
    else for (const token of tokens) push(token.text, token.p);
  }
  // non-speech marks out, as cleanTranscript does; white space collapsed, keeping each character's p
  const kept: { ch: string; p: number }[] = [];
  let depth = 0;
  let closer = '';
  chars.forEach((ch, at) => {
    if (depth === 0 && (ch === '[' || ch === '(')) {
      depth = 1;
      closer = ch === '[' ? ']' : ')';
      kept.push({ ch: ' ', p: 1 });
    } else if (depth > 0) {
      if (ch === closer) depth = 0;
    } else kept.push({ ch: /\s/.test(ch) ? ' ' : ch, p: probs[at]! });
  });
  const squeezed = kept.filter((item, at) => item.ch !== ' ' || (at > 0 && kept[at - 1]!.ch !== ' '));
  while (squeezed[0]?.ch === ' ') squeezed.shift();
  while (squeezed.at(-1)?.ch === ' ') squeezed.pop();
  const text = squeezed.map((item) => item.ch).join('');
  if (!cleanTranscript(text, seconds)) return { text: '', unsure: [] };

  const unsure: (Unsure & { words: number })[] = [];
  for (const match of text.matchAll(WORD)) {
    const start = match.index;
    const end = start + match[0].length;
    if (STOP.has(match[0].toLowerCase())) continue;
    const p = Math.min(...squeezed.slice(start, end).map((item) => item.p));
    if (p >= UNSURE_P) continue;
    const last = unsure.at(-1);
    if (last && last.words < MAX_RUN && /^\s+$/.test(text.slice(last.end, start))) {
      last.end = end;
      last.p = Math.min(last.p, p);
      last.words++;
    } else unsure.push({ start, end, p, words: 1 });
  }
  return { text, unsure: unsure.map(({ start, end, p }) => ({ start, end, p: Math.round(p * 100) / 100 })) };
}

/** Case and accents gone, character for character, so offsets in the folded text are the original's */
const fold = (text: string): string =>
  text
    .split('')
    .map((ch) => {
      const base = ch.normalize('NFD')[0]!.toLowerCase();
      return base.length === 1 ? base : ch;
    })
    .join('');

/** Only letters and digits, folded: “list plans” and “listPlans” are the same */
const squash = (text: string): string => fold(text).replace(/[^\p{L}\p{N}]/gu, '');

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}

/** A rough sound key: the first letter (z as s, c and q as k), then the consonants, runs as one */
function soundKey(text: string): string {
  const letters = squash(text)
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/x/g, 'ks');
  if (!letters) return '';
  const key = letters[0] + letters.slice(1).replace(/[aeiouyhw]/g, '');
  return key.replace(/(.)\1+/g, '$1');
}

/** What a doubtful span likely was, best first, at most three: the reader's words spelled or sounding nearly the same */
export function suggestFixes(heard: string, words: string[]): string[] {
  const out: string[] = [];
  const add = (word: string) => {
    if (word !== heard && !out.includes(word)) out.push(word);
  };
  const bare = squash(heard);
  if (bare.length >= 3) {
    const sound = soundKey(heard);
    words
      .map((word) => {
        const other = squash(word);
        const apart = distance(bare, other);
        const near = apart <= Math.max(1, Math.floor(Math.max(bare.length, other.length) / 3));
        const alike = sound.length >= 2 && soundKey(word) === sound;
        return { word, apart, ok: other.length >= 2 && (near || alike) };
      })
      .filter((item) => item.ok)
      .sort((a, b) => a.apart - b.apart)
      .forEach((item) => add(item.word));
  }
  return out.slice(0, 3);
}

/** One contiguous edit (what typing is) from `before` to `after`: spans after it move, spans it touched go */
export function shiftSpans<T extends { start: number; end: number }>(spans: T[], before: string, after: string): T[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const editEnd = before.length - tail;
  const delta = after.length - before.length;
  return spans.flatMap((span) => {
    if (span.end <= head) return [span];
    if (span.start >= editEnd) return [{ ...span, start: span.start + delta, end: span.end + delta }];
    return [];
  });
}
