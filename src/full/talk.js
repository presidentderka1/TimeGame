// What people say when you walk up to them. ⚠️ SPOILERS.
// talk(v, k, npcId) -> { open, mood, g, topics: [{ id, say, reply, cost, learn, fx, mood, g, why, tier }] }
import { SHOPS, basket, perfect } from './shops.js';
import { encoreOk, invited, couldKnow } from './thursday.js';

import { whisper } from './concert.js';

const h = (hh, mm = 0) => hh * 60 + mm;
const time = (t) => { const m = Math.floor(t % 60); return `${Math.floor(t / 60)}h${m ? String(m).padStart(2, '0') : ''}`; };
const holds = (v, k) => k.has('capo_bench') || k.has('capo_sabine') || k.has('capo_lost') || k.has('song');


// Passing something on in your own words. Nobody tells you that you got it wrong: people simply act on what you said.
// In story mode they ask again instead. ok: the right one has no `ask`.
const relay = (x, options) => options.map((o) => (x?.mode === 'story' && o.ask ? { ...o, id: `${o.id}_q`, reply: o.ask, more: relay(x, options.filter((p) => p !== o)) } : o)).map((o) => ({ cost: 1, mood: o.more && o.ask && x?.mode === 'story' ? 'surprised' : 'neutral', ...o }));
const said = (v, id) => v.log.some((a) => a.a === 'topic' && a.id === id);
const when = (v, x) => relay(x, [
  { id: 'tip_15', say: "À quinze heures. Il n'y a que dix minutes de soleil.", reply: "C'est noté. J'y serai. Si tu as raison, je te dois une photo !" },
  v.t < h(12, 45) ? { id: 'tip_13', say: "À treize heures. Il n'y a que dix minutes de soleil.", reply: "C'est noté. J'y serai. Si tu as raison, je te dois une photo !", ask: "Treize heures ? Tu es {sûr|sûre} ? À cette heure-là, Claire mange au café." } : { id: 'tip_16', say: "À seize heures. Il n'y a que dix minutes de soleil.", reply: "C'est noté. J'y serai. Si tu as raison, je te dois une photo !", ask: "Seize heures ? Tu es {sûr|sûre} ? Le soleil est déjà bas, non ?" },
  { id: 'tip_17', say: "À cinq heures. Il n'y a que dix minutes de soleil.", reply: "C'est noté. J'y serai. Si tu as raison, je te dois une photo !", ask: "Cinq heures ? Tu es {sûr|sûre} ? Le pain est déjà au four, à cette heure-là." }
]);
const where = (v, x) => relay(x, [
  { id: 'tip_fournil', say: "Au fournil de Claire, rue Saint-Jacques.", reply: "D'accord. Et à quelle heure ?", more: when(v, x) },
  { id: 'tip_stand', say: "À l'étal de Claire, sur la place.", reply: "D'accord. Et à quelle heure ?", more: when(v, x), ask: "Sur la place ? L'après-midi, il n'y a plus de marché. Tu es {sûr|sûre} ?" },
  { id: 'tip_eglise', say: "À l'église, pendant les essais.", reply: "D'accord. Et à quelle heure ?", more: when(v, x), ask: "À l'église ? Il y fait tout noir ! Tu es {sûr|sûre} ?" }
]);

// Opens the stall: see shops.js
const stall = (v, id, reply) => SHOPS[id].open(v) && { id: `shop_${id}`, again: true, tier: 'best', say: "Je peux regarder ce qu'il y a ?", reply, cost: 1, end: true, shop: id };
const taste = (v, id, reply, g = []) => v.f.met && { id, again: true, say: "Et {E}, qu'est-ce qu'<elle|il> aime, en général ?", reply, learn: 'gout', g, cost: 2 };
// What Claire says depends on what you put on the table
const gift = (v) => { const b = basket(v); const has = (...x) => x.some((y) => b.includes(y));
  return perfect(v) ? "Un Cabécou sec, des noix, et ma tourte ! Il ne fallait pas ! Attends un peu que {E} voie ça…"
    : has('sec', 'frais', 'brebis') && has('seigle', 'campagne', 'baguette') ? "Du fromage et du pain ! Il ne fallait pas ! Je pose ça sur la table."
    : b.every((x) => ['cepes', 'girolles'].includes(x)) ? "Des champignons crus, à neuf heures du soir ! Il ne fallait pas… Lucas, sors la grande poêle !"
    : b.length === 1 && has('chocolatine') ? "Ma chocolatine de ce matin ? Il ne fallait… Enfin, c'est gentil. Vraiment."
    : "Il ne fallait pas ! Merci, c'est gentil. Je pose ça sur la table."; };

