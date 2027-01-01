// Offensive words in the names of strangers become cute ones: "Big<bad>99" is shown as "BigBunny99" (docs/public-rooms.md, "What strangers
// can say"). Only public rooms use this, through cleanPublicName in publicRoom.ts. Every page works it out for itself, so the same name must give
// the same result everywhere (no chance, no clock), and a name that has been through it must come out unchanged the next time.
//
// How it finds them: the name is folded to plain small letters (accents, look-alike letters, styled letters), and each folded letter remembers
// where it came from. In the patterns a letter also stands for the digits and signs that are used for it, and for any number of itself. Then there are two lists:
// words that are looked for anywhere, and words that count only when they stand alone, because innocent words contain them.

import { NAME_MAX } from './room';

// The lists are kept rotated by 13 letters (rot13), so that nobody has to read them by accident. To add a word, turn it with
//   node -p "'word'.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))"
// Small letters only, the shortest spelling: repeated letters are found anyway, but a double letter needs at least two. Digits mean themselves, * means the signs
// that hide letters. = at the end: exactly so many letters. - at the end (second list): also found in two pieces, as in "pup py". Then run the test, which has the innocent names.

/** Found anywhere, also inside other words. */
const ANYWHERE = `shpx sipx spx s*x cuhpx shpxva shxva shxxre shxre zbgureshx fuvg fpurvff fpurvf ovgpu ovngpu orbgpu phag nffubyr nmmubyr nfubyr nefrubyr juber avttre
avttn avddre avddn ayttre snttbg snddbg ergneq cravf intvan qvyqb oybjwbo unaqwbo evzwbo sbbgwbo znfgheong znfgreong wrexbss wnpxbss phzfubg phzfyhg
pernzcvr tnatonat ohxxnxr qrrcguebng cbeauho baylsnaf cbeab uragnv fyhg chffl chfl onyyfnpx ahgfnpx pyvgbevf rwnphyng crqbcuvy cnrqbcuvy crqbsvy
tnatencr puvyqcbea uvgyre fvrturvy fjnfgvxn nhfpujvgm ubybpnhfg tnfpunzore tnfgurwrj tnfwrj xvyywrj xvyynyywrj xvyyoynpx xvyynyyoynpx xvyytnl
xvyynyytnl xvyyzhfyvz xvyynyyzhfyvz xvyynyyjbzra unatlbhefrys unathefrys xvyylbhefrys xvyyhefrys xvyylbfrys xlfabj arpxlbhefrys raqlbhefrys
pbzzvgfhvpvqr fhvpvqrobzo fpubbyfubbg greebevfg ovaynqra nydnrqn juvgrcbjre juvgrcevqr puvatpubat gbjryurnq enturnq fnaqavt cbepuzbaxrl whatyrohaal
pbggbacvpxre jrgonpx pbpxfhpx qvpxurnq qvpxsnpr qvpxjnq furznyr shpxgneq yvogneq uvwbqrchgn uvwhrchgn svyubqnchgn avdhrgnzrer inssnaphy craqrwb
tvyvcbyyn znycnevqb pnenyub nefpuybpu uherafbua jvpufre fpuynzcr fpujhpugry zvfftroheg fgebamb zvapuvn znqnepubq orurapubq ourapubq oubfqv puhgvln
bebfch xybbgmnx`;
/** Found only as a whole word, or beside the neighbours below; an s at the end is found as well. */
const WORD = `nff nffrf nmm n55 nefr nefrf cra15 nffung nffjvcr nffpybja pbpx- pbpxf- qvpx- qvpxf- qvx qypx qvpxyrff cevpx phz phzf phzzvat phzzre wvmm frzra fcrez
cbea- frk frkl frkb frkv frpxf frkgvat gvg gvgf- gvggl gvggvr gvggvrf obbo obbof obbovr obbovrf obbol avccyr avccyrf pyvg pyvgf nany nahf erpghz erpgny
betnfz betnfzf betl obare obaref ubeal rerpgvba fpebghz grfgvpyr grfgvpyrf gjng gjngf zvatr zvys zvysf qvys tvys gubg oqfz srgvfu ahqrf ubbxre ubbxref
cebfgvghgr jnax jnaxf jnaxre jnaxref jnaxvat obyybpxf snc snccvat snccre dhrrs qvpxfhpxre fbqbzl fbqbzvgr sryyngvb phaavyvathf encvfg encvfgf vaprfg
xhag xhagf cuhx encr encrq encre encrf encvat zbyrfg zbyrfgre zbyrfgrq crqb cnrqb crqbf onfgneq cvff cvffrq cvffvat cvffbss jgs fgsh tgsb shx shd shk
shxf shxq shxp shpp anmv- anmvf- anmvfz arbanmv uvzzyre tbrooryf zratryr rvpuznaa trfgncb xxx= wvunqv wvunqvfg gnyvona unznf xlf snt sntf sntbg sntbgf
qlxr qlxrf ubzb ubzbf yrfob yrfobf genaal genaavrf genaavr avt avtf avtt avttf avtabt artebvq artebrf fcvp fcvpf puvax puvaxf tbbx tbbxf xvxr xvxrf
xlxr pbba pbbaf cnxv cnxvf wnc wncf jbt jbtf xnssve cvxrl tbyyvjbt qnexvr ornare ornaref mvccreurnq tlccb fcnm fcnfgvp zbatbybvq gneq pevccyr pevccyrf
chgn chgb chgnf chgbf zvreqn pnoeba znevpba phyb iretn puvatn puvatne puvatnqn wbqre sbqre sbqn sbqnfr ohprgn ivnqb zreqn cbeen chgnva chgr chgrf zreqr
pbaaneq pbaanffr fnybcr raphyr raphyre nefpu sbgmr uher uhera svpxra svpxre svpx ahggr artre xnanxr fcnfg pnmmb fgebamn chggnan sebpvb pbtyvbar xhejn
puhw oylng oylnq plxn fhxn cvmqn cvqbe cvqne anuhv xnaxre fvxgve`;
/** Innocent words and names that contain one of the words above. */
const FINE = `fphagubecr favttre favttref favttrerq favttrevat avttneq avttneqyl ergneqnag ergneqnagf ergneqngvba chfflpng chfflpngf chfflsbbg chffljvyybj fuvvgnxr
fuvgnxr fuvggvz xfuvg nfuvg nfuvgn evfuvg evfuvgn unefuvg unefuvgn avfuvg avfuvgn vfuvgn nxfuvgn enxfuvgn lnfuvgn ivfuvgn chfuvg fznfuvg onfuvg pnfuvg
penfuvg qnfuvg znfuvg genfuvg jnfuvg jvfuvg zngfhfuvgn lnznfuvgn xvabfuvgn zbevfuvgn gnxrfuvgn unfuvgn zvlnfuvgn fuvabfuvgn vfuvgnav zvfuvgn zbolqvpx
qvpxgenpl qvpxinaqlxr inaqlxr qvpxtenlfba qvpxpurarl qvpxpynex cuvyvcxqvpx onqnff fcrezjunyr ubzbfncvraf ubzbrerpghf fhzznphzynhqr zntanphzynhqr
phzynhqr nanyergragvir bssnfqlxr gjngg lbfuvg lbfuvgnxn lbfuvgb lbfuvgbzb gurencvfg gurencvfgf cravfgbar gvggyr gvggyrf qnexyr qnexyrf juvggyre
juvggyref fuvvgr fuvvgrf fuvvgvp avrgmfpurvfz pbhagregreebevfg nffrff qvxzra xbavtfyhggre zvfuvg zvfuvgf onqnffrf phzzvatf fyhgfx fruvgyre vfuvgfhxn
uhfuvgnv fuvgna qvpxzna qvpxznaa gvgzna oyhrsbbgrqobbol obbolgenc`;
/** What people write before and after a word without a space: with only these beside it, it still stands alone. */
const NEIGHBOURS = `all and baby bad big biggest boss boy boys bro cheese clown daddy destroyer donkey dr dumb epic face fan fat finger fist for free from gamer ghost
giant girl girls give god got hairy hard hat head hole horse hot huge hunter juice killer king kiss long lord love lover loves machine man master men
milk monkey mr mrs my need nice old pirate player power pro puncher queen rider samurai sandwich slave slayer small smell smells smelly super sweet the
tickler tiny toy wagon want wanna weed wet wild wizard woman xx you your`;
const RUDE_NEIGHBOURS = `fhpx fhpxf fhpxre fhpxvat yvpx yvpxf yvpxre yvpxvat rng rngf rngre rngvat shpx`;

