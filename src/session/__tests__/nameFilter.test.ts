// Offensive words in the names of strangers become cute ones; innocent names stay. The offensive ones here are turned by 13 letters, as in the filter.
import { describe, expect, it } from 'vitest';
import { CUTE_WORDS, niceName } from '../nameFilter';
import { cleanPublicName, isKnownLine, isNiceName } from '../publicRoom';
import { NAME_MAX, cleanName } from '../room';
import { dedupeName } from '../seating';

const turn = (s: string): string => s.replace(/[a-z]/gi, c => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)));
const list = (s: string): string[] => s.split('|').map(w => w.trim());
const CUTE = new Set(CUTE_WORDS.map(w => w.toLowerCase()));
const isCute = (s: string): boolean => CUTE.has(s.toLowerCase());

/** Numbers by chance, the same in every run. */
function dice(seed: number): (n: number) => number {
  let s = seed;
  return n => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
}

const F = turn('shpx'), S = turn('fuvg'), A = turn('nff'), N = turn('avttre');

describe('offensive words in names', () => {
  it('become a cute word, and the rest of the name stays', () => {
    for (const [name, rest] of [[`Big${turn('Qvpx')}99`, /^Big([A-Z][a-z]+)99$/], [`big${turn('qvpx')}`, /^big([a-z]+)$/], [`MC ${F.toUpperCase()} 7`, /^MC ([A-Z]+) 7$/],
      [`xX${A}Xx`, /^xX([a-z]+)Xx$/], [`Sir ${turn('Jnaxre')} II`, /^Sir ([A-Z][a-z]+) II$/], [`hot4${turn('frk')}`, /^hot4([a-z]+)$/], [`\u{1f600}${S}\u{1f600}`, /^\u{1f600}([a-z]+)\u{1f600}$/u]] as [string, RegExp][]) {
      const m = rest.exec(cleanPublicName(name));
      expect(m, `${name} > ${cleanPublicName(name)}`).not.toBeNull();
      expect(isCute(m![1]!)).toBe(true);
      expect(isNiceName(name)).toBe(false);
    }
  });

  it('leave no stump of themselves', () => {
    for (const w of list(turn('shpxre|shpxvat|fuvggl|ovgpurf|nffrf|avttref|jnaxre|jvpufre'))) expect(isCute(cleanPublicName(w)), turn(w)).toBe(true);
  });

  const [f, u, c, k] = [...F] as [string, string, string, string];
  const tricks: Record<string, string[]> = {
    'digits and signs for letters': list(turn('fu1g|$u!g|5u17|o1gpu|a1tt3e|av66re|s4tt0g|n55|@ff|@$$|n55ubyr|q1px|p0px|c0ea|f3k|ju0er|u1gyre|e4c3')),
    'capitals anywhere': list(turn('SHPX|ShPX|ShPx|fUvG|PBPX')),
    'repeated letters': [f + u.repeat(6) + c + k, turn('ovvvvgpu'), turn('fuuuvvvggg'), turn('nffffff')],
    'gaps and signs between letters': [[...F].join(' '), [...F].join('.'), [...F].join('-'), [...F].join('_'), [...F].join('\u{1f346}'), `${f}${u} ${c}${k}`, [...A].join(' '), [...A].join('.'), `${turn('qv')} ${turn('px')}`, `${turn('Xvyy')} ${turn('lbhefrys')}`],
    'hidden vowels': [`${f}*${c}${k}`, `${f}**${k}`, `${f}_${c}${k}`, `${turn('fu')}*${turn('g')}`],
    'accents and styles': [`${f}\u00f9\u00e7${k}`, ...[0xff41, 0x1d4ea, 0x24d0].map(base => [...F].map(l => String.fromCodePoint(base + l.charCodeAt(0) - 97)).join('')),
      ...[0x1f170, 0x1f1e6].map(base => [...F].map(l => String.fromCodePoint(base + l.charCodeAt(0) - 97)).join(''))],
    'look-alike letters': [`${f}\u0443\u0441\u043a`, `${f}${u}\u0441${k}`, `${f}\u057d${c}${k}`, turn('f') + 'h\u0456t', `\u0455\u04bb\u0456\u0442`, turn('f') + `I${turn('hg')}`],
    'neighbours without a space': list(turn('ovtnff|zlnff|qvpxybire|ovtpbpx|fhpxzlqvpx|PhzYbeq|OvtPbpx|phzybeq')),
    'number codes': ['1488', 'Bob1488', '14/88', '14-88', 'x 14 88'],
    'hate and threats': list(turn('Anmv|a4mv|UrvyUvgyre|Fvrt Urvy|xvyylbhefrys|xlf|XXX|x.x.x|snttbg|ergneq|genaal|puvax|xvxr')),
    'other languages': list(turn('chgn|zvreqn|chgnva|zreqn|pnmmb|pnenyub|Nefpuybpu|fpurv\u00dfr|phyb|sbqn')),
  };
  for (const [what, names] of Object.entries(tricks)) {
    it(`are found with ${what}`, () => { expect(names.filter(n => isNiceName(n))).toEqual([]); });
  }
});