const people = {
  elodie: (v, k, x) => {
    if (v.npcs.elodie.scene === 'soiree_maison') return bench(v, k);
    if (v.f.concert) return evening(v, k);
    if (!v.f.met) return {
      mood: 'amused', open: "Oh, pardon ! J'ai failli renverser votre café. Je regardais les cèpes… Vous n'êtes pas d'ici, vous ?",
      g: [["j'ai failli renverser", 'I almost knocked over', 'faillir + infinitive = almost do something']],
      topics: [
        { id: 'met_elodie', tier: 'best', say: "Il n'y a pas de mal ! Je viens d'arriver. C'est toujours aussi beau, ici ?", mood: 'warm', why: "« Il n'y a pas de mal » is the natural, gracious way to wave off an apology.",
          reply: "Le jeudi, oui ! Moi, c'est {E}. Je restaure un vieux cadre à l'atelier, rue Notre-Dame. D'ailleurs, il faut que j'y retourne… À ce soir, peut-être ? Il y a un concert à l'église.", g: [["d'ailleurs", 'speaking of which'], ["il faut que j'y retourne", 'I have to get back there', 'il faut que + subjonctif']], cost: 3, cutscene: 'smitten', end: true },
        { id: 'met_elodie', tier: 'good', say: "Ce n'est rien. Je suis en vacances.", mood: 'warm', why: 'Friendly and clear. A question back would keep the conversation going.',
          reply: "Vous avez bien choisi votre jour : c'est le marché ! Moi, c'est {E}. Je travaille à l'atelier, rue Notre-Dame. À ce soir, peut-être, au concert ?", cost: 3, cutscene: 'smitten', end: true },
        { id: 'rude_elodie', tier: 'bad', say: "Ce n'est pas grave, mais faites attention la prochaine fois.", mood: 'guarded', why: 'Perfectly correct, and it sounds like a teacher. « La prochaine fois » turns a small accident into a lesson.',
          reply: "… Oui. Pardon. Bonne journée.", cost: 2, cutscene: 'smitten', end: true }
      ]
    };
    return {
      mood: v.f.froid ? 'guarded' : 'warm',
      open: v.t < h(11) ? "Encore vous ! Vous me suivez, ou c'est le village qui est petit ?" : "Ah, c'est vous ! Je n'ai que cinq minutes, l'atelier m'attend.",
      g: [["je n'ai que cinq minutes", 'I only have five minutes', 'ne… que = only']],
      topics: [
        parcelFor(v),
        { id: 'el_cadre', say: "Il est comment, ce cadre ?", reply: "Doré, abîmé, magnifique. Il part à Bordeaux pour une exposition. J'y pense même la nuit.", learn: 'worry', cost: 2 },
        v.npcs.elodie.scene === 'rue_notre_dame' && v.t > h(16) && v.t < h(17) && { id: 'el_gp', tier: 'best', say: "Vous avez appris ce métier où ?", reply: "Avec mon grand-père. Il était menuisier. Il disait toujours : « Regarde d'abord, touche après. »", learn: 'grandpere', g: [['menuisier', 'carpenter'], ['touche après', 'touch afterwards']], cost: 3, why: 'A question about the past opens a door that compliments do not.' },
        k.has('char') && { id: 'el_char', say: "On m'a parlé de René Char, à la librairie. Vous le lisez ?", tier: 'best', mood: 'amused', reply: "Depuis le lycée ! C'est court, c'est difficile, et on y revient toujours. Un peu comme ce village.", g: [['on y revient toujours', 'you always come back to it']], cost: 3 },
        k.has('parcel_wait') && v.items.colis !== 'elodie' && v.items.colis !== 'player' && { id: 'el_trop', tier: 'bad', say: "Ne vous inquiétez pas pour votre colis, il va arriver.", mood: 'surprised', why: "You know something nobody told you today. People notice.", reply: "… Comment vous savez que j'attends un colis ?", fx: 'cold', cost: 2, if: !v.enc.e_marche }
      ]
    };
  },

  talia: (v, k, x) => {
    if (v.npcs.talia.scene === 'soiree_maison') return { mood: 'warm', open: "Tu as vu cette lumière ? Une soirée comme ça, ça ne se rate pas.", topics: [{ id: 'ta_banc', say: "{E} n'est pas avec toi ?", reply: "Sur le banc, dehors, près des bougies. Vas-y, je ne dis rien !", cost: 1 }] };
    if (v.f.concert) return {
      mood: 'warm', open: v.f.encore ? "Cette chanson, à la fin… J'en ai oublié de prendre des photos !" : "Joli concert. Un peu court, non ?",
      topics: [
        v.f.party_on && v.f.photo && !basket(v).length && { id: 'ta_vide', tier: 'best', say: "Vous faites quelque chose, maintenant ?", reply: "On va chez Claire, et je réponds de toi ! Tu apportes quoi ? … Rien ? Ah. Chez elle, on n'arrive jamais les mains vides. Et tout est fermé, maintenant…", mood: 'guarded', learn: 'gift', g: [['les mains vides', 'empty-handed'], ['je réponds de toi', 'I vouch for you']], cost: 2 },
        v.f.party_on && v.f.photo && basket(v).length > 0 && { id: 'ta_party', tier: 'best', say: "Vous faites quelque chose, maintenant ?", reply: "On va prendre un verre, à quelques-uns. Et toi, tu viens : je réponds de toi. La porte en bois, rue de la Justice.", fx: 'vouch', learn: 'vouch', g: [['je réponds de toi', 'I vouch for you', 'répondre de quelqu’un: to be responsible for somebody']], cost: 1 },
        v.f.party_on && !v.f.photo && { id: 'ta_non', tier: 'best', say: "Vous faites quelque chose, maintenant ?", mood: 'guarded', reply: v.f.photo_rate ? "Un verre, entre amis. Mais la cour est petite, et ma photo… enfin, tu sais. Une autre fois, d'accord ?" : "Un verre, entre amis. Mais la cour est petite, et toi, qu'est-ce que je sais de toi ? J'ai couru après une photo toute la journée. Une autre fois ?", learn: 'stranger', g: [["j'ai couru après", 'I chased after'], ['une autre fois', 'another time']], cost: 1 },
        k.has('left_early') && !v.f.party_on && { id: 'ta_elodie', say: "{E} est déjà <partie|parti> ?", reply: "<Elle|Il> voulait dormir. Son colis n'est jamais arrivé, tu sais ?", learn: 'left_early', cost: 1 }
      ]
    };
    const photos = v.npcs.talia.scene === 'cafe_cornieres' && v.t > h(16, 40);
    return {
      mood: 'amused',
      open: v.f.photo_rate && !v.f.photo ? "Ah, c'est toi. J'ai attendu, tu sais. Au mauvais endroit, ou à la mauvaise heure. Il n'y avait rien." : v.f.photo && v.npcs.talia.scene === 'rue_saint_jacques' ? "Tu as vu ça ?! Dix minutes de lumière, exactement comme tu l'avais dit !" : photos ? "Ah, tu tombes bien ! Je trie mes photos de la journée. Tu veux voir ?" : v.t < h(11) ? "Bouge pas ! … Voilà. Une photo de plus. Moi, c'est Talia. J'accompagne {E} cette semaine." : "Re-salut ! Alors, il te plaît, ce village ?",
      g: v.f.photo_rate ? [['au mauvais endroit', 'in the wrong place']] : photos ? [['tu tombes bien', 'perfect timing!']] : [['bouge pas', "don't move", 'The « ne » disappears in spoken French']],
      topics: [
        !v.f.tip_h && v.t < h(14, 44) && ['photo_what', 'photo_where', 'photo_when'].every((f) => k.has(f)) && { id: 'ta_tip', again: true, tier: 'best', say: "Pour ta photo, j'ai peut-être une idée.", reply: "Ah oui ? Dis-moi tout ! C'est où ?", g: [["dis-moi tout", 'tell me everything']], cost: 2, more: where(v, x) },
        v.t < h(15, 30) && !v.f.tip_h && { id: 'ta_manque', say: "Qu'est-ce que tu photographies, cette semaine ?", reply: "Les gens d'ici. Il me manque une dernière photo : quelqu'un au travail, dans une belle lumière. Je cherche depuis lundi.", learn: 'photo_what', g: [['il me manque', "I'm missing"], ['depuis lundi', 'since Monday']], cost: 3 },
        v.f.photo && { id: 'ta_photo3', tier: 'best', say: "Et la photo du fournil ?", reply: "Regarde. La farine, la lumière, ses mains… C'est la plus belle de la semaine. Merci.", cost: 2 },
        photos && { id: 'ta_photo1', say: "Fais voir celles de ce matin !", reply: "Tiens : Lucas au café, vers onze heures dix. Il me racontait sa soirée. Regarde la tête de Marc, juste derrière !", learn: 'leak', g: [['la tête de Marc', "the look on Marc's face"]], cost: 3 },
        photos && { id: 'ta_photo2', say: "Et celle-là, devant l'église ?", reply: v.f.van_help ? "Le matériel du concert. Il y a un tout petit colis sur la grande caisse, c'est drôle. Il n'a rien à faire là." : "Henri, tout seul avec ses caisses, le pauvre. Et sur la caisse, un tout petit colis. Il n'a rien à faire là, lui.", learn: 'parcel_church', g: [["il n'a rien à faire là", 'it has no business being there']], cost: 3 },
        said(v, 'ta_village') && taste(v, 'ta_gout', "Le soir ? Un Cabécou de chez Nadia, le sec, avec des noix et la tourte de seigle de Claire. Mais bonne chance : à midi, tout est parti !", [['le sec', 'the aged one'], ['tout est parti', "it's all gone"]]),
        { id: 'ta_village', tier: 'best', say: "Je préfère les gens aux monuments. Tout le monde a quelque chose à raconter.", reply: "Exactement ! C'est pour ça que je photographie des mains, des regards… Toi, je t'aime bien.", fx: 'talia_ami', g: [['des regards', 'looks / glances']], cost: 4, why: 'Talking about people, not postcards, is how you win Talia over.' },
        { id: 'ta_el', say: "Tu connais {E} depuis longtemps ?", reply: "Depuis la fac. <Elle|Il> travaille trop et <elle|il> dit toujours que tout va bien. Quand <elle|il> dit « ça va, ça va » deux fois, c'est que ça ne va pas.", g: [['depuis la fac', 'since university']], cost: 3 },
        k.has('parcel_found') && v.items.colis === 'player' && { id: 'ta_colis', say: "J'ai un colis pour {E}. Je le lui donne où ?", reply: "Son colis ?! Mais <elle|il> l'attend depuis mardi ! File à l'atelier, rue Notre-Dame, et frappe fort : <elle|il> écoute la radio.", g: [['frappe fort', 'knock hard']], cost: 1 }
      ]
    };
  },

  julien: (v, k) => {
    if (v.npcs.julien.scene === 'soiree_maison') return { mood: 'warm', open: "Assieds-toi ! Je joue jusqu'à ce que la grand-mère descende.", topics: [] };
    if (v.f.concert) return {
      mood: v.f.encore ? 'warm' : 'guarded', open: v.f.encore ? "Tu as entendu ? Je l'ai jouée ! Sans trembler ! Enfin… presque." : "Merci d'être {venu|venue}. Ce n'était pas… Enfin bon. Il manquait la fin.",
      topics: [v.f.party_on && { id: 'ju_party', tier: 'best', say: "C'était magnifique. Ça se fête, non ?", learn: v.f.vouched ? null : 'vouch', reply: !v.f.vouched ? "Ça se fête, oui ! Mais la cour est toute petite. Demande à Talia : c'est elle qui répond des invités." : v.f.julien_ami ? "Et comment ! Sans toi, pas de rappel. Viens : la porte en bois, tout au fond de la rue de la Justice." : "On est quelques-uns… Oh, et puis viens ! Rue de la Justice, la porte en bois.", fx: 'claire_ami', g: [['ça se fête', 'that calls for a celebration'], ['et comment', 'you bet!']], cost: 1 }]
    };
    const has = v.items.capo === 'julien';
    return {
      mood: has || !v.f.capo_dropped ? 'warm' : 'surprised',
      open: !v.f.capo_dropped ? "Salut ! Excuse-moi, je suis un peu dans la lune : je joue ce soir, à l'église." : has ? "Ça va mieux ! J'ai retrouvé toutes mes affaires, et tout mon courage." : "Je suis dans une galère… J'ai perdu mon capodastre !",
      g: [['dans la lune', 'daydreaming (on the moon)'], ['une galère', 'a mess / a nightmare', 'Very common slang for trouble']],
      topics: [
        v.items.capo === 'player' && { id: 'give_capo', tier: 'best', say: "Ce ne serait pas à toi, par hasard ?", reply: v.t < h(18) ? "Mon capodastre ! Et la partition ! Mais où… ? Peu importe. Tu viens de sauver ma soirée. Je te revaudrai ça !" : "Mon capodastre ! Juste à temps. Merci, merci, merci !", fx: 'give_capo', g: [['je te revaudrai ça', "I'll make it up to you / I owe you one"]], cost: 3 },
        !has && v.f.capo_dropped && k.has('capo_bench') && { id: 'tell_julien_bench', later: true, say: "Tu as regardé sur le banc, dans le Carreyrou ?", reply: "Le banc ! Mais oui, je me suis assis là pour téléphoner ! J'y cours !", fx: 'tell_julien_bench', g: [["j'y cours", "I'm running there now"]], cost: 1, end: true },
        !has && v.f.capo_dropped && k.has('capo_sabine') && { id: 'tell_julien_sabine', later: true, say: "Va voir Sabine, à la librairie. On lui a déposé quelque chose.", reply: "Une pince en laiton ? Tu es {sûr|sûre} ? J'y vais tout de suite !", fx: 'tell_julien_sabine', g: [['déposé', 'dropped off']], cost: 1, end: true },
        v.f.julien_bench && !v.f.capo_dropped && k.has('capo_bench') && v.npcs.julien.scene === 'carreyrou' && { id: 'ju_range', say: "N'oublie rien sur ce banc, hein !", reply: "Moi, oublier quelque chose ? Jamais… Bon. D'accord. Je range tout de suite.", fx: 'ju_range', cost: 2 },
        { id: 'ju_concert', say: "Tu joues quoi, ce soir ?", reply: "Un peu de tout. Et à la fin, si tout va bien, une surprise pour <une amie|un ami>." , cost: 3, if: !k.has('song') },
        k.has('song') && { id: 'ju_song', say: "Cette chanson, pour {E}… elle parle de quoi ?", reply: "D'un départ. {E} dit que c'est la seule chanson triste qui <la|le> met de bonne humeur. Attends… qui t'en a parlé ?", g: [['de bonne humeur', 'in a good mood']], cost: 3 },
        k.has('lonely') && !v.f.marc_friend && { id: 'ju_marc', say: "Et Marc ? Vous l'invitez, des fois ?", reply: "Marc ? Il est gentil, mais… C'est chez Claire, c'est à elle de décider. Parle-lui.", g: [["c'est à elle de décider", "it's up to her"]], cost: 2 }
      ]
    };
  },

  lucas: (v, k, x) => {
    if (v.npcs.lucas.scene === 'soiree_maison') return { mood: 'warm', open: "Un verre de Pécharmant ? C'est le vin d'ici.", topics: [] };
    if (v.f.concert) return { mood: 'neutral', open: v.f.party_on ? "Ah, tu es là ! Tu aides à porter les bouteilles ?" : "Bof. On avait prévu quelque chose, mais ça ne se fera pas.", topics: [v.f.party_on && { id: 'lu_party', say: "Avec plaisir. On va où ?", learn: v.f.vouched ? null : 'vouch', reply: v.f.vouched ? "Chez Claire, rue de la Justice. Doucement avec la porte, elle grince." : "Ah… Tu as vu ça avec Talia ? C'est elle qui a la liste.", fx: 'claire_ami', g: [['elle grince', 'it creaks']], cost: 1 }] };
    return {
      mood: 'warm', open: v.t < h(12) ? "Bonjour ! Qu'est-ce que je te sers ?" : "Installe-toi où tu veux, j'arrive !",
      g: [["qu'est-ce que je te sers", 'what can I get you?']],
      topics: [
        k.has('leak') && !v.enc.e_fuite && { id: 'warn_lucas', tier: 'best', say: "Un conseil : ce soir… n'en parle pas trop fort. Marc a l'oreille fine.", reply: "Ah ! Merci. C'est vrai qu'il entend tout, celui-là. Motus et bouche cousue !", fx: 'warn_lucas', g: [["a l'oreille fine", 'has sharp ears'], ['motus et bouche cousue', 'my lips are sealed', 'Literally: mum, and mouth sewn shut']], cost: 2 },
        k.has('adapter') && !v.f.adapter && !k.has('drawer') && { id: 'lu_adapt', say: "Tu n'aurais pas un adaptateur, par hasard ? C'est pour mon téléphone.", reply: "Un adaptateur américain ? Ah non. Va voir Sabine, à la librairie. Tout ce qui se perd dans ce village finit dans son tiroir.", learn: 'drawer', g: [["par hasard", 'by any chance'], ['tout ce qui se perd', 'everything that gets lost']], cost: 2 },
        said(v, 'cl_verres') && !v.f.verres && { id: 'lu_verres', again: true, tier: 'best', say: "J'ai un message de Claire.", reply: "Ah oui ? Je t'écoute.", cost: 1, more: relay(x, [
          { id: 'verres_ok', say: "Elle voudrait douze verres, avant dix-huit heures.", reply: "Douze, avant dix-huit heures. C'est noté !" },
          { id: 'verres_deux', say: "Elle voudrait deux verres, avant dix-huit heures.", reply: "Deux, avant dix-huit heures. C'est noté !", ask: "Deux verres ? C'est tout ? Tu es {sûr|sûre} ?" },
          { id: 'verres_tard', say: "Elle voudrait douze verres, après dix-huit heures.", reply: "Douze, après dix-huit heures. C'est noté !", ask: "Après dix-huit heures ? Ce n'est pas un peu tard ?" }]) },
        v.t < h(19) && { id: 'lu_cafe', again: true, end: true, cafe: true, say: "Un café, s'il te plaît. Il se passe des choses, ici, le jeudi ?", reply: "Le marché le matin, le concert le soir, et Marc toute la journée. Assieds-toi : ici, il suffit d'écouter.", g: [["il suffit d'écouter", 'you only have to listen']], cost: 1 },
        k.has('capo_lost') && v.items.capo !== 'julien' && { id: 'lu_capo', say: "Julien a retrouvé son capodastre ?", reply: "Pas encore. Les objets trouvés, ici, c'est Sabine. Tout finit chez elle.", g: [['les objets trouvés', 'lost property']], cost: 2 }
      ]
    };
  },

  claire: (v, k) => {
    if (v.npcs.claire.scene === 'soiree_maison') return { mood: 'warm', open: v.f.cadeau_donne ? "Installe-toi ! Tout le monde se sert." : "Bienvenue ! Parle doucement : ma grand-mère dort juste au-dessus.", g: v.f.cadeau_donne ? [['tout le monde se sert', 'everybody helps themselves']] : [], topics: [
      basket(v).length > 0 && !v.f.cadeau_donne && { id: 'cl_cadeau', tier: 'best', say: "Tiens, j'ai apporté un petit quelque chose.", reply: gift(v), fx: 'cl_cadeau', g: [['il ne fallait pas', "you shouldn't have!", 'What you always say when you receive a present, even if you are delighted'], ['crus', 'raw'], ['la grande poêle', 'the big frying pan']], cost: 1 }] };
    if (v.f.concert) return {
      mood: v.f.party_on ? 'warm' : 'annoyed', open: v.f.party_on ? "Quelle soirée ! Et ce n'est pas fini." : "Ne m'en parle pas. J'avais tout préparé.",
      topics: [v.f.party_on && { id: 'cl_party', say: "Ah bon ? Qu'est-ce qu'il reste ?", learn: v.f.vouched ? null : 'vouch', reply: v.f.vouched ? "Un verre, chez ma grand-mère. Viens avec nous : la porte en bois, rue de la Justice !" : "Un verre, chez ma grand-mère. Mais je lui ai promis : pas d'inconnus. Si Talia répond de toi, tu viens.", g: v.f.vouched ? [] : [["pas d'inconnus", 'no strangers'], ['répond de toi', 'vouches for you']], fx: 'claire_ami', cost: 1 }]
    };
    return {
      mood: 'warm', open: v.npcs.claire.scene === 'place_cornieres' ? "Bonjour ! Une tourte de seigle ? Une chocolatine ? Ça sort du four !" : v.npcs.claire.scene === 'rue_saint_jacques' ? "Entre, entre ! Attention à la farine." : "Je souffle cinq minutes. Le marché, c'est du sport !",
      g: [['ça sort du four', 'fresh out of the oven'], ['une chocolatine', 'a pain au chocolat (south-west)', 'Ask for a « pain au chocolat » here and you will be understood. And judged.'], ['une tourte de seigle', 'a big round rye loaf'], ["c'est du sport", "it's hard work!"]],
      topics: [
        { id: 'claire_ami', tier: 'best', say: "Elle sent tellement bon que je l'ai suivie jusqu'ici.", reply: "Oh, toi, tu sais parler aux boulangères ! Tiens, goûte-moi ça. C'est la recette de ma grand-mère.", fx: 'claire_ami', g: [['goûte-moi ça', 'try this!', 'The « moi » is just for warmth']], cost: 4 },
        stall(v, 'claire', v.npcs.claire.scene === 'place_cornieres' ? "Bien sûr ! Prends ton temps. Mais la tourte de seigle, elle part vite." : "Oh, il ne reste pas grand-chose ! Regarde."),
        taste(v, 'cl_gout', "{E} ? Toujours ma tourte de seigle. La baguette, <elle|il> dit que c'est du vent !", [["c'est du vent", "it's just air", 'Literally: it is wind, with nothing in it']]),
        k.has('lonely') && !v.f.claire_convaincue && v.t < h(16, 46) && { id: 'claire_marc', tier: 'best', say: "Et si vous invitiez Marc ? Je crois qu'il se sent seul.", mood: 'surprised', reply: "Marc ? … Il t'a dit ça ? C'est vrai que je lui ai menti, et que je m'en veux. Bon. J'irai lui parler au café, vers cinq heures moins le quart. Mais il vient seul !", fx: 'claire_marc', g: [['et si vous invitiez', 'how about inviting…', 'si + imparfait = a suggestion'], ["je m'en veux", 'I feel bad about it']], cost: 4, why: '« Et si… » + imparfait is the softest way to suggest something in French.' },
        v.npcs.claire.scene !== 'rue_saint_jacques' && v.t < h(13, 40) && { id: 'cl_apres', say: "Tu fais quoi, après le marché ?", reply: "Je pétris le pain de demain ! Au fournil, rue Saint-Jacques, devant ma petite fenêtre.", learn: 'photo_where', g: [['je pétris', 'I knead']], cost: 2 },
        v.npcs.claire.scene === 'rue_saint_jacques' && v.t < h(16, 20) && { id: 'cl_verres', tier: 'best', say: "Je peux t'aider ?", reply: "Oh oui ! Tu passes au café ? Dis à Lucas : douze verres, avant dix-huit heures. J'ai de la pâte jusqu'aux coudes !", g: [["jusqu'aux coudes", 'up to my elbows']], cost: 2 },
        k.has('party_rule') && { id: 'cl_regle', tier: 'bad', say: "Alors, cette soirée chez ta grand-mère ?", mood: 'guarded', reply: "… Qui t'a parlé de ça ? C'est censé être privé.", g: [["c'est censé être", "it's supposed to be"]], cost: 2, why: 'You are showing a card you should not have.' },
        k.has('goat') && { id: 'cl_benoit', say: "Benoît te donne souvent son fromage ?", reply: "Tous les jeudis ! Il ne l'aime même pas. Moi, je crois que ce n'est pas le fromage qui l'intéresse…", learn: 'goat', cost: 3 }
      ]
    };
  },

  henri: (v, k) => {
    if (v.f.concert) return { mood: 'warm', open: v.f.encore ? "Vous avez entendu ce silence, avant les applaudissements ? C'est pour ça que je fais ce métier." : "On a fait ce qu'on a pu. La prochaine fois, je demanderai de l'aide.", topics: [] };
    const gate = v.npcs.henri.scene === 'porte_notre_dame'; const van = v.f.van_here;
    return {
      mood: v.f.henri_dos ? 'annoyed' : gate && van && !v.f.van_help ? 'surprised' : 'warm',
      open: v.f.henri_dos ? "Pardon si je ne me lève pas. Mon dos… J'ai tout porté seul." : gate ? (van ? "Regardez-moi ça : deux énormes caisses, les câbles, et personne !" : "J'attends un fourgon. Onze heures et quart, normalement.") : v.f.van_help ? "Tout est branché, et on est même en avance. Un miracle !" : "Bonjour ! Vous venez au concert ce soir ? Dix-neuf heures trente, entrée libre.",
      g: [['entrée libre', 'free admission'], ['regardez-moi ça', 'just look at that!']],
      topics: [
        gate && van && !v.f.van_help && { id: 'help_henri', tier: 'best', say: "Je prends la grande caisse. On y va ?", reply: "Vous êtes un ange ! Attention à la marche… Et mettez ce petit colis dessus, on verra après à qui il est.", fx: 'help_henri', learn: 'parcel_church', g: [['attention à la marche', 'mind the step'], ['à qui il est', 'whose it is']], cost: 14, end: true, move: ['eglise_interieur', 690, 560] },
        (v.items.colis === 'porte' ? gate : v.items.colis === 'eglise') && { id: 'henri_parcel', say: "Ce petit colis, il est à qui ?", reply: "Aucune idée. Il était dans le fourgon. Attendez, l'étiquette… « {E}, atelier, rue Notre-Dame ». Vous pourriez le déposer ?", fx: 'henri_parcel', learn: 'parcel_found', g: [["l'étiquette", 'the label']], cost: 2, if2: true },
        gate && !v.f.van_help && k.has('promise') && { id: 'he_benoit', say: "Benoît ne devait pas vous aider ?", reply: "Si ! Il a promis. Il doit être encore sous la Halle, à parler cuisine…", learn: 'promise', g: [['ne devait pas', "wasn't he supposed to…"]], cost: 1 },
        v.npcs.henri.scene === 'eglise_parvis' && v.t > h(15) && !v.f.discours && { id: 'he_discours', again: true, tier: 'best', say: "Vous préparez votre discours ?", reply: "Oui, et il dure douze minutes ! Ma femme dit que c'est dix de trop. Qu'est-ce que je garde ?", g: [['il dure', 'it lasts']], cost: 2, more: [
          { id: 'disc_merci', tier: 'best', say: "Gardez « Merci d'être là ». Ça suffit.", why: '« Ça suffit » here means "that is enough, in a good way". Said sharply to a child, it means "stop it".', reply: "« Merci d'être là. » … C'est court. C'est même très beau. Adieu, les onze autres minutes !", cost: 1 },
          { id: 'disc_histoire', tier: 'good', say: "Gardez seulement l'histoire de l'église.", why: 'Clear and polite. Even shorter would be even kinder to the audience.', reply: "L'histoire de l'église, en une phrase. Ça, je peux le faire.", cost: 1 },
          { id: 'disc_tout', tier: 'bad', say: "Gardez tout. C'est votre soirée.", why: 'Kind words, but he has just told you that it is ten minutes too long.', reply: "Vous êtes sûr ? Alors je rajoute les blagues. Ma femme va être ravie.".replace('sûr', '{sûr|sûre}'), cost: 1 }] },
        { id: 'he_prog', say: "C'est quoi, le programme ?", reply: "Guitare, violoncelle et voix. Et peut-être un rappel, si Julien ose ! Il faut que tout soit prêt pour les essais de quatorze heures trente.", g: [['si Julien ose', 'if Julien dares']], cost: 3 }
      ]
    };
  },

  benoit: (v, k) => {
    if (v.f.concert) return v.f.couple ? { mood: 'warm', open: "Trois ans que je mange… enfin, que je donne du Cabécou. Trois ans ! Quel idiot.", topics: [] } : { mood: 'guarded', open: "Beau concert. … Nadia était assise devant. Je n'ai pas osé.", learn: 'benoit_nadia', topics: [] };
    return {
      mood: 'warm', open: v.npcs.benoit.scene === 'rue_saint_jacques' ? "Chut… Je réfléchis. C'est compliqué, d'acheter un fromage." : "Regardez-moi ces cèpes ! Ramassés ce matin, à six heures, dans la rosée.",
      g: [['dans la rosée', 'in the morning dew'], ['ramassés', 'picked / gathered']],
      topics: [
        k.has('promise') && v.enc.e_promesse && !v.f.benoit_remind && v.t < h(11, 12) && v.npcs.benoit.scene === 'place_cornieres' && { id: 'remind_benoit', tier: 'best', say: "Vous n'avez pas oublié Henri ? Onze heures et quart, Porte Notre-Dame.", mood: 'surprised', reply: "Ah mais non, pas du tout ! … Si. Complètement. Merci ! Je ne parle plus à personne jusqu'à onze heures.", fx: 'remind_benoit', cost: 2 },
        stall(v, 'benoit', "Bien sûr ! Regardez, sentez, mais ne lavez rien."),
        { id: 'be_cepes', say: "Vous les trouvez où ?", reply: "Haha ! On ne demande jamais ça. Ni à un chercheur de cèpes, ni à un homme amoureux.", g: [['ni… ni…', 'neither… nor…']], cost: 4 },
        k.has('goat') && !v.f.nadia_sait && { id: 'be_chevre', say: "Entre nous… vous aimez vraiment le chèvre ?", mood: 'surprised', reply: "… Parlez moins fort ! Nadia pourrait vous entendre.", g: [['entre nous', 'between you and me']], cost: 2 },
        k.has('goat') && k.has('benoit_nadia') && !v.f.nadia_sait && v.t < h(11, 44) && { id: 'be_courage', say: "Et si vous lui disiez la vérité, à Nadia ?", reply: "Moi ? Jamais de la vie. Je perdrais tous mes mots. Si elle me posait la question, à la rigueur…", g: [['jamais de la vie', 'not in a million years'], ['à la rigueur', 'at a push']], cost: 3 }
      ]
    };
  },

  nadia: (v, k, x) => {
    if (v.npcs.nadia.scene === 'soiree_maison') return { mood: 'amused', open: "Goûtez. C'est le dernier Cabécou, et Benoît n'en veut pas !", topics: [] };
    if (v.f.concert) return { mood: 'warm', open: v.f.couple ? "Il m'a attendue devant l'église. Avec des cèpes. Dans un bouquet !" : "J'aime ce moment, quand tout le monde traîne encore un peu.", g: v.f.couple ? [] : [['traîne', 'hangs around']], topics: [] };
    const shop = v.npcs.nadia.scene === 'rue_saint_jacques';
    return {
      mood: 'warm', open: shop ? "Bonjour ! Je vous fais goûter quelque chose ?" : "Je ferme la boutique, mais pas la bouche ! Asseyez-vous.",
      g: [['je vous fais goûter', 'shall I let you taste…?', 'faire + infinitive']],
      topics: [
        k.has('goat') && v.t < h(11, 44) && !v.f.nadia_sait && { id: 'tell_nadia', tier: 'best', say: "Vous savez que Benoît déteste le chèvre ?", mood: 'surprised', reply: "Benoît ? Impossible. Il m'en achète tous les… jeudis. Oh. … Oh ! Mais alors, pourquoi il vient ?", fx: 'tell_nadia', cost: 3 },
        stall(v, 'nadia', "Bien sûr ! Prenez votre temps."),
        shop && taste(v, 'na_gout_e', "{E} ? Un Cabécou sec et un sachet de noix. Jamais le frais, et surtout pas de noisettes !", [['sec', 'dry / aged'], ['noix', 'walnuts'], ['noisettes', 'hazelnuts']]),
        shop && v.t < h(13, 10) && said(v, 'ma_courses') && !v.f.courses && { id: 'na_courses', again: true, tier: 'best', say: "Je viens de la part de Mathilde.", reply: "Ah, Madame Mathilde ! Qu'est-ce qu'il lui faut, aujourd'hui ?", g: [["qu'est-ce qu'il lui faut", 'what does she need?', 'il lui faut = she needs']], cost: 1, more: relay(x, [
          { id: 'courses_ok', say: "Trois Cabécous : deux frais et un sec.", reply: "Deux frais, un sec. Je les lui garde derrière le comptoir !" },
          { id: 'courses_inv', say: "Trois Cabécous : un frais et deux secs.", reply: "Un frais, deux secs. Je les lui garde derrière le comptoir !", ask: "Deux secs ? Tiens, d'habitude, c'est le contraire. Vous êtes {sûr|sûre} ?" },
          { id: 'courses_deux', say: "Deux Cabécous frais, c'est tout.", reply: "Deux frais. Je les lui garde derrière le comptoir !", ask: "Seulement deux ? D'habitude, elle en prend trois. Vous êtes {sûr|sûre} ?" }]) },
        { id: 'na_gout', say: "Volontiers ! C'est quoi, la spécialité ?", reply: "Le Cabécou ! Petit, rond, et bien plus doux qu'il n'en a l'air. Comme moi.", g: [["plus doux qu'il n'en a l'air", 'milder than it looks', 'A young goat cheese: soft, with a little taste of nuts.']], cost: 4 },
        k.has('benoit_nadia') && { id: 'na_benoit', say: "Vous avez des habitués ?", reply: "Benoît, tous les jeudis, à onze heures quarante-cinq. Il rougit, il bafouille, il paie et il s'en va.", learn: 'benoit_nadia', g: [['il bafouille', 'he stammers'], ['des habitués', 'regulars']], cost: 3 }
      ]
    };
  },

  mathilde: (v, k) => {
    if (v.f.concert) return { mood: 'amused', open: v.f.couple ? "Vous avez vu Benoît et Nadia ? J'ai failli applaudir plus fort que pour Julien." : "Dans ce village, tout le monde attend que l'autre parle le premier.", topics: [] };
    return {
      mood: 'warm', open: "Adieu ! Vous avez l'air de quelqu'un qui cherche quelque chose.",
      g: [['adieu', 'hello! (south-west)', 'From older people here it is a greeting. Nobody is dying.'], ["vous avez l'air de", 'you look like']],
      topics: [
        v.items.capo === 'mathilde' && { id: 'ma_capo', tier: 'best', say: "Cette pince en métal… je sais à qui elle est !", reply: "Ah oui ? Eh bien, prenez-la, et la partition avec. Ça m'évite un détour.", fx: 'sabine_gives', learn: 'capo_bench', g: [["ça m'évite un détour", 'saves me a detour']], cost: 2, if: holds(v, k) },
        { id: 'ma_recette', later: true, say: "Vous avez une bonne recette pour les cèpes ?", reply: "Ah ! Asseyez-vous. D'abord, on ne les lave jamais. Ensuite, une poêle en fonte. Ma mère disait toujours… (Un long moment plus tard.) … et voilà. Simple, non ?", learn: 'recipe', cost: 17 },
        k.has('benoit_nadia') && { id: 'ma_benoit', say: "Benoît et Nadia… il y a quelque chose, non ?", reply: "Depuis trois ans ! Ça m'espante : lui n'ose pas le dire, et elle ne le voit pas. Il suffirait qu'on lui pose la bonne question.", learn: 'benoit_nadia', g: [["ça m'espante", 'it astounds me (south-west)', 'espanter comes from Occitan, the old language of the region'], ['il suffirait que', 'all it would take is…', 'il suffirait que + subjonctif']], cost: 3 },
        v.npcs.mathilde.scene === 'place_cornieres' && v.t < h(11) && { id: 'ma_courses', tier: 'best', say: "Je vais chez Nadia. Je vous rapporte quelque chose ?", reply: "Oh, volontiers ! Trois Cabécous : deux frais et un sec. Nadia me les gardera.", g: [['frais', 'fresh'], ['sec', 'dry / aged', 'Feminine: sèche']], cost: 2, why: '« Je vous rapporte quelque chose ? » is a lovely everyday offer: shall I bring you something back?' },
        v.f.courses && { id: 'ma_oreille', tier: 'best', say: "Vos Cabécous vous attendent chez Nadia.", mood: v.f.courses === 'ok' ? 'warm' : 'amused', reply: v.f.courses === 'ok' ? "Deux frais et un sec, parfait ! Vous avez l'oreille, vous. Alors écoutez : à quinze heures, le soleil entre dans le fournil de Claire. Dix minutes. C'est le plus beau moment du village." : "Je sais, Nadia me l'a dit : ce n'était pas tout à fait ma commande ! Ce n'est pas grave. Mon chat va être très content.", learn: v.f.courses === 'ok' ? 'photo_when' : null, g: v.f.courses === 'ok' ? [["vous avez l'oreille", 'you have a good ear']] : [['ma commande', 'my order']], cost: 2 },
        { id: 'ma_banc', say: "Vous vous promenez souvent par ici ?", reply: "Tous les jours, et je regarde partout. On ne sait jamais ce que les gens oublient derrière eux.", cost: 3 }
      ]
    };
  },

  sabine: (v, k) => {
    if (v.npcs.sabine.scene === 'soiree_maison') return { mood: 'warm', open: "Certains soirs sont comme des poèmes courts : on ne comprend pas tout, et c'est parfait.", topics: [] };
    if (v.f.concert) return { mood: 'warm', open: "Une belle journée ne se raconte pas. Elle se relit.", topics: [] };
    return {
      mood: 'warm', open: v.npcs.sabine.scene === 'rue_notre_dame' ? "Bonjour. Cherchez-vous un livre, ou est-ce un livre qui vous cherche ?" : "Je lis en mangeant. Mauvaise habitude. Asseyez-vous.",
      topics: [
        v.items.capo === 'sabine' && v.npcs.sabine.scene === 'rue_notre_dame' && { id: 'sabine_gives', tier: 'best', say: "On ne vous a pas apporté une petite pince en laiton ? C'est à Julien.", reply: "Si, justement ! Et une partition. J'allais mettre une annonce. Vous la lui rendez ?", fx: 'sabine_gives', learn: 'capo_sabine', g: [['justement', 'as it happens!'], ['une annonce', 'a notice']], cost: 2, if: holds(v, k) },
        k.has('adapter') && !v.f.adapter && v.npcs.sabine.scene === 'rue_notre_dame' && { id: 'sa_adapt', tier: 'best', say: "Vous n'auriez pas un adaptateur, par hasard ? C'est pour brancher mon téléphone.", reply: "Attendez… Un parapluie, une seule chaussure, un dentier… Voilà ! Une touriste l'a oublié l'été dernier. Il est à vous.", fx: 'sa_adapt', learn: 'drawer', g: [['brancher', 'to plug in'], ['un dentier', 'a set of false teeth'], ["l'été dernier", 'last summer']], cost: 3 },
        { id: 'sa_livre', say: "Que me conseillez-vous, pour ce soir ?", reply: "René Char. J'en ai justement mis un de côté pour {E}, qui passe toujours vers midi vingt-cinq.", learn: 'char', g: [['vers midi vingt-cinq', 'around 12:25']], cost: 3 },
        k.has('worry') && { id: 'sa_worry', say: "{E} est <inquiète|inquiet> pour son cadre, non ?", reply: "Oui. Ne lui dites pas que tout ira bien. Parlez-lui plutôt de son grand-père : il était menuisier, et c'est lui qui lui a tout appris.", learn: 'grandpere', g: [['plutôt', 'instead / rather'], ['menuisier', 'carpenter'], ['lui a tout appris', 'taught <her|him> everything']], cost: 3 }
      ]
    };
  },

  marc: (v, k) => {
    if (v.npcs.marc.scene === 'soiree_maison') return { mood: 'warm', open: "(tout bas) Tu as vu ? Je chuchote ! Ils m'ont invité, tu te rends compte ?", g: [['tu te rends compte', 'can you believe it?']], topics: [] };
    if (v.f.concert) return { mood: 'neutral', open: v.f.leak && !v.f.marc_friend ? "J'ai encore parlé trop fort, hein ? … Je voulais juste venir." : "Alors, ce concert ? On m'a dit que c'était bien.", learn: v.f.leak && !v.f.marc_friend ? 'lonely' : null, topics: [] };
    const bench = v.npcs.marc.scene === 'rue_justice';
    return {
      mood: bench ? 'guarded' : 'amused', open: bench ? "Ah, salut. Je… je prends le soleil. Tout va bien." : "Ah ! Une nouvelle tête ! Marc, enchanté. Je sais tout sur tout le monde, ici.",
      g: [['une nouvelle tête', 'a new face']],
      topics: [
        k.has('rugby') && { id: 'rugby', later: true, tier: 'best', say: "Il paraît que tu y étais, en 98, contre Beaumont ?", mood: 'surprised', reply: v.f.rugby ? "Encore ? Avec plaisir ! Alors, il pleuvait, on perdait de deux points… (Un long moment plus tard.) … et LE POTEAU ! Je ne m'en remettrai jamais." : "QUI T'A DIT ÇA ?! Assieds-toi. Non, reste debout, je vais te montrer. Donc, il pleuvait… (Un long, très long moment plus tard.) … et la balle touche le poteau ! Tu te rends compte ?", fx: 'rugby', g: [['il paraît que', 'I hear that / apparently'], ['le poteau', 'the post']], cost: 30 },
        { id: 'ma_ragots', say: "Alors, quoi de neuf au village ?", reply: "Rien ! Et quand il n'y a « rien de spécial » un jeudi de concert, c'est qu'on me cache quelque chose.", g: [["on me cache quelque chose", 'people are hiding something from me']], cost: 4 },
        k.has('lonely') && !v.f.marc_friend && { id: 'marc_sorry', say: "Tu fais quelque chose, ce soir ?", mood: 'guarded', reply: "Moi ? Oh… sûrement un match, au café. J'ai l'habitude. Pourquoi, tu as entendu quelque chose ?", fx: 'marc_sorry', learn: 'lonely', g: [["j'ai l'habitude", "I'm used to it"]], cost: 3 }
      ]
    };
  }
};