/** Harmless alone and beside each other. The short ones always fit, because no word of the lists has fewer than three letters. */
export const CUTE_WORDS: readonly string[] = `Bun Cub Pup Bee Bunny Puppy Kitten Flower Cupcake Duckling Teddy Panda Koala Daisy Tulip Muffin Cookie Waffle Pancake Marmot
Otter Hamster Hedgehog Ladybird Butterfly Rainbow Sunshine Snowflake Sparkle Bubbles Pudding Noodle Pickle Dumpling Penguin Lamb Fawn Gosling Squirrel Dandelion Clover Acorn`.split(/\s+/);

const turn = (s: string): string => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const words = (s: string): string[] => s.split(/\s+/);

// ── Folding ────────────────────────────────────────────────────────────────────

// Letters that look like a Latin one and that Unicode does not take apart by itself: first the Latin letter (or two), then its look-alikes.
// (Y: the Cyrillic letter that looks like y and is used for u as well. I: a capital i among small letters, which looks like l.)
const LOOKS = new Map<string, string>();
for (const row of `a αаɑᴀɐ;b βвʙƀɓ;c сϲᴄɔƈ;d ԁđɗᴅ;e εеєᴇǝəɛ;f ƒꜰғ;g ɡɢɠց;h һʜħнΗհ;i ιіıɪӏ;j јᴊ;k κкᴋƙ;l łʟɭƚ;m мᴍɯΜ;n пᴎɴŋɲΝո;o οоσøᴏɵօ;p ρрᴘþ;q ԛɋ;r ʀɹɾ;s ѕꜱʂ;t τтᴛŧƭ;u υᴜʊʋս;v νᴠ;w ωѡᴡɯ;x χхӽ;y γʏƴΥ;z ζᴢƶ;Y уү;ss ß;ae æ;oe œ`.split(';')) {
  const [to, from] = row.split(' ') as [string, string];
  for (const c of from) if (!LOOKS.has(c)) LOOKS.set(c, to);
}
const SIGNS = '!|$@+(<{[€¢*#';
/** A bracket that is closed again is a bracket and no letter. */
const CLOSED_BY: Readonly<Record<string, string>> = { '(': ')', '<': '>', '{': '}', '[': ']' };
const UNKNOWN = '~';