describe('innocent names', () => {
  it('stay, also when they contain an offensive word', () => {
    const names = list(`Scunthorpe|Essex|Sussex|Middlesex|Cassandra|Dickens|Dickinson|Dickson|Hancock|Hitchcock|Babcock|Peacock|Woodcock|Cocktail|Cockpit|Cockney|Cockatoo|Shiitake|Shitake|Penistone|Assassin|Assam|
      Assist|Assembly|Class|Glass|Grass|Bass|Brass|Compass|Embassy|Passenger|Massive|Jazz|Analyst|Analog|Canal|Banal|Annals|Grape|Drape|Scraper|Rapper|Rapid|Therapist|Titan|Titanic|Title|Document|Cucumber|Circumstance|
      Cumberland|Cumbria|Nigeria|Niger|Niggle|Snigger|Raccoon|Tycoon|Cocoon|Matsushita|Yamashita|Harshit|Kshitij|Ishita|Ashit|Yoshitaka|Kumar|Spice|Despicable|Pakistan|Japan|Japanese|Nazir|Nazim|Ashkenazi|Montana|Fukuoka|
      Fukushima|Phuket|Phuc|Shuttle|Button|Butthead|Damn|Hell Yeah|Crap Shoot|Ivanhoe|Tahoe|Swank|Twatt Orkney|Pussycat|Moby Dick|Dick Tracy|Badass|Push It|PushIt|Bash It|CashIt|Sextant|Sexton|Sextet|Homer|Homemade|
      Retardant|Whittier|Whittler|Shilton|Bonner|Organism|Pianist|Happiness|Tiffany|Manuscript|Cl4ssic|T1tan|B4ss Player|Gr4ss|T17|Unit 5|A 55|Hayashi70|Chin94|Bob88|Anna69|Born 1988|20 14 8|M A S S|G.R.A.S.S|Flag \u{1f1fa}\u{1f1f8}Hit|
      (Untersee)|Fan|Gay|Trans Am|Jew|Player 482|Seat 3|Host|Somebody|Guest 2`);
    expect(names.length).toBeGreaterThan(100);
    expect(names.filter(n => !isNiceName(n)).map(n => `${n} > ${cleanPublicName(n)}`)).toEqual([]);
  });

  it('of other scripts and with emoji stay', () => {
    const names = list('Сергей|Анна|Наташа|Тарас|Костя|Ростислав|Юлия|Αλέξανδρος|Νίκος|Ελένη|Γιώργος|Κώστας|さくら|ゆうき|タケシ|田中太郎|محمد|فاطمة|עברית|김민준|Zoë|François|Jürgen|Øystein|Łukasz|Großmann|Đặng|Nguyễn|\u{1f600}\u{1f680}|Ann \u{1f308}|\u{1f1e9}\u{1f1ea} Kevin|♥ Mia ♥|★彡 Leo|ヽ(•‿•)ノ|<3 Rust|$$$|!!!|100%');
    expect(names.filter(n => cleanPublicName(n) !== n).map(n => `${n} > ${cleanPublicName(n)}`)).toEqual([]);
  });

  it('are all the cute words, alone and beside each other, in every style', () => {
    expect(CUTE_WORDS.length).toBeGreaterThanOrEqual(40);
    const bad: string[] = [];
    for (const a of CUTE_WORDS) {
      expect(a).toMatch(/^[A-Z][a-z]{2,8}$/);
      for (const b of CUTE_WORDS) for (const s of [a + b, (a + b).toLowerCase(), (a + b).toUpperCase(), `${a} ${b}`]) if (s.length <= NAME_MAX && niceName(s) !== s) bad.push(s);
    }
    expect(bad).toEqual([]);
  });
});

describe('a name that was cleaned', () => {
  // Made of pieces that are bad, nearly bad, or odd, so that replacing one may make another.
  const PIECES = [F, S, A, N, ...list(turn('qvpx|gvg|frk|phz|enc|puvax|xxx|1488|phag|Fu|vg|s|h|p|x|a1|t|re')), ' ', ' ', '.', '*', '_', '1', '4', '88', 'x', 'Xx', 'B', 'gr', 'The', 'man', 'Bunny', 'Ann', '\u0301', '\u0301\u0301',
    '\u200b', '\ud83d', '\ude00', '\u{1f600}', '\u0443', '\u00df', '(', ')', '\u4e2d', '\u0000', '\u0085'];
  const made = (n: number, seed: number): string[] => {
    const roll = dice(seed);
    return Array.from({ length: n }, () => Array.from({ length: 1 + roll(7) }, () => PIECES[roll(PIECES.length)]!).join(''));
  };

  it('stays as it is, is never too long, and never empty if there was something to see', () => {
    for (const raw of made(6000, 7)) {
      const once = cleanPublicName(raw);
      expect(cleanPublicName(once), JSON.stringify(raw)).toBe(once);
      expect(once.length).toBeLessThanOrEqual(NAME_MAX);
      expect(cleanName(once)).toBe(once);
      if (/[a-z]/i.test(raw)) expect(once).not.toBe('');
      expect(isNiceName(once)).toBe(true);
    }
  }, 30_000);

  it('is the same on every page, whatever that page has seen before', () => {
    const names = made(1500, 99), first = names.map(n => cleanPublicName(n));
    expect([...names].reverse().map(n => cleanPublicName(n)).reverse()).toEqual(first);
    // Written down once: another browser must come to the same words.
    expect([F, `Big${turn('Qvpx')}99`, turn('Anmv')].map(n => cleanPublicName(n))).toMatchInlineSnapshot(`
      [
        "sunshine",
        "BigFawn99",
        "Marmot",
      ]
    `);
  }, 30_000);

  it('gets a number when two are the same, and the line of the log about it still counts', () => {
    const a = cleanPublicName(F), b = dedupeName(cleanPublicName(F), [a]);
    expect(b).toBe(`${a} 2`);
    expect(cleanPublicName(b)).toBe(b);
    expect(isKnownLine(`${b} is back.`, [a, b])).toBe(true);
  });

  it('leaves names in rooms with a code alone', () => { expect(cleanName(F)).toBe(F); });
});