const parcelFor = (v) => v.items.colis === 'player' && {
  id: 'parcel_elodie', tier: 'best', say: "Je crois que ceci est à vous. Il s'était perdu en chemin.", mood: 'surprised',
  reply: v.t < h(17) ? "Mes feuilles d'or ! Mais… où l'avez-vous trouvé ? Non, ne dites rien. Je vais pouvoir finir aujourd'hui ! Merci. Vraiment. Vous serez au concert, ce soir ?" : "Mes feuilles d'or… Merci. Il est trop tard pour aujourd'hui, mais vous me sauvez la semaine.",
  fx: 'parcel_elodie', g: [["il s'était perdu", 'it had got lost', 'plus-que-parfait: the past before the past']], cost: 4, end: true
};

const evening = (v, k) => v.items.colis === 'elodie' && v.f.parcel_at < h(17) ? {
  mood: 'warm', open: v.f.encore ? "Vous avez vu ? Il l'a jouée ! Trois ans… Et mon cadre est fini. Je ne sais pas quoi faire de toute cette joie." : "Mon cadre est fini ! Grâce à vous. Il ne manquait que la chanson de Julien.",
  g: [['grâce à vous', 'thanks to you']],
  topics: [
    v.f.party_on && { id: 'el_viens', tier: 'best', say: "On pourrait la fêter, cette joie.", reply: v.f.vouched ? "Justement ! On va chez Claire, rue de la Justice. La porte en bois. Venez… Viens. On se tutoie, non ?" : "J'aimerais bien ! Et on se tutoie, non ? Mais la cour est petite, et c'est Talia qui décide. Va lui parler.", learn: v.f.vouched ? null : 'vouch', fx: 'elodie_ami', g: [['on se tutoie', "let's use « tu »", 'A small but important moment in any French friendship']], cost: 1, why: 'Moving from « vous » to « tu » is a real step in French.' },
    !v.f.party_on && { id: 'el_dommage', say: "Vous restez encore un peu ?", reply: "J'aimerais bien, mais tout le monde rentre. Il y a des soirs comme ça, où il manque une petite chose.", g: [["j'aimerais bien", "I'd like to"]], cost: 2 }
  ]
} : {
  mood: 'guarded', open: "Excusez-moi, je rentre. J'ai un coup de fil à passer demain, à la première heure.",
  g: [['un coup de fil à passer', 'a phone call to make']],
  topics: [{ id: 'el_reste', say: "Déjà ? La nuit est si belle.", reply: "Je sais. Mais sans mon colis, je ne pense qu'à ça. Une autre fois ?", learn: 'left_early', g: [['je ne pense qu’à ça', "it's all I can think about"]], cost: 1 }]
};