/** What a folded character is: small letter, capital, digit, sign or gap, letter of a script that has nothing to do with ours. */
type Kind = 'l' | 'u' | 'd' | 's' | 'o';
/** `from` and `to`: the stretch of the name that each folded character stands for. */
interface Folded { text: string; kind: Kind[]; from: number[]; to: number[] }

function fold(name: string): Folded {
  const f: Folded = { text: '', kind: [], from: [], to: [] };
  let flag = false;
  for (const m of name.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const end = m.index + m[0].length, code = m[0].codePointAt(0)!;
    const put = (text: string, kind: Kind): void => { f.text += text; f.kind.push(kind); f.from.push(m.index); f.to.push(end); };
    // Letters in boxes and the letters of flags, which Unicode takes for pictures. (A flag beside a name is no part of its first word.)
    const box = code >= 0x1f150 && code <= 0x1f189 ? (code - 0x1f150) % 32 : code >= 0x1f1e6 && code <= 0x1f1ff ? code - 0x1f1e6 : -1;
    const isFlag = code >= 0x1f1e6;
    if (f.text && flag !== (isFlag && box >= 0)) { f.text += ' '; f.kind.push('s'); f.from.push(m.index); f.to.push(m.index); }
    flag = isFlag && box >= 0;
    if (box >= 0 && box < 26) { put(String.fromCharCode(97 + box), 'u'); continue; }
    for (const c of m[0].normalize('NFKD').replace(/\p{M}+/gu, '')) {
      const low = c.toLowerCase(), kind: Kind = low === c ? 'l' : 'u';
      const plain = /^[a-z]$/.test(low) ? low : LOOKS.get(c) ?? LOOKS.get(low);
      const among = kind === 'u' && plain === 'i' && f.kind.at(-1) === 'l' && !/^.\p{M}*\p{Lu}/u.test(name.slice(m.index));
      if (among) put('I', kind);
      else if (plain) for (const p of plain) put(p, kind);
      else if (/^[0-9]$/.test(c)) put(c, 'd');
      else if (/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]$/u.test(c)) put(UNKNOWN, kind);
      else if (/^[\p{L}\p{N}]$/u.test(c)) put(UNKNOWN, 'o');
      else put(SIGNS.includes(c) && !(c in CLOSED_BY && name.includes(CLOSED_BY[c]!, m.index)) ? c : ' ', 's');
    }
  }
  return f;
}

