import type { TrackMetadata } from '@/types/cleflyric';
import { getDrumWheelNeighbors, type SongLyricIdentity } from '@/utils/lyricDirector';
import type { TimedLine } from '@/utils/lyricTimeline';

export type IdeLanguage = 'python' | 'typescript' | 'rust' | 'go' | 'swift' | 'cpp';
export type TerminalLanguage = 'js-noir' | 'bash' | 'c-kernel' | 'sql';
export type CodeLanguage = IdeLanguage | TerminalLanguage;

export type CodeTokenKind =
  | 'keyword'
  | 'fn'
  | 'var'
  | 'prop'
  | 'str'
  | 'comment'
  | 'punct'
  | 'error'
  | 'type';

export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

export interface FormattedCodeLine {
  lineNumber: number;
  indent: number;
  tokens: CodeToken[];
  flatText: string;
  hasErrorSquiggle: boolean;
  diagnosticTag: string | null;
  shouldShowCrashModal: boolean;
  isDarkTrigger: boolean;
  autocompleteWord: string;
  autocompleteOptions: [string, string, string];
}

const IDE_LANGUAGES: readonly IdeLanguage[] = [
  'python',
  'typescript',
  'rust',
  'go',
  'swift',
  'cpp',
];

const TERMINAL_LANGUAGES: readonly TerminalLanguage[] = [
  'js-noir',
  'bash',
  'c-kernel',
  'sql',
];

export function selectIdeLanguageForSong(identity: SongLyricIdentity): IdeLanguage {
  const worldBias: Record<SongLyricIdentity['world'], readonly IdeLanguage[]> = {
    love: ['python', 'swift', 'typescript'],
    'night-city': ['typescript', 'rust', 'go'],
    cosmos: ['rust', 'cpp', 'python'],
    'fire-rebel': ['cpp', 'rust', 'go'],
    'rain-heartbreak': ['swift', 'python', 'typescript'],
    journey: ['go', 'swift', 'python'],
    'money-flex': ['typescript', 'cpp', 'rust'],
  };
  const pool = worldBias[identity.world] ?? IDE_LANGUAGES;
  return pool[identity.seed % pool.length];
}

export function selectTerminalLanguageForSong(identity: SongLyricIdentity): TerminalLanguage {
  const worldBias: Record<SongLyricIdentity['world'], readonly TerminalLanguage[]> = {
    love: ['js-noir', 'sql', 'bash'],
    'night-city': ['bash', 'js-noir', 'c-kernel'],
    cosmos: ['c-kernel', 'bash', 'sql'],
    'fire-rebel': ['c-kernel', 'bash', 'js-noir'],
    'rain-heartbreak': ['sql', 'js-noir', 'c-kernel'],
    journey: ['bash', 'sql', 'js-noir'],
    'money-flex': ['sql', 'js-noir', 'bash'],
  };
  const pool = worldBias[identity.world] ?? TERMINAL_LANGUAGES;
  return pool[(identity.seed >>> 2) % pool.length];
}