// The conversation the whole day was for. A small tree: each answer opens the next question.
function bench(v, k) {
  const said = (id) => v.log.some((a) => a.a === 'topic' && a.id === id);
  if (v.f.date) return { mood: 'warm', open: "Neuf heures. Sous les arcades. Ne sois pas en retard… Bonne nuit, {PLAYER}.", topics: [] };
  if (v.f.froid_soir >= 2 || v.f.refus || said('b3_no')) return { mood: 'guarded', open: "Je suis un peu <fatiguée|fatigué>, tu sais. C'était une belle soirée. Bonne nuit.", topics: [] };
  // First say hello to everyone. Then it depends on what you brought.
  if (!v.f.cadeau_donne) return { mood: 'warm', open: "Tu es là ! Va d'abord saluer Claire, c'est elle qui reçoit. On se parle après.", g: [["c'est elle qui reçoit", 'she is the host']], topics: [] };
  if (!perfect(v)) return { mood: 'neutral', open: v.f.rate_repas ? "Je reste un peu près du feu. Bonne soirée, {PLAYER}." : "Tu as vu la table ? C'est très gentil, tout ça. Moi, je cherchais un Cabécou sec, des noix et du pain de seigle… Tant pis !", learn: 'gout', g: [['tant pis', 'never mind / too bad']], topics: [{ id: 'el_tantpis', say: "La prochaine fois, peut-être.", reply: "La prochaine fois ! Allez, je vais écouter Julien. Bonne soirée.", cost: 1, end: true }] };
  const step = ['b1', 'b2', 'bp', 'b3'].findIndex((s) => !v.log.some((a) => a.a === 'topic' && a.id?.startsWith(s + '_')));
  const q = [
    { mood: 'warm', open: "Le dernier Cabécou sec, avec des noix ! C'était toi ? Tu sais vivre, toi. … Tu sais, j'ai passé la semaine à avoir peur d'un morceau de bois. Un cadre de deux cent cinquante ans. C'est idiot, non ?", g: [['avoir peur de', 'to be afraid of']], topics: [
      { id: 'b1_voir', tier: 'best', say: "Qu'est-ce que tu vois, quand tu le regardes ?", mood: 'surprised', reply: "… Personne ne me demande jamais ça. Je vois la main de celui qui l'a sculpté. Il a raté une feuille, en bas à gauche. Je l'ai laissée comme ça. C'est la plus belle.", g: [['il a raté', 'he messed up / missed']], why: 'A question about what someone sees beats any reassurance.', then: true },
      { id: 'b1_peur', tier: 'good', say: "Avoir peur, c'est que ça compte pour toi.", reply: "Oui. C'est exactement ça. Ça compte. Je l'avais oublié, à force d'avoir peur.", g: [['à force de', 'by dint of / from so much…']], then: true },
      { id: 'b1_non', tier: 'bad', say: "Mais non ! Je suis {sûr|sûre} que tu es très <douée|doué>.", mood: 'guarded', reply: "… Merci. C'est gentil. (Elle regarde ailleurs.)".replace('Elle', '<Elle|Il>'), fx: 'cold', why: 'Kind, but it closes the door: reassurance answers a question nobody asked.', then: true }
    ] },
    { mood: 'amused', open: "Et toi ? C'est drôle… Depuis ce matin, tu es toujours au bon endroit, au bon moment. Comment tu fais ?", g: [['au bon endroit, au bon moment', 'in the right place at the right time']], topics: [
      { id: 'b2_ecoute', tier: 'best', say: "J'écoute. Ici, les gens racontent tout, si on prend le temps.", mood: 'warm', reply: "C'est rare, tu sais. Les gens qui prennent le temps.", then: true },
      { id: 'b2_chance', tier: 'good', say: "J'ai de la chance, aujourd'hui. C'est tout.", reply: "Hmm. Moi, je ne crois pas trop à la chance. Mais d'accord.", then: true },
      { id: 'b2_sais', tier: 'bad', say: "Disons que j'ai déjà vécu cette journée.", mood: 'skeptical', reply: "… Ha. Très drôle. (Un silence.) C'était une blague, hein ?", fx: 'cold', why: 'True. And a very bad idea.', then: true }
    ] },
    { mood: 'warm', open: "Tu écoutes bien, toi. Mais tu ne me demandes jamais rien. Vas-y : une question.", g: [['vas-y', 'go on']], topics: [
      k.has('grandpere') && couldKnow(v) && { id: 'bp_gp', tier: 'best', say: "Ton grand-père, qu'est-ce qu'il aurait dit de ce cadre ?", mood: 'surprised', fx: 'touche', reply: "… « Regarde d'abord, touche après. » Voilà ce qu'il aurait dit. (Un sourire.) Ça fait longtemps qu'on ne m'a pas parlé de lui. Merci.", g: [["qu'est-ce qu'il aurait dit", 'what would he have said', 'conditionnel passé: something that did not happen'], ['ça fait longtemps que', "it's been a long time since"]], why: 'You remembered something real about them. Nothing you could compliment comes close.', then: true },
      k.has('grandpere') && !couldKnow(v) && { id: 'bp_trop', tier: 'bad', say: "Ton grand-père, qu'est-ce qu'il aurait dit de ce cadre ?", mood: 'skeptical', fx: 'cold', reply: "Mon grand-père ? … Je n'ai parlé de lui à personne, aujourd'hui. Comment tu sais ça ?", why: 'You know it. But today, nobody has told you yet.', then: true },
      { id: 'bp_metier', tier: 'good', say: "Tu as toujours voulu faire ce métier ?", reply: "Depuis toujours. Mais c'est une longue histoire. (Un silence.) Une autre fois, peut-être.", why: 'A good question, and a general one: you could ask it to anybody.', then: true },
      { id: 'bp_bordeaux', tier: 'good', say: "Et après l'exposition, tu fais quoi ?", reply: "Un autre cadre, un autre village, je suppose. C'est la vie que j'ai choisie.", why: 'Friendly, but it talks about the calendar more than about the person.', then: true }
    ] },
    { mood: 'warm', open: "Il est tard… Les bougies vont s'éteindre. Tu repars quand ?", g: [["s'éteindre", 'to go out (a flame)']], topics: [
      !v.f.touche && { id: 'b3_refus', tier: 'good', say: "Pas demain. Demain, j'aimerais prendre un café avec toi.", fx: 'refus', mood: 'warm', reply: "C'est gentil. Vraiment. Mais on ne se connaît pas encore, toi et moi. … Bonne nuit, {PLAYER}.", g: [['on ne se connaît pas encore', "we don't know each other yet"]], end: true, why: 'Said perfectly. But you have not found anything out about each other yet.' },
      v.f.touche && { id: 'b3_cafe', tier: 'best', say: "Pas demain. Demain, j'aimerais prendre un café avec toi.", fx: 'date', mood: 'warm', cutscene: 'finale', reply: "Neuf heures, sous les arcades ? … Et c'est moi qui invite. Tu m'as rendu ma semaine.", g: [["j'aimerais", "I'd like to", 'conditionnel: wanting something politely'], ["c'est moi qui invite", "it's on me"]], end: true, why: 'Simple, clear, and it leaves room for an answer.' },
      { id: 'b3_toujours', tier: 'bad', say: "Jamais, si tu me le demandes.", mood: 'guarded', reply: "Oh là… On se connaît depuis ce matin ! Doucement.", fx: 'cold', g: [['oh là', 'whoa']], why: 'Romantic in a film. In a courtyard, after one evening, it is a lot.', retry: true },
      { id: 'b3_no', tier: 'good', say: "Bientôt, je pense. C'était une belle journée.", reply: "Oui. … Une très belle journée. Bonne nuit, alors.", end: true, why: 'Polite, and it lets the moment go.' }
    ] }
  ][step < 0 ? 3 : step];
  return q;
}