// ── The patterns ───────────────────────────────────────────────────────────────

const STANDS_FOR: Readonly<Record<string, string>> = {
  a: 'a4@', b: 'b86', c: 'c(<{[¢', e: 'e3€', g: 'g69', h: 'h#', i: 'i1!|lI', l: 'l1|I', o: 'o0', s: 's5$', t: 't7+', u: 'uvY', y: 'yY', z: 'z2', '*': '*#',
};
const VOWELS = 'aeiou', GAP = ' *#!|$@+(<{[';
const group = (chars: string): string => `[${chars.replace(/[[\]|*+(){}$^]/g, '\\$&')}]`;

interface Pattern {
  /** In one piece. */
  tight: RegExp; whole: RegExp;
  /** With gaps between the letters. */
  loose: RegExp | null;
  anyGap: boolean;
  letters: number;
  /** Spelled with digits in the list. */
  digits: boolean;
  /** The characters it can begin with. */
  first: string;
}

/** `gaps`: any: between any two letters; each: between all of them; none. */
function pattern(word: string, gaps: 'any' | 'each' | 'none', hidden: boolean, plural = false): Pattern {
  const exact = word.endsWith('='), plain = word.replace(/[=-]$/, '');
  const runs = [...plain.matchAll(/(.)\1*/g)].map(m => ({ c: m[1]!, n: m[0].length }));
  const one = (c: string, gap: string): string => group((STANDS_FOR[c] ?? c) + (hidden && VOWELS.includes(c) ? '*#' + gap : ''));
  // (A single letter: itself again and again, or what stands for it, but not mixed, or "il" would be a long i.)
  const many = (c: string): string => { const other = one(c, '').replace(c, ''); return other === '[]' || c === '*' ? `${one(c, '')}+` : `(?:${c}+|${other}+)`; };
  // (Twice the same consonant inside a word that stands alone makes another word: "annals", "rapper". Three times does not.)
  const twice = (c: string, i: number): string => (gaps === 'each' && i > 0 && i < runs.length - 1 && !VOWELS.includes(c) ? `(?!${c}{2}(?!${c}))` : '');
  const tight = runs.map((r, i) => (exact ? `${one(r.c, '')}{${r.n}}` : r.n > 1 ? `${one(r.c, '')}{${r.n},}` : twice(r.c, i) + many(r.c))).join('') + (plural ? '(?:[s5$z]+)?' : '');
  const gap = group(GAP);
  const loose = gaps === 'none' ? null
    : gaps === 'any' ? runs.map(r => (r.n > 1 ? `(?:${one(r.c, '')}${gap}{0,3}){${r.n - 1},}` : '') + one(r.c, ' ') + '+').join(`${gap}{0,3}`)
      : [...plain].map(c => one(c, '')).join(`${gap}{1,3}`);
  return { tight: new RegExp(tight, 'y'), whole: new RegExp(`^(?:${tight})$`), loose: loose === null ? null : new RegExp(loose, 'y'), anyGap: gaps === 'any', letters: plain.length, digits: /[0-9]/.test(plain),
    first: (STANDS_FOR[plain[0]!] ?? plain[0]!) + (hidden && VOWELS.includes(plain[0]!) ? '*#' : '') };
}
/** By the first character: at each place of a name only few can begin. */
function byFirst(all: readonly Pattern[]): ReadonlyMap<string, readonly Pattern[]> {
  const map = new Map<string, Pattern[]>();
  for (const p of all) for (const c of new Set(p.first)) map.set(c, [...map.get(c) ?? [], p]);
  return map;
}

