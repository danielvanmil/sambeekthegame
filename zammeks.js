// Checks whether a chat message is written in Sambèks, and suggests a version when it is not.
// It works with a word list, so it only knows the words below. Add or correct pairs freely: 'standard word': 'Sambèks'.
'use strict';
const Zammeks = (() => {
  // Combinations come first, because 'heb je' becomes one word.
  const PHRASES = {
    'waar ben je': 'wor bende', 'waar zit je': 'wor zitte', 'hoe gaat het': 'hoe gí ’t', 'wat doe je': 'wa doede', 'tot straks': 'tot straks', 'tot ziens': 'houdoe', 'ben je': 'bende', 'heb je': 'hedde', 'kun je': 'kunde', 'kan je': 'kunde', 'ga je': 'gaode', 'wil je': 'wilde', 'weet je': 'witte', 'zie je': 'ziede', 'doe je': 'doede', 'moet je': 'motte', 'loop je': 'lôpte', 'kom je': 'komde', 'jij bent': 'gij zijt', 'je bent': 'ge zijt', 'jij hebt': 'gij het', 'je hebt': 'ge het', 'naar huis': 'nor huus', 'een beetje': '’n bietje', 'de toren': 'den toren', 'de duivel': 'den duvel', 'the tower': 'den toren', 'the devil': 'den duvel', 'vrolijk kerstfeest': 'zalig Kerstmis',
    'where are you': 'wor bende', 'how are you': 'hoe gí ’t', 'what are you doing': 'wa doede', 'merry christmas': 'zalig Kerstmis', 'come here': 'kom hier', 'thank you': 'bedankt', 'good job': 'goed gedaon', 'well done': 'goed gedaon', 'see you': 'houdoe', 'i am': 'ik ben', "i'm": 'ik ben', "let's go": 'lôpte mi', 'over here': 'hier'
  };
  const WORDS = {
    wat: 'wa', dat: 'da', huis: 'huus', niet: 'nie', niets: 'niks', jij: 'gij', je: 'ge', jou: 'ow', jouw: 'oew', jullie: 'gullie', mij: 'mijn', met: 'mi', naar: 'nor', door: 'dur', daar: 'daor', waar: 'wor', waarom: 'wurrum', het: '’t', een: '’n', geen: 'gin', nee: 'neeje', nog: 'nog', al: 'al', voor: 'vur', om: 'um', andere: 'aandere', ander: 'aander', samen: 'same', lopen: 'lôpe', loop: 'lôp', loopt: 'löpt', zoeken: 'zuke', zoek: 'zuuk', spelen: 'speule', speel: 'speul', praten: 'proate', kijken: 'kieke', kijk: 'kiek', wachten: 'wochte', wacht: 'wocht', even: 'efkes', gaan: 'gaon', gaat: 'gí', ga: 'gao', staan: 'staon', staat: 'stí', geven: 'geve', hebben: 'hebbe', heeft: 'hi', moeten: 'motte', moet: 'mot', weten: 'wete', komen: 'komme', maken: 'maoke', pakken: 'pakke', helpen: 'helpe', horen: 'heure', hoor: 'heur', zeggen: 'zegge', zegt: 'zeet', doen: 'doen', gedaan: 'gedaon', krijgen: 'krijge', worden: 'worde', oud: 'aauw', oude: 'aauwe', koud: 'kaauw', klein: 'klèn', kleine: 'klène', heel: 'hil', hele: 'hille', nieuw: 'nij', nieuwe: 'nije', moe: 'muug', snel: 'rap', bijna: 'bekant', veel: 'veul', weer: 'wir', meer: 'mir', eerst: 'irst', eerste: 'irste', laatste: 'leste', straat: 'straot', straten: 'straote', water: 'water', dorp: 'durp', toren: 'toren', duivel: 'duvel', klok: 'klok', klokje: 'klökske', fiets: 'fiets', fietsen: 'fietse', kruis: 'kruus', vrienden: 'vriende', mensen: 'minse', jongen: 'jong', meisje: 'mèdje', kinderen: 'kiender', avond: 'aovend', nacht: 'nacht', maas: 'Maos', sambeek: 'Sambèk', oliebollen: 'oliebolle', terug: 'truug', verder: 'wijer', dit: 'dit', deze: 'dees', nu: 'now', ook: 'ok', boven: 'bove', onder: 'onder', tussen: 'tusse', achter: 'achter', leuk: 'schôn', mooi: 'schôn', lekker: 'lekker', dag: 'houdoe', doei: 'houdoe', hallo: 'hoi',
    hello: 'hoi', hi: 'hoi', hey: 'hé', bye: 'houdoe', the: 'de', you: 'gij', your: 'oew', me: 'mijn', my: 'mijn', we: 'wij', is: 'is', are: 'zijt', and: 'en', what: 'wa', where: 'wor', why: 'wurrum', who: 'wie', how: 'hoe', yes: 'jao', no: 'neeje', not: 'nie', here: 'hier', there: 'daor', come: 'kom', go: 'gao', going: 'gaon', wait: 'wocht', look: 'kiek', bell: 'klökske', devil: 'duvel', tower: 'toren', bike: 'fiets', village: 'durp', church: 'kerk', tree: 'boom', street: 'straot', with: 'mi', for: 'vur', from: 'van', to: 'nor', thanks: 'bedankt', thx: 'bedankt', please: 'asteblieft', good: 'goed', nice: 'schôn', cool: 'schôn', cold: 'kaauw', help: 'help', have: 'heb', this: 'dit', that: 'da', now: 'now', again: 'wir', together: 'same', play: 'speule', walk: 'lôpe', run: 'hard lôpe', find: 'zuke', friend: 'vriend', friends: 'vriende', i: 'ik', at: 'bij', on: 'op', it: '’t', can: 'kan', want: 'wil', okay: 'goed'
  };
  // 'hi' and 'me' mean something in Sambèks too ('hi' = heeft), so they only count when they are the whole message or its start.
  const START_ONLY = new Set(['hi', 'dag']), URL = /https?:\/\/\S+/gi;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase(), cased = (from, to) => /^\p{Lu}/u.test(from) ? to.replace(/\p{L}/u, c => c.toUpperCase()) : to;
  const phrase = new RegExp('(?<![\\p{L}’\'])(' + Object.keys(PHRASES).sort((a, b) => b.length - a.length).join('|') + ')(?![\\p{L}’\'])', 'giu');
  // Returns { ok, better, words }: 'words' are the ones that gave it away.
  function check(text) {
    const links = [], words = [], own = Object.prototype.hasOwnProperty; let first = true;
    let s = text.replace(URL, u => { links.push(u); return '\u0001'; }).replace(/'/g, '’');
    const keep = []; const hold = t => { keep.push(t); return '\u0002'; }; // finished parts are set aside, so they are not translated twice
    s = s.replace(phrase, m => { const to = PHRASES[m.toLowerCase().replace(/’/g, "'")]; if (!to) return m; if (!same(m, to)) words.push(m); return hold(cased(m, to)); });
    s = s.replace(/[\p{L}’]+|\u0002/gu, m => { const start = first; first = false; if (m === '\u0002') return m; const k = m.toLowerCase(); if (!own.call(WORDS, k) || (START_ONLY.has(k) && !start)) return m; const to = WORDS[k]; if (same(to, k)) return m; words.push(m); return cased(m, to); });
    s = s.replace(/\u0002/g, () => keep.shift()).replace(/\u0001/g, () => links.shift());
    return { ok: !words.length, better: s, words: [...new Set(words)] };
  }
  return { check };
})();