// Somebody you have already talked to, with nothing left to ask them, does not open with a question again
const AGAIN = {
  elodie: "Ah, rebonjour ! Ça me fait plaisir de vous voir, mais je suis un peu <pressée|pressé>.",
  talia: "Re ! Tu vois, je suis toujours là, avec mes photos.",
  claire: "Rebonjour ! Toujours dans le coin, à ce que je vois.",
  nadia: "Ah, vous revoilà ! Ça me fait plaisir.",
  sabine: "Vous revoilà. Les bons lecteurs reviennent toujours."
};
export function talk(v, k, npcId, x = {}) {
  const t = x.atConcert === npcId ? whisper(v, npcId) : people[npcId](v, k, x);
  const said = new Set(v.log.filter((a) => a.a === 'topic').map((a) => a.id));
  t.topics = (t.topics || []).filter((x) => x && (x.if === undefined || x.if) && (!said.has(x.id) || x.retry || x.again || x.later));
  const open = v.log.findLastIndex((a) => a.a === 'open'); // `later`: can be said again, in another conversation
  t.topics = t.topics.filter((y) => !(y.later && v.log.some((a, i) => i > open && a.a === 'topic' && a.id === y.id)));
  if (!t.topics.length && !x.atConcert && !v.f.concert && AGAIN[npcId] && /\?$/.test(t.open) && v.log.some((a) => a.a === 'close' && a.npc === npcId)) { t.open = AGAIN[npcId]; t.g = []; }
  return t;
}