const EVERYWHERE = byFirst(words(turn(ANYWHERE)).map(w => pattern(w, 'any', true)));
const ALONE = byFirst(words(turn(WORD)).map(w => pattern(w, w.endsWith('-') ? 'any' : 'each', true, !/[s=]$/.test(w))));
const INNOCENT = words(turn(FINE)).map(w => new RegExp([...w.matchAll(/(.)\1*/g)].map(m => group(STANDS_FOR[m[1]!] ?? m[1]!) + `{${m[0].length}}`).join(' ?'), 'y'));
const BESIDE = new RegExp(`^(?:x{2,}|${[...words(NEIGHBOURS), ...words(turn(RUDE_NEIGHBOURS))].join('|')})+$`);
/** Goes with a word that was found, so that no stump of it is left. */
const ENDINGS = /^(?:e?rs?|e?rz|ing?s?|ed|e?s|z|y|ty|te[rd]|e|en|ion|ing|o|a|as|os)$/;
/** The number codes of neo-Nazis. */
const CODES = /(?<![0-9])14 ?88(?![0-9])/g;

// ── Where a word begins and ends ───────────────────────────────────────────────

const isLetter = (k: Kind | undefined): boolean => k === 'l' || k === 'u';

/** Whether a word begins at `p`, as far as the signs tell. `sign`: the character there is a digit or sign that stands for a letter. */
function beginsAt(f: Folded, p: number, sign: boolean): boolean {
  if (p <= 0) return true;
  const before = f.kind[p - 1]!, here = f.kind[p]!;
  if (before === 's' || before === 'o') return true;
  if (sign) return false;
  if (before === 'd') {
    // One digit between letters may stand for a letter itself. 2, 4 and 8 are rather words ("hot4...").
    return here === 'u' || !isLetter(f.kind[p - 2]) || '24689'.includes(f.text[p - 1]!);
  }
  return here === 'u' && (before === 'l' || (f.kind[p + 1] === 'l' && f.kind[p - 2] === 'u'));
}

/** Whether a word ends before `p`. `sign`: its last character is a digit or sign that stands for a letter. */
function endsAt(f: Folded, p: number, sign: boolean): boolean {
  if (p >= f.text.length) return true;
  const next = f.kind[p]!, last = f.kind[p - 1]!;
  if (next === 's') return !('!|$@'.includes(f.text[p]!) && isLetter(f.kind[p + 1]) && f.kind[p + 1] === last);
  if (next === 'o') return true;
  if (sign) return false;
  if (next === 'd') {
    if (!isLetter(f.kind[p + 1]) || f.kind[p + 1] === 'u') return true;
    return f.text[p] === '2' || BESIDE.test(f.text.slice(p + 1, wordEnd(f, p + 1)));
  }
  return next === 'u' && (last === 'l' || f.kind[p + 1] === 'l');
}
function wordEnd(f: Folded, p: number): number {
  let e = p + 1;
  while (e < f.text.length && isLetter(f.kind[e]) && !endsAt(f, e, false)) e++;
  return Math.min(e, f.text.length);
}
function wordStart(f: Folded, p: number): number {
  let s = p;
  while (s > 0 && !beginsAt(f, s, false)) s--;
  return s;
}