function cleanIdent(raw: string, fallback = 'moment'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function camelIdent(raw: string, fallback = 'selfAware'): string {
  const parts = raw
    .replace(/['’]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  const joined = parts
    .map((p, i) =>
      i === 0 ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
    )
    .join('');
  return /^[0-9]/.test(joined) ? `_${joined}` : joined;
}

function pascalIdent(raw: string, fallback = 'HeartState'): string {
  const c = camelIdent(raw, fallback);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

function joinCamel(words: string[], fallback = 'yourHopes'): string {
  return words.length === 0 ? fallback : camelIdent(words.join(' '), fallback);
}

function joinSnake(words: string[], fallback = 'right_here'): string {
  return words.length === 0 ? fallback : cleanIdent(words.join('_'), fallback);
}

function flattenTokens(tokens: CodeToken[]): string {
  return tokens.map((t) => t.text).join('');
}

export function buildCodeFileHeader(
  track: TrackMetadata | null,
  identity: SongLyricIdentity,
  language: CodeLanguage
): {
  fileName: string;
  secondaryTab: string;
  breadcrumb: string;
  langBadge: string;
  headerTokens: CodeToken[];
  closingToken: string | null;
  commandLabel: string;
} {
  const title = track?.title || 'untitled';
  const snakeTitle = cleanIdent(title, 'track_session');
  const camelTitle = camelIdent(title, 'trackSession');
  const pascalTitle = pascalIdent(title, 'Session');
  const workspace = identity.worldLabel.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

  switch (language) {
    case 'python':
      return {
        fileName: `${snakeTitle}.py`,
        secondaryTab: 'lyrics.py',
        breadcrumb: `src › ${snakeTitle}.py › def ${snakeTitle}`,
        langBadge: 'Python 3.13',
        headerTokens: [
          { text: 'def ', kind: 'keyword' },
          { text: snakeTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'you', kind: 'var' },
          { text: ': ', kind: 'punct' },
          { text: 'Soul', kind: 'type' },
          { text: '):', kind: 'punct' },
        ],
        closingToken: null,
        commandLabel: `python ${snakeTitle}.py`,
      };

    case 'rust':
      return {
        fileName: `${snakeTitle}.rs`,
        secondaryTab: 'Cargo.toml',
        breadcrumb: `${workspace} › src › ${snakeTitle}.rs › fn ${snakeTitle}`,
        langBadge: 'Rust 2024',
        headerTokens: [
          { text: 'pub fn ', kind: 'keyword' },
          { text: snakeTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'you', kind: 'var' },
          { text: ': &', kind: 'punct' },
          { text: pascalTitle, kind: 'type' },
          { text: ') -> ', kind: 'punct' },
          { text: 'Result', kind: 'type' },
          { text: '<(), ', kind: 'punct' },
          { text: 'Error', kind: 'type' },
          { text: '> {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `cargo run --bin ${snakeTitle}`,
      };

    case 'go':
      return {
        fileName: `${snakeTitle}.go`,
        secondaryTab: 'go.mod',
        breadcrumb: `${workspace} › cmd › ${snakeTitle}.go › func ${pascalTitle}`,
        langBadge: 'Go 1.24',
        headerTokens: [
          { text: 'func ', kind: 'keyword' },
          { text: pascalTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'ctx ', kind: 'var' },
          { text: 'context.Context', kind: 'type' },
          { text: ') ', kind: 'punct' },
          { text: 'error', kind: 'type' },
          { text: ' {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `go run ./${snakeTitle}.go`,
      };

    case 'swift':
      return {
        fileName: `${pascalTitle}.swift`,
        secondaryTab: 'Package.swift',
        breadcrumb: `${workspace} › Sources › ${pascalTitle}.swift`,
        langBadge: 'Swift 6',
        headerTokens: [
          { text: 'func ', kind: 'keyword' },
          { text: camelTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'with you', kind: 'var' },
          { text: ': ', kind: 'punct' },
          { text: 'Memory', kind: 'type' },
          { text: ') ', kind: 'punct' },
          { text: 'async throws', kind: 'keyword' },
          { text: ' {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `swift run ${pascalTitle}`,
      };

    case 'cpp':
      return {
        fileName: `${snakeTitle}.cpp`,
        secondaryTab: 'CMakeLists.txt',
        breadcrumb: `${workspace} › include › ${snakeTitle}.cpp`,
        langBadge: 'C++23',
        headerTokens: [
          { text: 'auto ', kind: 'keyword' },
          { text: snakeTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'const ', kind: 'keyword' },
          { text: 'Soul', kind: 'type' },
          { text: '& you) -> ', kind: 'punct' },
          { text: 'void', kind: 'type' },
          { text: ' {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `clang++ -std=c++23 ${snakeTitle}.cpp && ./a.out`,
      };

    case 'bash':
      return {
        fileName: `${snakeTitle}.sh`,
        secondaryTab: '.zshrc',
        breadcrumb: `~/studio/${snakeTitle}.sh — zsh`,
        langBadge: 'Zsh',
        headerTokens: [{ text: `#!/usr/bin/env zsh # ${title.toLowerCase()}`, kind: 'comment' }],
        closingToken: null,
        commandLabel: `zsh ./${snakeTitle}.sh`,
      };

    case 'c-kernel':
      return {
        fileName: `${snakeTitle}.c`,
        secondaryTab: 'kernel.h',
        breadcrumb: `kernel/mm/${snakeTitle}.c`,
        langBadge: 'ANSI C',
        headerTokens: [
          { text: 'int ', kind: 'type' },
          { text: snakeTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'void ', kind: 'type' },
          { text: '*soul', kind: 'var' },
          { text: ') {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `gcc -O2 ${snakeTitle}.c && ./a.out`,
      };

    case 'sql':
      return {
        fileName: `${snakeTitle}.sql`,
        secondaryTab: 'schema.sql',
        breadcrumb: `studio_db › public › ${snakeTitle}.sql`,
        langBadge: 'PostgreSQL',
        headerTokens: [{ text: `-- query: ${title.toLowerCase()} (${track?.artist || 'live'})`, kind: 'comment' }],
        closingToken: null,
        commandLabel: `psql -f ${snakeTitle}.sql`,
      };

    case 'js-noir':
      return {
        fileName: `${snakeTitle}.js`,
        secondaryTab: 'note_to_self.js',
        breadcrumb: `// ${title.toLowerCase()} — ${track?.artist || 'live'}`,
        langBadge: 'Node.js',
        headerTokens: [{ text: `// note to self: ${title.toLowerCase()}`, kind: 'comment' }],
        closingToken: null,
        commandLabel: `node ${snakeTitle}.js`,
      };

    case 'typescript':
    default:
      return {
        fileName: `${camelTitle}.ts`,
        secondaryTab: 'index.ts',
        breadcrumb: `${workspace} › src › ${camelTitle}.ts › f ${camelTitle}`,
        langBadge: 'TypeScript',
        headerTokens: [
          { text: 'export async function ', kind: 'keyword' },
          { text: camelTitle, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: 'you', kind: 'var' },
          { text: ': ', kind: 'punct' },
          { text: 'Promise', kind: 'type' },
          { text: '<', kind: 'punct' },
          { text: 'Soul', kind: 'type' },
          { text: '>) {', kind: 'punct' },
        ],
        closingToken: '}',
        commandLabel: `tsx ${camelTitle}.ts`,
      };
  }
}

export function getIntroAwaitComment(language: CodeLanguage): string {
  if (language === 'python' || language === 'bash') return '# awaiting vocal signal...';
  if (language === 'sql') return '-- awaiting vocal signal...';
  return '// awaiting vocal signal...';
}

const COMBINING_CLUSTER_RE = /\P{M}\p{M}*|./gu;

/**
 * Splits text into visual grapheme clusters so Devanagari/Indic syllables with
 * combining matras (`तू`, `वफ़ा`, `मेरी`) type out intact without splitting mid-cluster.
 */
export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const out: string[] = [];
      for (const part of segmenter.segment(text)) {
        out.push(part.segment);
      }
      return out;
    }
  } catch {
    // Fall back to combining-mark regex below
  }
  return text.match(COMBINING_CLUSTER_RE) ?? Array.from(text);
}

const ERROR_WORDS_RE =
  /\b(never|cant|can't|wont|won't|dont|don't|lie|broken|hurt|pain|lost|alone|wrong|false|error|missing|sink|mind)\b/i;

const CRASH_WORDS_RE =
  /\b(mind|broken|lie|never|cant|can't|out of my mind|not responding|hurt|lost|sink|wrong)\b/i;

const DARK_SHIFT_RE =
  /\b(night|midnight|dark|darkness|hard|cry|tears|broken|miss|lost|alone|pain|hurt|burn|fire|shadow|ghost|oh|never|sink|mind)\b/i;

export function formatLyricAsCode(
  line: TimedLine,
  prevLine: TimedLine | null,
  nextLine: TimedLine | null,
  lineIndex: number,
  language: CodeLanguage,
  identity: SongLyricIdentity
): FormattedCodeLine {
  const words = line.words.length > 0 ? line.words : ['...'];
  const lower = line.text.toLowerCase();
  const hasErrorSquiggle = ERROR_WORDS_RE.test(lower);
  const shouldShowCrashModal = CRASH_WORDS_RE.test(lower) || lineIndex % 7 === 4;
  const isDarkTrigger = DARK_SHIFT_RE.test(lower);

  const lastWord = words[words.length - 1] || 'now';
  const prevWords = prevLine?.words ?? ['always', 'maybe'];
  const nextWords = nextLine?.words ?? ['forever', 'along'];
  const [n1, n2] = getDrumWheelNeighbors(lastWord, prevWords, nextWords, identity.seed + lineIndex);
  const autocompleteOptions: [string, string, string] = [
    lastWord.replace(/[^\p{L}\p{N}'’-]/gu, '') || 'live',
    n1,
    n2,
  ];

  let diagnosticTag: string | null = null;
  if (hasErrorSquiggle) {
    if (/\b(lie|truth)\b/i.test(lower)) diagnosticTag = 'autocorrect: lie → truth';
    else if (language === 'rust') diagnosticTag = 'borrow checker: moved value';
    else if (language === 'go') diagnosticTag = 'err != nil: unhandled heart';
    else if (language === 'cpp') diagnosticTag = 'segfault: dangling memory';
    else if (language === 'swift') diagnosticTag = 'guard failed: nil optional';
    else if (language === 'sql') diagnosticTag = '0 rows matched';
    else if (language === 'bash') diagnosticTag = 'exit code 1';
    else if (language === 'python') diagnosticTag = 'AssertionError: False';
    else diagnosticTag = '+ overthinking';
  }

  const w0Lower = words[0].toLowerCase().replace(/[^a-z0-9']/g, '');
  const snakeFn = joinSnake(words.slice(0, 2), 'feel');
  const camelFn = joinCamel(words.slice(0, 2), 'feel');
  const hasNonLatin = /[^\x20-\x7E]/.test(line.text);
  const fullStr = line.text.replace(/"/g, "'");
  const rawTailStr = (words.slice(2).join(' ') || words.slice(1).join(' ') || words[0]).replace(/"/g, "'");
  const tailStr = hasNonLatin ? fullStr : rawTailStr;
  const keyWord = cleanIdent(words.find((w) => w.length > 3) || words[0], 'mood');

  // Comment for short interjections across all languages (ASCII words only so Devanagari lines stay intact)
  if (!hasNonLatin && words.length <= 3 && /^(oh|and|but|yeah|ooh|uh|well|so)\b/i.test(words[0])) {
    const prefix = language === 'python' || language === 'bash' ? '# ' : language === 'sql' ? '-- ' : '// ';
    const tokens: CodeToken[] = [{ text: `${prefix}${line.text.toLowerCase()}`, kind: 'comment' }];
    return {
      lineNumber: lineIndex + 2,
      indent: language === 'bash' || language === 'sql' ? 0 : 1,
      tokens,
      flatText: flattenTokens(tokens),
      hasErrorSquiggle: false,
      diagnosticTag: null,
      shouldShowCrashModal: false,
      isDarkTrigger,
      autocompleteWord: lastWord,
      autocompleteOptions,
    };
  }

  let tokens: CodeToken[] = [];
  let indent = 1;
  const styleSlot = (lineIndex + identity.seed) % 4;

  switch (language) {
    case 'python': {
      if (w0Lower === 'if' || w0Lower === 'when' || w0Lower === 'while' || w0Lower === 'with') {
        tokens = [
          { text: `${w0Lower === 'when' ? 'if' : w0Lower} `, kind: 'keyword' },
          { text: joinSnake(words.slice(1, 3), 'check'), kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${words.slice(3).join(' ') || 'you'}"`, kind: 'str' },
          { text: '):', kind: 'punct' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: keyWord, kind: 'var' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'yield ', kind: 'keyword' },
          { text: snakeFn, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ')', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: hasErrorSquiggle ? 'assert ' : 'you.', kind: hasErrorSquiggle ? 'keyword' : 'var' },
          { text: snakeFn, kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ')', kind: 'punct' },
        ];
      }
      break;
    }

    case 'rust': {
      if (styleSlot === 0) {
        tokens = [
          { text: 'let mut ', kind: 'keyword' },
          { text: keyWord, kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: '.to_string();', kind: 'punct' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'match ', kind: 'keyword' },
          { text: keyWord, kind: 'var' },
          { text: ' { ', kind: 'punct' },
          { text: 'Some', kind: 'type' },
          { text: '(v) => ', kind: 'punct' },
          { text: snakeFn, kind: 'fn' },
          { text: `(v), `, kind: 'punct' },
          { text: 'None', kind: 'type' },
          { text: ' => ', kind: 'punct' },
          { text: `panic!("${tailStr}") }`, kind: hasErrorSquiggle ? 'error' : 'str' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'if let ', kind: 'keyword' },
          { text: 'Ok', kind: 'type' },
          { text: '(', kind: 'punct' },
          { text: cleanIdent(words[0], 'heart'), kind: 'var' },
          { text: ') = ', kind: 'punct' },
          { text: snakeFn, kind: 'fn' },
          { text: '(&you) {', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: 'println!', kind: 'fn' },
          { text: '("', kind: 'punct' },
          { text: fullStr, kind: 'str' },
          { text: '");', kind: 'punct' },
        ];
      }
      break;
    }

    case 'go': {
      if (styleSlot === 0) {
        tokens = [
          { text: keyWord, kind: 'var' },
          { text: ' := ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'if ', kind: 'keyword' },
          { text: 'err := ', kind: 'var' },
          { text: camelFn, kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: '); err != ', kind: 'punct' },
          { text: 'nil', kind: 'keyword' },
          { text: ' { ', kind: 'punct' },
          { text: 'return ', kind: 'keyword' },
          { text: 'err }', kind: 'var' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'go func', kind: 'keyword' },
          { text: '() { pulse <- ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ' }()', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: 'defer ', kind: 'keyword' },
          { text: pascalIdent(words[0], 'Hold'), kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ')', kind: 'punct' },
        ];
      }
      break;
    }

    case 'swift': {
      if (styleSlot === 0) {
        tokens = [
          { text: 'guard let ', kind: 'keyword' },
          { text: keyWord, kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: ' = ', kind: 'punct' },
          { text: camelFn, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ') ', kind: 'punct' },
          { text: 'else', kind: 'keyword' },
          { text: ' { ', kind: 'punct' },
          { text: 'return', kind: 'keyword' },
          { text: ' }', kind: 'punct' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: '@State var ', kind: 'keyword' },
          { text: keyWord, kind: 'var' },
          { text: ': ', kind: 'punct' },
          { text: 'String', kind: 'type' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'try await ', kind: 'keyword' },
          { text: camelFn, kind: 'fn' },
          { text: '(you: ', kind: 'var' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ')', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: 'Task', kind: 'type' },
          { text: ' { ', kind: 'punct' },
          { text: camelFn, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ') }', kind: 'punct' },
        ];
      }
      break;
    }

    case 'cpp': {
      if (styleSlot === 0) {
        tokens = [
          { text: 'auto ', kind: 'keyword' },
          { text: keyWord, kind: 'var' },
          { text: ' = ', kind: 'punct' },
          { text: 'std::make_unique', kind: 'fn' },
          { text: '<', kind: 'punct' },
          { text: 'Memory', kind: 'type' },
          { text: '>(', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ');', kind: 'punct' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'std::cout', kind: 'type' },
          { text: ' << ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ' << ', kind: 'punct' },
          { text: 'std::endl', kind: 'fn' },
          { text: ';', kind: 'punct' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'constexpr bool ', kind: 'keyword' },
          { text: snakeFn, kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: ' = ', kind: 'punct' },
          { text: hasErrorSquiggle ? 'false;' : 'true;', kind: 'keyword' },
        ];
      } else {
        tokens = [
          { text: 'if ', kind: 'keyword' },
          { text: '(!', kind: 'punct' },
          { text: snakeFn, kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: `("${tailStr}")) throw `, kind: 'str' },
          { text: 'std::runtime_error', kind: 'type' },
          { text: '("miss");', kind: 'punct' },
        ];
      }
      break;
    }

    case 'bash': {
      indent = 0;
      if (styleSlot === 0) {
        tokens = [
          { text: 'export ', kind: 'keyword' },
          { text: keyWord.toUpperCase(), kind: 'var' },
          { text: '=', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'grep ', kind: 'fn' },
          { text: '-rn ', kind: 'prop' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ' ./memories ', kind: 'var' },
          { text: hasErrorSquiggle ? '|| exit 1' : '| head -n 1', kind: 'keyword' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'echo ', kind: 'fn' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ' >> ', kind: 'punct' },
          { text: '/dev/heart', kind: 'prop' },
        ];
      } else {
        tokens = [
          { text: hasErrorSquiggle ? 'kill -9 ' : 'watch -n 1 ', kind: 'keyword' },
          { text: `"${fullStr}"`, kind: 'str' },
        ];
      }
      break;
    }

    case 'c-kernel': {
      if (styleSlot === 0) {
        tokens = [
          { text: 'assert', kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: '(', kind: 'punct' },
          { text: snakeFn, kind: 'var' },
          { text: ' != ', kind: 'punct' },
          { text: 'NULL', kind: 'keyword' },
          { text: '); ', kind: 'punct' },
          { text: `/* ${fullStr} */`, kind: 'comment' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'char *', kind: 'type' },
          { text: keyWord, kind: 'var' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ';', kind: 'punct' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'printf', kind: 'fn' },
          { text: '("', kind: 'punct' },
          { text: fullStr, kind: 'str' },
          { text: '\\n");', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: hasErrorSquiggle ? 'panic' : 'emit_signal', kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ');', kind: 'punct' },
        ];
      }
      break;
    }

    case 'sql': {
      indent = 0;
      if (styleSlot === 0) {
        tokens = [
          { text: 'SELECT ', kind: 'keyword' },
          { text: keyWord, kind: 'var' },
          { text: ' FROM ', kind: 'keyword' },
          { text: 'memories', kind: 'type' },
          { text: ' WHERE ', kind: 'keyword' },
          { text: 'lyric = ', kind: 'prop' },
          { text: `'${fullStr}';`, kind: 'str' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'INSERT INTO ', kind: 'keyword' },
          { text: 'heart_log', kind: 'type' },
          { text: ' VALUES (', kind: 'punct' },
          { text: `'${fullStr}'`, kind: 'str' },
          { text: ');', kind: 'punct' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'UPDATE ', kind: 'keyword' },
          { text: 'moods', kind: 'type' },
          { text: ' SET ', kind: 'keyword' },
          { text: 'state = ', kind: 'prop' },
          { text: `'${tailStr}'`, kind: hasErrorSquiggle ? 'error' : 'str' },
          { text: ';', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: 'DELETE FROM ', kind: 'keyword' },
          { text: 'doubts', kind: 'type' },
          { text: ' WHERE ', kind: 'keyword' },
          { text: `note = '${fullStr}';`, kind: 'str' },
        ];
      }
      break;
    }

    case 'js-noir': {
      if (styleSlot === 0) {
        tokens = [
          { text: 'const ', kind: 'keyword' },
          { text: keyWord, kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ';', kind: 'punct' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'never', kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: '.', kind: 'punct' },
          { text: camelFn, kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ');', kind: 'punct' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'await ', kind: 'keyword' },
          { text: 'Promise', kind: 'type' },
          { text: hasErrorSquiggle ? '.reject' : '.resolve', kind: 'fn' },
          { text: '(', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ');', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: '({ mood: ', kind: 'punct' },
          { text: `"${tailStr}"`, kind: 'str' },
          { text: ', line: ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ' });', kind: 'punct' },
        ];
      }
      break;
    }

    case 'typescript':
    default: {
      if (styleSlot === 0) {
        tokens = [
          { text: 'const ', kind: 'keyword' },
          { text: keyWord, kind: hasErrorSquiggle ? 'error' : 'var' },
          { text: ': ', kind: 'punct' },
          { text: 'Feeling', kind: 'type' },
          { text: ' = ', kind: 'punct' },
          { text: 'await ', kind: 'keyword' },
          { text: camelFn, kind: 'fn' },
          { text: `("${tailStr}");`, kind: 'str' },
        ];
      } else if (styleSlot === 1) {
        tokens = [
          { text: 'if ', kind: 'keyword' },
          { text: '(you.', kind: 'var' },
          { text: camelFn, kind: 'fn' },
          { text: `("${tailStr}")) `, kind: 'str' },
          { text: 'return ', kind: 'keyword' },
          { text: `"${words[words.length - 1] || 'stay'}";`, kind: 'str' },
        ];
      } else if (styleSlot === 2) {
        tokens = [
          { text: 'type ', kind: 'keyword' },
          { text: pascalIdent(keyWord, 'Vibe'), kind: 'type' },
          { text: ' = ', kind: 'punct' },
          { text: `"${fullStr}"`, kind: 'str' },
          { text: ';', kind: 'punct' },
        ];
      } else {
        tokens = [
          { text: 'just', kind: 'fn' },
          { text: '(dont.', kind: 'var' },
          { text: camelFn, kind: hasErrorSquiggle ? 'error' : 'fn' },
          { text: `("${tailStr}"));`, kind: 'str' },
        ];
      }
      break;
    }
  }

  return {
    lineNumber: lineIndex + 2,
    indent,
    tokens,
    flatText: flattenTokens(tokens),
    hasErrorSquiggle,
    diagnosticTag,
    shouldShowCrashModal,
    isDarkTrigger,
    autocompleteWord: lastWord,
    autocompleteOptions,
  };
}