// ---------- One gentle nudge, on request ----------
export function hint(v, k) {
  const any = (...ids) => ids.some((i) => k.has(i));
  const evening = k.has('left_early') || k.has('no_encore') || k.has('cancelled');
  if (!v.f.met && v.t < h(10, 24)) return "Il y a du monde sur la place. Quelqu'un regarde les cèpes, près des étals…";
  if (!evening) return "Laisse la journée se dérouler. Écoute les gens, suis-les, et regarde comment la soirée se termine. Tu pourras toujours revenir.";
  if (k.has('left_early') && !any('parcel_found')) return any('parcel_church') ? "Ce petit colis qui n'a rien à faire avec la sono… à qui est-il ?" : "{E} attend un colis. Qui a reçu une livraison, aujourd'hui ?";
  if (any('no_encore', 'back') && !v.f.van_help) return k.has('promise') ? "Quelqu'un avait promis d'aider Henri à 11h15. Qu'est-ce qui l'a retenu ?" : "Le matériel du concert est arrivé en retard à l'église. Qui devait aider Henri ?";
  if (k.has('no_encore') && v.items.capo !== 'julien') return any('capo_bench', 'capo_sabine') ? "Tu sais où passe le capodastre. Il suffit d'y être au bon moment." : "Julien a perdu quelque chose ce matin. Où était-il, vers 10h45 ?";
  if (any('cancelled', 'crash') && !k.has('leak')) return "Comment Marc a-t-il su ? Le café est plein d'oreilles, vers 11h.";
  if (any('cancelled') && !any('rugby', 'lonely')) return "Marc n'est peut-être pas le problème. Que fait-il, l'après-midi ?";
  if (any('stranger', 'vouch') && !v.f.photo) return any('photo_what') ? "Talia cherche une photo. Qui sait où Claire travaille, et à quelle heure le soleil y entre ?" : "Talia ne te connaît pas encore. Qu'est-ce qu'elle cherche, aujourd'hui ?";
  if (any('goat') && !v.f.couple) return "Tu connais un petit secret sur le fromage. Quelqu'un aimerait peut-être le savoir avant 11h45.";
  return "Tu as tous les fils en main. Reprends la matinée, et fais simple : qui doit être où, et quand ?";
}