/** The frame some players put around their names: xXnameXx. */
const FRAME_BEFORE = /(?:^|[^a-z])x{2,}$/, FRAME_AFTER = /^x{2,}(?![a-z])/;

const isSign = (f: Folded, p: number): boolean => !isLetter(f.kind[p]);
function startsWell(f: Folded, p: number): boolean {
  return beginsAt(f, p, isSign(f, p)) || FRAME_BEFORE.test(f.text.slice(0, p)) || (!isSign(f, p) && BESIDE.test(f.text.slice(wordStart(f, p), p)));
}
function endsWell(f: Folded, p: number): boolean {
  return endsAt(f, p, isSign(f, p - 1)) || FRAME_AFTER.test(f.text.slice(p)) || (!isSign(f, p - 1) && isLetter(f.kind[p]) && BESIDE.test(f.text.slice(p, wordEnd(f, p))));
}

// ── Finding ────────────────────────────────────────────────────────────────────

interface Span { a: number; b: number }

/** (@ and $ are hardly ever anything else.) */
function lettersIn(f: Folded, a: number, b: number): number {
  let n = 0;
  for (let i = a; i < b; i++) if (isLetter(f.kind[i]) || f.text[i] === '@' || f.text[i] === '$') n++;
  return n;
}
function matchAt(re: RegExp, text: string, at: number): number {
  re.lastIndex = at;
  return re.test(text) ? re.lastIndex : -1;
}
/** Capitals inside a stretch that begin a new word, as in "PushIt". */
function humps(f: Folded, a: number, b: number): number {
  let n = 0;
  for (let i = a + 1; i < b; i++) if (f.kind[i] === 'u' && f.kind[i - 1] === 'l') n++;
  return n;
}
/** With the ending that belongs to it. */
function withEnding(f: Folded, b: number): number {
  if (!isLetter(f.kind[b]) || endsAt(f, b, false)) return b;
  const e = wordEnd(f, b);
  return ENDINGS.test(f.text.slice(b, e)) ? e : b;
}
/** Single letters with gaps are one word only if no more of them stand beside it ("m a s s"). */
function wholeRow(f: Folded, a: number, b: number): boolean {
  const lone = (i: number, step: number): boolean => {
    let p = i;
    while (f.kind[p] === 's') p += step;
    return isLetter(f.kind[p]) && (f.kind[p + step] === undefined || f.kind[p + step] === 's');
  };
  return !lone(a - 1, -1) && !lone(b, 1);
}

/** ("kshit" is at home in the middle of Indian names.) */
function innocentIn(f: Folded): Span[] {
  const fine: Span[] = [];
  for (const re of INNOCENT) {
    for (let a = 0; a < f.text.length; a++) {
      const b = matchAt(re, f.text, a);
      if (b > 0 && (startsWell(f, a) || f.text.startsWith('kshit', a))) fine.push({ a, b });
    }
  }
  return fine;
}

/** "Hayashi70": a number of several digits at the end is a number, unless digits stand for letters before it, too. */
function endsInNumber(f: Folded, a: number, b: number): boolean {
  let s = b, e = b;
  while (s > a && f.kind[s - 1] === 'd') s--;
  while (f.kind[e] === 'd') e++;
  return s < b && e - s > 1 && !f.kind.slice(a, s).includes('d');
}

