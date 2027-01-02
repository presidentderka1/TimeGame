// The prologue: Tuesday, the day before the flight. Same clockwork as Thursday, mostly in English.
// ⚠️ SPOILERS for the prologue.
const HOME = 'home', CAFE = 'cafe';
const h = (hh, mm = 0) => hh * 60 + mm;
const L = (who, text, o = {}) => ({ who, text, ...o });

export const FACTS = {
  code: ['🔑', 'BASTIDE-1284', "The booking code for the room over the arcades. Camille's cousin needs it BEFORE noon."],
  room_lost: ['🏠', 'The room with the view', "Camille's cousin messaged three times this morning. At noon she gave the room to a couple from Bordeaux."],
  market: ['🧺', 'Thursday is market day', "Aunt Sylvie: in Monpazier the market is on Thursday morning. In a village, everything gets said out loud on the square. Listen."],
  gift_tip: ['🎁', 'Never empty-handed', "Aunt Sylvie: if someone in France invites you to their home, you bring something. Always."],
  adapter_tip: ['🔌', 'The adapter', "European power adapter. Kitchen counter. Hannah has now mentioned it several times."]
};

const agendas = {
  hannah: [
    { at: h(9), to: [HOME, 640, 430], act: 'On her second coffee' },
    { at: h(10, 40), to: [HOME, 560, 560], act: 'Inspecting your suitcase' },
    { at: h(13), to: [HOME, 640, 430], act: 'Working at the dining table' }
  ],
  sylvie: [
    { at: h(9), to: [HOME, 725, 452, -1], act: 'Questioning Hannah', meet: 'p_keys', until: h(9, 55) },
    { at: h(9, 45), to: [HOME, 900, 478, -1], act: 'Checking the road to the airport, again' },
    { at: h(13, 30), off: [HOME, 1040, 500], act: 'Out filling the tank' },
    { at: h(17), to: [HOME, 800, 480, -1], act: 'Ready to leave. It is tomorrow.' }
  ],
  sam: [
    { at: h(9), to: [CAFE, 850, 480], act: 'Taking Camille her coffee', meet: 'p_lesson', until: h(12) }, // they start when you walk in
    { at: h(9, 32), to: [CAFE, 705, 412], act: 'Practising one word of French' }
  ],
  camille: [
    { at: h(9), to: [CAFE, 910, 505, -1], act: 'Waiting for you by the window' },
    { at: h(14), off: [CAFE, 470, 585], act: 'Gone to work', if: (v) => v.f.room_saved }
  ]
};

const encounters = [
  { id: 'p_keys', title: 'Aunt Sylvie & Hannah', scene: HOME, who: ['sylvie', 'hannah'], from: h(9, 31), to: h(10, 30), lines: [
    L('sylvie', "Hannah, {il|elle} a fini sa valise ?", { g: [['a fini', 'has finished'], ['valise', 'suitcase']] }),
    L('hannah', "The suitcase is packed. I checked. I'm as shocked as you are."),
    L('sylvie', "Et l'adaptateur ? En France, les prises ne sont pas les mêmes.", { g: [['les prises', 'the sockets / outlets'], ['les mêmes', 'the same']] }),
    L('hannah', "On the kitchen counter. {He|She}'ll forget it. {He|She} always forgets one thing.", { learn: 'adapter_tip' }),
    L('sylvie', "Demain, on part à cinq heures. Cinq heures pile !", { g: [['on part', "we're leaving"], ['pile', 'on the dot']], cue: ['cinq heures pile', 'cinq heures plus tard', 'cinq heures et quart'] })
  ] },
  { id: 'p_lesson', title: 'Sam & Camille', scene: CAFE, who: ['sam', 'camille'], from: h(9, 31), to: h(12), if: (v) => v.f.at_cafe, lines: [
    L('sam', "One café crème. Or, as we say in France: « s'il vous plaît »!"),
    L('camille', "Non, Sam ! « S'il vous plaît », c'est pour demander. Pour servir, on dit « voilà ».", { g: [['pour demander', 'for asking'], ['pour servir', 'for serving'], ['voilà', "here you are"]], cue: ["c'est pour demander", "c'est pour dormir", "c'est pour répondre"] }),
    L('sam', "So for three years I've been saying “please” to people who already paid."),
    L('camille', "Et avec moi, tu peux dire « tu » ! On se connaît bien, maintenant.", { g: [['dire « tu »', 'use « tu »', 'tu = friends, family, children. vous = everyone else, until somebody suggests otherwise.'], ['on se connaît bien', 'we know each other well']] }),
    L('sam', "Two what?")
  ] },
  { id: 'p_phone', title: "Camille's phone", scene: CAFE, who: ['camille'], from: h(12, 8), to: h(13, 30), if: (v) => !v.f.room_saved, lines: [
    L('camille', "Tiens, j'ai trois messages de ma cousine.", { g: [["tiens", 'oh, look']] }),
    L('camille', "« J'ai besoin du code avant midi : BASTIDE-1284. Sinon, je donne la chambre à quelqu'un d'autre. »", { learn: 'code', g: [["j'ai besoin du code", 'I need the code'], ['avant midi', 'before noon'], ['sinon', 'otherwise'], ["quelqu'un d'autre", 'somebody else']], cue: ['avant midi', 'après midi', 'à minuit'] }),
    L('camille', "Avant midi… Mais il est midi dix ! C'est trop tard. Elle a donné ta chambre à un couple de Bordeaux.", { learn: 'room_lost', g: [['trop tard', 'too late'], ['ta chambre', 'your room']] })
  ], after: (v) => { v.f.room_lost = true; } },
  { id: 'p_soir', title: 'Aunt Sylvie & Hannah', scene: HOME, who: ['sylvie', 'hannah'], from: h(19, 32), to: h(21), if: (v) => v.f.room_saved, lines: [
    L('sylvie', "Alors, tout est prêt pour demain ?", { g: [['tout est prêt', 'is everything ready']] }),
    L('hannah', "Passport, suitcase, room with a view. And the adapter is still on the counter."),
    L('sylvie', "Tu le prendras demain matin. N'oublie pas !", { g: [["n'oublie pas", "don't forget"]] })
  ] }
];