// ---------- How the day ended, for everybody ----------
export function epilogue(v) {
  const f = v.f;
  return [
    ['elodie', f.date ? "{E} a rendez-vous demain, à neuf heures, sous les arcades. Avec toi." : v.items.colis === 'elodie' ? "{E} a fini son cadre. <Elle|Il> s'est <endormie|endormi> en pensant à cette journée." : "{E} a mis son réveil à sept heures, pour appeler le transporteur."],
    ['julien', f.encore ? "Julien a joué la chanson. Il l'a encore dans la tête." : "Julien a rangé sa guitare sans jouer la chanson."],
    ['talia', f.photo ? "Talia a regardé sa photo dix fois avant de s'endormir." : "Talia a effacé cent vingt photos de pigeons."],
    ['henri', f.van_help === 'benoit' ? "Henri et Benoît se sont promis de recommencer l'an prochain." : f.van_help ? "Henri raconte à tout le monde {qu'un inconnu|qu'une inconnue} lui a sauvé la vie." : "Henri dort sur une planche, à cause de son dos."],
    ['benoit', f.couple ? "Benoît n'achètera plus jamais de fromage de chèvre. Il viendra quand même tous les jours." : "Benoît a donné un Cabécou à Claire. Comme tous les jeudis."],
    ['marc', f.marc_friend ? "Marc a chuchoté toute la soirée. Il n'avait jamais été aussi heureux." : f.leak ? "Marc est rentré tôt. Il n'a pas allumé la télé." : "Marc a regardé le match au café. Seul."],
    ['claire', f.party_on ? "La grand-mère de Claire n'a rien entendu. Ou alors, elle n'a rien dit." : "Claire a éteint les guirlandes, l'une après l'autre."]
  ];
}
export { time, encoreOk, invited };