function findBad(f: Folded): Span[] {
  const { text } = f, n = text.length;
  let found: Span[] = [];
  const gaps = f.kind.includes('s');
  const add = (a: number, b: number): void => { found.push({ a, b }); };
  for (let a = 0; a < n; a++) {
    if (f.kind[a] === 'o' || text[a] === ' ') continue;
    for (const p of EVERYWHERE.get(text[a]!) ?? []) {
      let b = matchAt(p.tight, text, a);
      if (b > 0 && lettersIn(f, a, b) > 0 && !endsInNumber(f, a, b) && (humps(f, a, b) !== 1 || startsWell(f, a))) { add(a, b); continue; }
      if (!gaps) continue;
      b = matchAt(p.loose!, text, a);
      if (b > 0 && lettersIn(f, a, b) > 1 && startsWell(f, a) && endsWell(f, b)) add(a, b);
    }
    for (const p of ALONE.get(text[a]!) ?? []) {
      let b = matchAt(p.tight, text, a);
      // (A sign at the end may be no letter at all: then the word is shorter.)
      for (; b > a; b--) {
        if (p.whole.test(text.slice(a, b)) && (p.digits || (!endsInNumber(f, a, b) && lettersIn(f, a, b) * 2 >= Math.min(p.letters, b - a))) && startsWell(f, a) && endsWell(f, b)) break;
      }
      if (b > a) { add(a, b); continue; }
      if (!gaps || p.loose === null) continue;
      b = matchAt(p.loose, text, a);
      if (b > 0 && lettersIn(f, a, b) * 2 >= p.letters && startsWell(f, a) && endsWell(f, b) && (p.anyGap || wholeRow(f, a, b))) add(a, b);
    }
  }
  if (found.length > 0) {
    const fine = innocentIn(f);
    found = found.filter(s => !fine.some(g => g.a <= s.a && s.b <= g.b)).map(s => ({ a: s.a, b: withEnding(f, s.b) }));
  }
  for (const m of text.matchAll(CODES)) found.push({ a: m.index, b: m.index + m[0].length });
  found.sort((x, y) => x.a - y.a || y.b - x.b);
  const merged: Span[] = [];
  for (const s of found) {
    const last = merged.at(-1);
    if (last && s.a < last.b) last.b = Math.max(last.b, s.b);
    else merged.push({ ...s });
  }
  return merged;
}

// ── Replacing ──────────────────────────────────────────────────────────────────

/** A number that depends on every character of the name. */
function seedOf(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return (h ^ (h >>> 15)) >>> 0;
}

/** In the style of what stood there: all small, all capitals, or with a capital in front. */
function styled(word: string, kinds: readonly Kind[]): string {
  const small = kinds.filter(k => k === 'l').length, big = kinds.filter(k => k === 'u').length;
  return big === 0 && small > 0 ? word.toLowerCase() : small === 0 && big > 1 ? word.toUpperCase() : word;
}

const ROUNDS = 6;
function replaceAll(name: string): string {
  const seed = seedOf(name);
  let now = name;
  for (let round = 0, pick = seed; round < ROUNDS; round++) {
    const f = fold(now), bad = findBad(f);
    if (bad.length === 0) return now;
    // From the back, so that the places in front stay right.
    for (const s of bad.reverse()) {
      const from = f.from[s.a]!, to = f.to[s.b - 1]!, room = NAME_MAX - (now.length - (to - from));
      const fit = CUTE_WORDS.filter(w => w.length <= room);
      if (fit.length === 0) return CUTE_WORDS[seed % CUTE_WORDS.length]!;
      now = now.slice(0, from) + styled(fit[pick % fit.length]!, f.kind.slice(s.a, s.b)) + now.slice(to);
      pick = (Math.imul(pick, 31) + 7) >>> 0;
    }
  }
  // What is left over keeps making new ones: then a whole new name.
  return CUTE_WORDS[seed % CUTE_WORDS.length]!;
}

// The names of a room are looked at again with every message of the host.
const known = new Map<string, string>();
const KNOWN_MAX = 200;

/** A name, already without what cannot be seen and at most NAME_MAX long, with cute words in the place of offensive ones. */
export function niceName(name: string): string {
  const before = known.get(name);
  if (before !== undefined) return before;
  const nice = replaceAll(name);
  if (known.size >= KNOWN_MAX) known.delete(known.keys().next().value!);
  known.set(name, nice);
  return nice;
}