// The first time, you listen before you talk: nobody in these scenes can be interrupted until you have heard them out
export const LISTEN_FIRST = { sylvie: 'p_keys', hannah: 'p_keys', sam: 'p_lesson', camille: 'p_lesson' };

const effects = {
  at_cafe: (v) => { v.f.at_cafe = true; }, // you have just walked in
  chat: (v) => { v.f.chatted = true; },
  send_code: (v) => { v.f.code_given = true; },
  saved: (v) => { v.f.room_saved = true; }
};

export const TUESDAY = { id: 'tuesday', start: h(9, 30), end: h(22, 30), items: {}, agendas, encounters, clock: [], effects };

// ---------- Talking ----------
// check: a comprehension question asked before the text is shown. Its answer feeds src/full/level.js.
const didnt = "Honestly? I didn't catch that.";
const people = {
  hannah: (v, k, x) => {
    if (v.f.room_saved && v.t > h(17)) return { mood: 'warm', open: "You look like you've had a longer day than the rest of us.", topics: [
      { id: 'ha_long', say: "You have no idea.", reply: "Go to bed. Aunt Sylvie doesn't wait. And the adapter! Counter!", learn: 'adapter_tip', cost: 2 },
      { id: 'ha_long2', say: "I'll take the adapter in the morning.", reply: "Said everyone who ever left an adapter on a counter. Goodnight, {PLAYER}.", learn: 'adapter_tip', cost: 2 }] };
    return { mood: 'amused', open: "You caught that mug before I'd even dropped it. You do know that's creepy, right?", topics: [
      { id: 'ha_mug', say: "Good reflexes, that's all.", reply: "You dropped your own birthday cake. Twice. But sure. Reflexes.", cost: 2 },
      { id: 'ha_forget', say: "Am I forgetting anything for France?", reply: "The adapter, on the counter. I'm charging my tablet with it, to check that it works. Take it tonight.", learn: 'adapter_tip', cost: 2 },
      { id: 'ha_day', say: "What's the plan for today?", reply: "Say good morning to Aunt Sylvie, in French or she'll pretend you're not there. Then Camille's expecting you at The Corner Roast, just down the street.", cost: 2 }] };
  },
  sylvie: (v, k, x) => {
    if (v.f.room_saved && v.t > h(17)) return { mood: 'warm', open: "Va dormir ! Demain, on part à cinq heures.", g: [['va dormir', 'go to sleep']], topics: [] };
    const c = x.checks || {};
    if (!('sy1' in c)) return { mood: 'amused', open: "Ah, te voilà ! Aujourd'hui, avec moi, tu parles seulement français. D'accord ?", g: [['te voilà', 'there you are'], ['seulement', 'only']],
      check: { id: 'sy1', d: 1.2, q: 'What does Aunt Sylvie want?', ok: 'She wants me to speak only French with her today.', no: ["She's only free to talk to me today.", 'She thinks I only speak a little French.'], why: '« Seulement » = only. « Tu parles seulement français » = you speak only French.' } };
    if (!('sy2' in c)) return c.sy1 ? { mood: 'warm', open: "Demain, c'est moi qui t'emmène à l'aéroport. Il faut qu'on parte à cinq heures, sinon tu vas rater ton avion.", g: [["t'emmène", "am taking you (by car)", 'emmener for people, apporter for things'], ['il faut qu’on parte', 'we have to leave'], ['sinon', 'otherwise'], ['rater ton avion', 'miss your plane']],
      check: { id: 'sy2', d: 2.1, q: 'What happens at five?', ok: "We have to leave, or I'll miss my flight.", no: ['My flight takes off.', "She'll be waiting for me at the airport."], why: '« Il faut qu’on parte » = we have to leave. « Rater » = to miss, and also to mess up.' } }
      : { mood: 'warm', open: "Demain matin, à cinq heures, on va à l'aéroport. Avec ma voiture.", g: [['demain matin', 'tomorrow morning'], ['ma voiture', 'my car']],
        check: { id: 'sy2', d: 1.1, q: 'What happens at five?', ok: "She's driving me to the airport.", no: ['My flight takes off.', "I'm picking her up by car."], why: '« On va à l’aéroport » = we are going to the airport.' } };
    return { mood: 'warm', open: "Alors, {prêt|prête} ? Camille t'attend au café.", g: [["t'attend", 'is waiting for you']], topics: [
      { id: 'sy_merci', tier: 'best', say: "Merci de m'emmener demain. C'est vraiment gentil.", reply: "Oh, c'est normal ! Et écoute bien : là-bas, si on t'invite, n'arrive jamais les mains vides.", learn: 'gift_tip', g: [["c'est normal", "it's the least I can do", 'What the French say instead of "you\'re welcome" for a big favour'], ['les mains vides', 'empty-handed']], cost: 3 },
      { id: 'sy_marche', say: "Tu connais Monpazier ?", reply: "Bien sûr ! Le marché, c'est le jeudi matin. Va sur la place et écoute les gens. Dans un village, tout se dit à voix haute.", learn: 'market', g: [['à voix haute', 'out loud']], cost: 3 }] };
  },
  sam: (v) => ({ mood: 'warm', open: v.f.room_saved ? "Camille's still telling me about it. “{He|She} just KNEW, Sam.”" : "Hey, {PLAYER}! Last coffee before France. Double espresso, on the house. Consider it a bribe for a postcard.", topics: v.f.room_saved ? [] : [
    { id: 'sam_card', say: "Deal. One postcard from Monpazier.", reply: "Write it in French. I'll get Camille to tell me what it says. She's {the one by|over by} the window.".replace('{the one by|over by}', 'over by'), cost: 2 },
    { id: 'sam_learn', say: "How's your French coming along?", reply: "Fluent. I know a word.", cost: 2 }] }),
  camille: (v, k, x) => {
    if (v.f.room_saved) return { mood: 'warm', open: "Ta chambre est confirmée. Je ne comprends toujours pas comment, mais elle est confirmée !", g: [['toujours pas', 'still not']], topics: [] };
    if (v.f.code_given) return secret(v);
    const early = v.t < h(12);
    const code = early && k.has('code') && { id: 'send_code', tier: 'best', say: "Camille, écris vite à ta cousine ! Le code, c'est BASTIDE-1284.", mood: 'surprised', reply: "Ma cousine ? Le code ? Mais… elle vient juste de me le demander ! Comment tu le sais ?", fx: 'send_code', g: [['écris vite', 'write quickly'], ['elle vient juste de', 'she has only just', 'venir de + infinitive: something that happened a moment ago']], cost: 2, then: true };
    if (!early) return { mood: 'guarded', open: v.f.room_lost ? "Je suis désolée… La chambre était parfaite. Si seulement j'avais regardé mon téléphone avant midi !" : "Attends une seconde, mon téléphone vibre.", g: [['si seulement', 'if only'], ["j'avais regardé", 'I had looked at']], topics: v.f.room_lost ? [{ id: 'ca_attends', say: "Attends une minute. Je reviens.", reply: "Tu vas où ? Il est trop tard, tu sais…", cost: 1, end: true, watch: true }] : [] };
    const c = x.checks || {};
    if (code && v.f.chatted) return { mood: 'amused', open: "Et là, ma cousine me dit… Quoi ? Pourquoi tu me regardes comme ça ?", g: [['pourquoi', 'why'], ['comme ça', 'like that']], topics: [code] };
    if (code) return { mood: 'warm', open: "Salut {PLAYER} ! C'est demain, le grand départ ! … Ça va ? Tu as couru ?", g: [['tu as couru', 'did you run?']], topics: [code] };
    if (!('ca1' in c)) return { mood: 'warm', open: "Salut {PLAYER} ! C'est demain, le grand départ ! Ma cousine te garde une chambre avec vue sur la place, mais il faut la confirmer aujourd'hui.", g: [['te garde', 'is keeping for you'], ['vue sur la place', 'a view of the square'], ['il faut la confirmer', 'it has to be confirmed']],
      check: { id: 'ca1', d: 1.9, q: "So where do things stand with the room?", ok: "It's being held for me, but it still has to be confirmed today.", no: ["It's confirmed. Her cousin did it today.", "It's mine, but without the view of the square."], why: '« Il faut la confirmer » = it has to be confirmed. « La » stands for « la chambre ».' } };
    if (!('ca2' in c)) return c.ca1 ? { mood: 'amused', open: "Tu verras, là-bas, les gens ont l'air de ne rien dire, mais ils n'en pensent pas moins !", g: [["ont l'air de", 'seem to'], ["n'en pensent pas moins", 'have their own opinion all the same', 'Literally: "do not think any less of it"']],
      check: { id: 'ca2', d: 2.9, q: 'What is she warning me about?', ok: "People there stay quiet, but they have plenty of opinions.", no: ["People there don't talk, because they don't care.", 'People there think less of you if you stay quiet.'], why: '« N’en penser pas moins » = to keep your opinion to yourself, while very much having one.' } }
      : { mood: 'amused', open: "Les gens du village sont gentils, mais ils parlent vite !", g: [['gentils', 'kind'], ['vite', 'fast']],
        check: { id: 'ca2', d: 1.3, q: 'What is she warning me about?', ok: 'The people are kind, but they speak fast.', no: ['The people are kind, if you speak fast.', 'The people are kind, but there are very few of them.'], why: '« Vite » = fast, quickly.' } };
    return { mood: 'warm', open: "Alors, raconte ! Qu'est-ce que tu veux faire, à Monpazier ?", g: [['raconte', 'tell me everything']], topics: [
      { id: 'chat', free: true, tier: 'best', say: "J'ai surtout envie de parler avec les gens.", reply: "Ça, c'est une bonne idée ! Moi, la première fois…", g: [["j'ai envie de", 'I feel like / I want to']], fx: 'chat', until: h(12, 7), end: true },
      { id: 'chat', free: true, tier: 'good', say: "Je voudrais visiter les monuments historiques.", reply: "Les monuments ? Oui, mais le mieux, c'est les gens ! Moi, la première fois…", g: [['le mieux', 'the best part']], fx: 'chat', until: h(12, 7), end: true }] };
  }
};
const secret = () => ({ mood: 'surprised', open: "Non mais, sérieusement. Comment tu connaissais ce code ?", g: [['sérieusement', 'seriously']], topics: [
  { id: 'saved', tier: 'best', say: "Disons que j'ai de l'intuition.", why: '« Disons que… » (let\'s just say) is a light, natural way to answer without answering.', reply: "De l'intuition… Un jour, il faudra que tu m'expliques. Voilà, c'est envoyé : la chambre est à toi !", g: [['il faudra que tu m’expliques', "you'll have to explain it to me"], ["c'est envoyé", "it's sent"]], cost: 3, end: true, home: true },
  { id: 'saved', tier: 'good', say: "Je l'ai deviné.", why: 'Correct. « Disons que… » would sound more playful, and raise fewer questions.', reply: "Deviné ?! Tu es {un vrai sorcier|une vraie sorcière}. Voilà, c'est envoyé : la chambre est à toi !", g: [['deviné', 'guessed'], ["c'est envoyé", "it's sent"]], cost: 3, end: true, home: true }] });

export function talk(v, k, id, x = {}) {
  const t = people[id](v, k, x); const said = new Set(v.log.filter((a) => a.a === 'topic').map((a) => a.id));
  t.topics = (t.topics || []).filter((y) => y && !said.has(y.id)); return t;
}
export function hint(v, k) {
  if (v.f.room_saved) return "The room is safe. Go home and get some sleep.";
  if (!k.has('code')) return v.t < h(11) ? "Say hello to Aunt Sylvie, then go and meet Camille at The Corner Roast." : "Camille is at the café. Stay near her around noon.";
  return v.t >= h(12) ? "You know the code now. Nobody can use it after noon. Good thing it doesn't have to be after noon." : "It's before noon and you know the code. Tell Camille.";
}
export const epilogue = () => [];