// « Ce qui m'a échappé » : a question, never the answer. More precise each time the same thing goes wrong.
export const MISSED = {
  van: ["Henri a tout porté seul, ce matin. Qui devait l'aider ?", "Benoît avait promis d'être à la Porte Notre-Dame. Où était-il, à onze heures ?", "Un peu après onze heures, sous la Halle, quelqu'un retient Benoît. Et si quelqu'un lui rappelait sa promesse avant ?"],
  capo: ["Julien a perdu quelque chose, ce matin. Quoi, exactement ?", "Où était Julien entre dix heures quarante et dix heures cinquante ?", "Le banc du Carreyrou, vers onze heures. Il faut y être avant Mathilde."],
  crash: ["Comment Marc a-t-il su, pour la soirée ?", "Au café, vers onze heures dix, qui est assis juste à côté de Lucas ?", "Marc n'entend rien quand il parle. Et il y a un sujet qui le fait parler une demi-heure…"],
  colis: ["{E} est <rentrée|rentré> tôt. Qu'est-ce qu'<elle|il> attendait ?", "Qui a reçu une livraison, aujourd'hui ?", "Un petit paquet est arrivé avec le matériel du concert. L'atelier ferme à dix-sept heures…"],
  photo: ["Talia ne sait pas qui tu es. Qu'est-ce qu'elle a cherché toute la journée ?", "Il lui manque une photo. Qui connaît la lumière de chaque rue, à chaque heure ?", "Il te faut un endroit et une heure. Claire connaît l'un, Mathilde connaît l'autre. Écoute bien les chiffres."],
  vide: ["Talia voulait bien répondre de toi, mais tu avais les mains vides. Qu'est-ce qu'on apporte, chez des amis ?", "Le soir, tout est fermé. Qui vend quelque chose de bon, le matin ?", "Nadia, Claire et Benoît vendent leurs produits ce matin. Et {E} a ses préférences : Talia les connaît."],
  repas: ["Sur la table, {E} n'a pas trouvé ce qu'<elle|il> aime. Qu'est-ce que c'était ?", "Qui connaît les goûts de {E} ? Son amie Talia, peut-être. Et les commerçantes, sûrement.", "Il y a deux Cabécous, et plusieurs pains. Écoute bien les mots, et viens tôt : à midi, tout est parti."],
  perso: ["Sur le banc, tu n'avais rien à demander à {E}. À quel moment sort-<elle|il> de l'atelier ?", "Vers seize heures quinze, {E} prend cinq minutes devant la librairie.", "{E} a parlé à Sabine de quelqu'un de sa famille. De qui ?"]
};
