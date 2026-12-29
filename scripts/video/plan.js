// When everything happens, in seconds. The voice leads: the pictures wait for its words. The music is
// at 130 beats a minute, and each part of the film starts on one of its bars. Also tells which small
// sounds go where, so that the picture and the sound come from one place.
// The track in bars: from which bar, and how many. Its calm part, the full band with the name, and its own ending.
export const MUSIC = { first: .102, bars: [[26, 6], [32, 8], [8, 8], [40, 8], [48, 3]], music: -8, duck: 8, gain: 3.2 };
export const BAR = 240 / 130, bar = n => n * BAR, LENGTH = 60;
// Where the voice starts each line: a bar of the music, and a little after it.
export const LINES = { done: bar(0) + .22, you: bar(4) + .05, meet: bar(6) + .35, setup: bar(9) + .15, check: bar(13) + .2, login: bar(18) + .15, buy: bar(21) + .15, trio: bar(23) + .15, end: bar(27) + .3 };

export function plan(lines) {
  const say = (key, word, nth = 0) => { const l = lines.find(x => x.key === key), hit = l.words.filter(w => w[0].toLowerCase() === word.toLowerCase())[nth]; if (!hit) throw new Error(`"${word}" is not in the line "${key}"`); return LINES[key] + hit[1]; };
  const t = {
    // it says that it is done
    chat: say('done', 'and') - .1, reply: say('done', 'says') - .1, order: say('done', 'But'), nan: say('done', 'opened') + .1,
    // you test it yourself
    you: LINES.you, try1: bar(4.75), try2: bar(5.125), gather: bar(5.5),
    // meet
    meet: bar(6), name: say('meet', 'OpenBrowsable') - .08, gives: say('meet', 'It') - .1, chrome: say('meet', 'the') - .05,
    // set up
    setup: bar(9), two: say('setup', 'two') - .1, add: say('setup', 'Add') - .15, addClick: say('setup', 'Chrome') + .3, message: say('setup', 'then') + .1, paste: say('setup', 'paste') + .12, send: say('setup', 'agent') + .15, connected: bar(12.25),
    // it checks its own work
    check: bar(13), type: say('check', 'tries') - .5, apply: say('check', 'sees') - .05, wrong: say('check', 'total') - .1, code: say('check', 'So') - .1, minus: say('check', 'corrects'), plus: say('check', 'code', 1), again: say('check', 'and', 1) - .05, right: bar(17),
    // you log in
    login: bar(18), card: say('login', 'needs') - .2, password: say('login', 'hands') - .1, logIn: say('login', 'you') + .15, handed: say('login', 'done') + .1,
    // it asks
    buy: bar(21), ask: say('buy', 'it', 1) - .55, yes: bar(22.5),
    // side by side
    trio: bar(23), one: bar(23) + .1, two3: say('trio', 'Antigravity') - .3, three: say('trio', 'opencode') - .3, own: say('trio', 'Each') - .1,
    // the end
    end: bar(27), endName: LINES.end - .05, free: say('end', "It's") - .05, add2: say('end', 'Add') - .05, last: bar(30),
  };
  const keys = (from, to, n) => Array.from({ length: n }, (_, i) => [from + (to - from) * i / n, 'key', .5]);
  t.typed = t.type + .75;
  t.sounds = [
    [t.chat, 'whoosh', .5], [t.chat + .12, 'pop', .6], [t.reply, 'pop', .8], [t.order - .1, 'whoosh', .8], [t.nan, 'wrong', .8],
    [t.try1, 'click', 1], [t.try1 + .1, 'wrong', .7], [t.try2, 'click', 1], [t.try2 + .1, 'wrong', .7], [t.gather, 'rise', 1], [t.meet, 'boom', 1], [t.meet + .02, 'shine', .5],
    [t.gives, 'whoosh', .6], [t.setup - .15, 'whoosh', .6], [t.add, 'pop', .8], [t.addClick, 'click', 1], [t.addClick + .12, 'yes', .6], [t.message - .05, 'whoosh', .5], [t.paste, 'pop', .7], [t.send, 'click', 1], [t.connected, 'yes', .9],
    [t.check - .2, 'whoosh', 1], ...keys(t.type, t.typed, 6), [t.apply, 'click', .9], [t.apply + .12, 'wrong', .8], [t.wrong - .1, 'whoosh', .5], [t.code - .1, 'whoosh', .7], [t.minus, 'key', .9], [t.plus, 'key', .9], [t.again, 'whoosh', .7], [t.right, 'click', .7], [t.right + .1, 'yes', 1],
    [t.login - .15, 'whoosh', .8], [t.card, 'pop', .8], ...keys(t.password, t.logIn - .3, 9), [t.logIn, 'click', 1], [t.handed, 'click', 1], [t.handed + .1, 'yes', .6],
    [t.buy - .15, 'whoosh', .8], [t.ask, 'pop', 1], [t.yes, 'click', 1],
    [t.trio - .15, 'whoosh', .8], [t.one, 'pop', .6], [t.two3, 'pop', .6], [t.three, 'pop', .6], [t.end - .35, 'whoosh', 1], [t.end, 'boom', .7], [t.free, 'pop', .4], [t.add2, 'pop', .7], [t.last, 'shine', .8],
  ];
  return t;
}
