// Thursday in Monpazier: agendas, encounters and consequences.
// ⚠️ SPOILERS — this file is the whole mystery. Play first!
//
// Text markup: <x|y> = Élodie route | Bastien route · {m|f} = hero · {PLAYER} · {E} = Élodie / Bastien
// L(speaker, text, { g: glossary, learn: fact id, fx: effect, cue: [answer, wrong, wrong] })

const PC = 'place_cornieres', CAF = 'cafe_cornieres', RND = 'rue_notre_dame', PND = 'porte_notre_dame', RSJ = 'rue_saint_jacques';
const CAR = 'carreyrou', RJ = 'rue_justice', PAR = 'eglise_parvis', EGL = 'eglise_interieur', SOI = 'soiree_maison';
const h = (hh, mm = 0) => hh * 60 + mm;
const L = (who, text, o = {}) => ({ who, text, ...o });

import { buying, basket } from './shops.js';
import { drinking } from './cafe.js';
export const ATELIER = [RND, 862, 606];      // the workshop door
const HOME_N = [PND, 300, 640], HOME_S = [RJ, 1100, 585], HOME_RSJ = [RSJ, 860, 400];

// ---------- Facts the player can know. They survive every rewind. ----------
export const FACTS = {
  party: ['🏮', 'Une petite soirée ce soir', "Après le concert, Julien et ses amis se retrouvent à cinq ou six dans la cour de la grand-mère de Claire, rue de la Justice."],
  party_rule: ['🤫', 'Six personnes, pas une de plus', "La grand-mère de Claire prête sa cour à une condition : du calme. Si une bande débarque, c'est fini."],
  promise: ['📦', 'Benoît a promis', "Benoît a promis à Henri d'être à la Porte Notre-Dame à 11h15 pour décharger la sono."],
  recipe: ['🍄', 'Mathilde et ses recettes', "Lance Mathilde sur une recette et elle ne s'arrête plus. Un bon quart d'heure, minimum."],
  van: ['🚚', 'Le fourgon de 11h15', "Le matériel du concert arrive à la Porte Notre-Dame vers 11h15. Seul, Henri y passe plus d'une heure."],
  back: ['🩹', 'Le dos de Henri', "Henri a tout porté seul et s'est fait mal au dos. L'installation a pris un retard énorme."],
  leak: ['👂', 'Marc a tout entendu', "À 11h10 au café, Lucas parle de la soirée à Talia. À la table d'à côté, Marc n'en perd pas une miette."],
  adapter: ['🔌', "L'adaptateur, resté chez Hannah", "Il est sur le comptoir de la cuisine, à six mille kilomètres. Tu as dormi depuis : mardi est fermé, ta montre n'y va plus. Il faut en trouver un ici."],
  metal: ['🔩', 'Un bout de métal', "Un petit bout de métal traîne sur un banc du Carreyrou, vers onze heures. Il est sûrement à quelqu'un."],
  paquet: ['📦', 'Un petit paquet', "Un petit paquet est coincé entre les câbles du concert. Il n'a pas l'air d'aller avec le reste."],
  photo_what: ['📷', 'La photo qui manque', "Talia cherche une dernière photo : quelqu'un d'ici, au travail, dans une belle lumière."],
  photo_where: ['🥖', 'Le pain de demain', "L'après-midi, Claire pétrit le pain de demain. Elle a dit où. Tu t'en souviens ?"],
  photo_when: ['☀️', 'Dix minutes de soleil', "Mathilde l'a dit : le soleil n'entre au fournil que dix minutes par jour. À quelle heure, déjà ? Réécoute-la, si tu as un doute."],
  grandpere: ['🪵', 'Le grand-père de {E}', "C'est son grand-père qui a appris à {E} à regarder le bois."],
  vouch: ['🤝', 'Il faut que quelqu’un réponde de toi', "La cour est petite, et Claire a promis d'être prudente. Pour les nouveaux, c'est Talia qui décide."],
  stranger: ['🧍', '« Je ne sais pas qui tu es »', "Talia ne fera pas entrer {un inconnu|une inconnue} dans la cour. Il faudrait qu'elle ait une raison de te faire confiance."],
  drawer: ['🗄️', 'Le tiroir de Sabine', "Au village, tout ce qui se perd finit dans le tiroir de Sabine, à la librairie, rue Notre-Dame."],
  gout: ['🧀', 'Ce que {E} aime', "On t'a dit ce que {E} aime manger, le soir. Un fromage, mais pas n'importe lequel. Un pain, mais pas n'importe lequel. Et avec ça ?"],
  gift: ['🎁', 'Jamais les mains vides', "Tante Sylvie l'a dit : quand on est invité chez quelqu'un, on apporte quelque chose. Un fromage, du pain, des cèpes…"],
  crash: ['📣', 'Marc rameute ses copains', "Marc a appelé Didier : ce soir, ils débarquent à plusieurs dans la cour."],
  rugby: ['🏉', 'La demi-finale de 1998', "Marc peut parler une demi-heure de la demi-finale de 1998 contre Beaumont. Il suffit de lancer le sujet."],
  lonely: ['📱', 'Marc, tout seul', "Marc a laissé un message à sa sœur : les autres organisent des choses, et personne ne lui dit jamais rien."],
  song: ['🎸', 'Le morceau du rappel', "Julien a préparé un rappel : la chanson que {E} lui réclame depuis trois ans. Sans son capodastre, il ne peut pas la jouer."],
  capo_bench: ['🪨', 'Le banc du Carreyrou', "Julien a oublié son capodastre et sa partition sur le banc du Carreyrou, vers 10h50."],
  capo_lost: ['🔍', 'Julien cherche quelque chose', "Julien a perdu son capodastre — une petite pince en laiton pour sa guitare."],
  capo_sabine: ['🗄️', 'Dans le tiroir de Sabine', "Mathilde a trouvé une pince en métal et une partition sur un banc. Elle les a laissées à Sabine, à la librairie."],
  goat: ['🐐', 'Benoît déteste le chèvre', "Benoît achète un Cabécou tous les jeudis… et il a horreur du fromage de chèvre !"],
  benoit_nadia: ['🧀', 'Tous les jeudis, à 11h45', "Benoît passe chez Nadia chaque jeudi à la même heure. Nadia trouve ça curieux. Mathilde, pas du tout."],
  parcel_wait: ['✉️', '{E} attend un colis', "{E} attend depuis mardi un colis de feuilles d'or pour finir son cadre. Sans lui, <elle|il> ne peut pas terminer pour l'exposition."],
  parcel_found: ['📬', 'Un colis mal rangé', "Un petit colis est arrivé avec le matériel du concert. Sur l'étiquette : « {E} — Atelier, rue Notre-Dame »."],
  parcel_church: ['⛪', 'Parti avec les caisses', "Le petit colis du fourgon a suivi les caisses de sono jusque dans l'église."],
  char: ['📖', 'René Char', "{E} a fait mettre de côté un recueil de René Char chez Sabine."],
  worry: ['🖼️', 'Le cadre du XVIIIe', "{E} restaure un cadre ancien pour une exposition à Bordeaux et n'est pas <sûre|sûr> d'être à la hauteur."],
  left_early: ['🌙', "{E} est <rentrée|rentré> tôt", "Après le concert, {E} est <partie|parti> tout de suite : <elle|il> doit appeler le transporteur à la première heure pour son colis."],
  no_encore: ['🎼', 'Pas de rappel', "Il n'y a pas eu de rappel. Julien n'avait plus le cœur à la fête, et tout le monde est rentré."],
  cancelled: ['🚪', 'Soirée annulée', "Marc et ses copains ont débarqué sur la place en criant l'adresse. Claire a tout annulé."]
};

const near = (v, id, scene) => v.at(id, scene) && v.npcs[id].busyUntil <= v.t && !v.npcs[id].held;
export const encoreOk = (v) => Boolean(v.f.van_help) && v.items.capo === 'julien';
export const partyOk = (v) => encoreOk(v) && (!v.f.leak || v.f.marc_friend);
export const invited = (v) => v.f.party_on && v.f.vouched; // somebody has to answer for you, and it is Talia
// Something you may mention because somebody could have told you today, in this version of the day
export const couldKnow = (v) => ['el_gp', 'sa_worry', 'cw_el_gp'].some((id) => v.log.some((a) => a.a === 'topic' && a.id === id && a.t <= v.t)) || (v.enc.e_pause && v.enc.e_pause.line >= 3);
// What went wrong, in the order in which it makes sense to fix it
export const diagnose = (v) => [!v.f.van_help && 'van', v.items.capo !== 'julien' && 'capo', v.f.leak && !v.f.marc_friend && 'crash', !(v.items.colis === 'elodie' && v.f.parcel_at < h(17)) && 'colis', !v.f.photo && 'photo', !basket(v).length && 'vide'].filter(Boolean);
const tipOk = (v) => v.f.tip_h === 15 && v.f.tip_place === 'fournil';
// Talia goes exactly where you told her, exactly when you told her
const TIP_AT = { 13: h(12, 54), 15: h(14, 50), 16: h(15, 54), 17: h(16, 56) };
const TIP_TO = { fournil: [RSJ, 690, 540], stand: [PC, 625, 500], eglise: [EGL, 578, 502] };
const TIP_NO = { fournil: { 13: 'Treize heures, et personne. La porte est fermée.', 16: "Plus de soleil. C'est trop tard.", 17: 'Cinq heures. Plus personne, et plus de soleil.' }, stand: "L'étal est vide. Il n'y a rien à photographier, ici.", eglise: "Il fait trop sombre, ici. Ce n'est pas la bonne lumière." };
const tipSteps = Object.keys(TIP_AT).flatMap((H) => Object.keys(TIP_TO).map((P) => {
  const when = (v) => v.f.tip_h === Number(H) && v.f.tip_place === P; const right = H === '15' && P === 'fournil';
  return right ? { at: TIP_AT[H], to: TIP_TO[P], act: 'Attend la lumière', meet: 'e_photo', until: h(15, 25), if: when }
    : { at: TIP_AT[H], to: TIP_TO[P], act: 'Attend, son appareil à la main', if: when, on: (v) => { v.f.photo_rate = true; v.mutter('talia', typeof TIP_NO[P] === 'string' ? TIP_NO[P] : TIP_NO[P][H]); } };
}));
const staysUp = (v) => v.items.colis === 'elodie' && v.f.parcel_at < h(17);

// ================= AGENDAS =================
const agendas = {
  elodie: [
    { at: h(9), to: [PC, 582, 518], act: 'Flâne au marché avec Talia' },
    { at: h(10, 24), off: ATELIER, act: "À l'atelier", if: (v) => !v.f.met },
    { at: h(12, 20), to: [RND, 548, 532, -1], act: 'Passe à la librairie de Sabine', meet: 'e_librairie', until: h(12, 40) },
    { at: h(12, 41), off: ATELIER, act: "À l'atelier" },
    { at: h(16, 12), to: [RND, 548, 532, -1], act: 'Prend cinq minutes devant la librairie', meet: 'e_pause', until: h(16, 35) },
    { at: h(16, 24), off: ATELIER, act: "À l'atelier" },
    { at: h(19, 2), to: [EGL, 605, 502], act: "S'installe pour le concert" },
    { at: h(20, 45), to: [PC, 575, 528], act: 'Souffle un peu sous les lanternes', meet: 'e_adieu', until: h(21, 4) },
    { at: h(21, 0), off: ATELIER, act: '<Rentrée|Rentré>', if: (v) => !staysUp(v) && !v.f.rentree },
    { at: h(21, 6), off: ATELIER, act: '<Rentrée|Rentré>', if: (v) => !v.f.party_on && !v.f.rentree },
    { at: h(21, 4), to: [SOI, 900, 440, -1], act: 'Discute avec Talia sous les guirlandes', if: (v) => v.f.party_on && !v.f.rentree },
    { at: h(21, 32), to: [SOI, 1034, 424, -1], act: "Prend l'air sur le banc, près des bougies", if: (v) => v.f.party_on && !v.f.rate_repas && !v.f.rentree }
  ],
  talia: [
    { at: h(9), to: [PC, 528, 502], act: 'Photographie le marché' },
    { at: h(11, 1), to: [CAF, 850, 525, -1], act: 'Trie ses photos en terrasse' },
    { at: h(13, 45), to: [RND, 655, 585, -1], act: 'Cherche le bon angle sur l’église' },
    ...tipSteps,
    { at: h(14, 52), to: [PAR, 735, 640], act: 'Photographie des pigeons, sans y croire', if: (v) => v.f.tip_h !== 15 },
    { at: h(16, 40), to: [CAF, 850, 525, -1], act: 'Regarde ses photos de la journée' },
    { at: h(17, 14), to: [CAF, 850, 525, -1], act: 'Regarde ses photos de la journée', if: (v) => v.f.tip_h === 17 },
    { at: h(19), to: [EGL, 578, 502], act: 'Attend le concert' },
    { at: h(20, 45), to: [PC, 540, 540], act: 'Retrouve {E} sur la place' },
    { at: h(21, 5), off: HOME_S, act: 'Rentrée au gîte', if: (v) => !v.f.party_on },
    { at: h(21, 4), to: [SOI, 946, 422], act: 'Photographie les guirlandes', if: (v) => v.f.party_on }
  ].sort((a, b) => a.at - b.at),
  julien: [
    { at: h(9), to: [CAF, 885, 645, -1], act: 'Boit son café en écrivant des accords' },
    { at: h(10, 38), to: [CAR, 575, 562], act: 'Accorde sa guitare sur le banc', on: (v) => { v.f.julien_bench = true; } },
    { at: h(10, 52), to: [EGL, 640, 496], act: 'Répète seul dans la nef', on: (v) => { if (v.items.capo !== 'julien') v.f.capo_dropped = true; } },
    { at: h(11, 29), to: [CAR, 560, 566], act: 'Cherche partout autour du banc', walk: 'Court vers le Carreyrou', if: (v) => v.items.capo !== 'julien', on: (v) => {
      if (v.items.capo === 'banc') { v.items.capo = 'julien'; v.mutter('julien', "Ouf ! Il était là, sur le banc. Quelle tête en l'air !"); }
      else v.mutter('julien', "Mais… je l'avais posé là, sur ce banc ! Mon capodastre… et la partition du rappel !", 'capo_lost');
    } },
    { at: h(11, 44), to: [CAF, 760, 640, -1], act: 'Demande au café', if: (v) => v.items.capo !== 'julien', meet: 'e_capo_cafe', until: h(12, 5) },
    { at: h(12, 8), to: [EGL, 640, 496], act: 'Répète, sans grand enthousiasme' },
    { at: h(17, 58), to: [CAF, 760, 640], act: 'Cherche une veste', walk: 'Arrive en courant', meet: 'e_veste', until: h(18, 40) },
    { at: h(18, 14), to: [EGL, 640, 496], act: 'Accorde sa guitare, encore' },
    { at: h(20, 45), to: [PC, 625, 532, -1], act: 'Range sa guitare' },
    { at: h(21, 6), off: HOME_N, act: 'Rentré chez lui', if: (v) => !v.f.party_on },
    { at: h(21, 4), to: [SOI, 492, 614], act: 'Joue doucement près du feu', if: (v) => v.f.party_on }
  ],
  lucas: [
    { at: h(9), to: [CAF, 515, 535], act: 'Sert les cafés' },
    { at: h(9, 47), to: [CAF, 838, 640], act: 'Apporte un café à Julien', meet: 'e_projet', until: h(10) },
    { at: h(9, 56), to: [CAF, 515, 535], act: 'Sert les cafés' },
    { at: h(11, 8), to: [CAF, 808, 532], act: 'Prend la commande de Talia', meet: 'e_fuite', until: h(11, 22) },
    { at: h(11, 16), to: [CAF, 515, 535], act: 'Prépare le service de midi' },
    { at: h(11, 46), to: [CAF, 815, 648], act: 'Dresse les tables', if: (v) => v.items.capo !== 'julien' },
    { at: h(12, 4), to: [CAF, 515, 535], act: 'Court entre les tables du midi' },
    { at: h(17, 12), to: [CAF, 838, 640], act: 'Répète quelque chose à voix basse', meet: 'e_toast', until: h(17, 40) },
    { at: h(17, 24), to: [CAF, 515, 535], act: 'Essuie des verres' },
    { at: h(18, 0), to: [CAF, 815, 648], act: 'Installe la terrasse', meet: 'e_veste', until: h(18, 40) },
    { at: h(18, 16), to: [CAF, 515, 535], act: 'Sert les derniers cafés' },
    { at: h(20, 50), to: [PC, 588, 548], act: 'Fait une pause sur la place' },
    { at: h(21, 6), to: [CAF, 515, 535], act: 'Ferme le café', if: (v) => !v.f.party_on },
    { at: h(21, 4), to: [SOI, 684, 448, -1], act: 'Ouvre une bouteille de Pécharmant', if: (v) => v.f.party_on }
  ],
  claire: [
    { at: h(9), to: [PC, 625, 472], act: 'Vend ses tourtes de seigle' },
    { at: h(12, 4), to: [CAF, 795, 505], act: 'Déjeune avec Talia', meet: 'e_dejeuner', until: h(12, 25) },
    { at: h(13, 40), to: [RSJ, 745, 520, -1], act: 'Pétrit le pain de demain' },
    { at: h(16, 45), to: [CAF, 740, 628], act: 'Boit un café en vitesse', meet: 'e_invitation_marc', until: h(17) },
    { at: h(17, 12), off: HOME_S, act: 'Décore la cour' },
    { at: h(18, 55), to: [EGL, 552, 502], act: 'Attend le concert' },
    { at: h(20, 45), to: [PC, 660, 548, -1], act: 'Attend les autres' },
    { at: h(21, 7), off: HOME_S, act: 'Rentrée', if: (v) => !v.f.party_on },
    { at: h(21, 1), to: [SOI, 575, 488], act: 'Prépare la table', if: (v) => v.f.party_on }
  ],
  henri: [
    { at: h(9), to: [PAR, 608, 590, -1], act: 'Installe le chevalet du concert' },
    { at: h(9, 58), to: [PC, 712, 652, -1], act: 'Cherche un coup de main', meet: 'e_promesse', until: h(10, 15) },
    { at: h(10, 14), to: [PAR, 608, 590, -1], act: 'Vérifie ses listes' },
    { at: h(10, 56), to: [PND, 850, 665, -1], act: 'Guette le fourgon', meet: 'e_fourgon', until: h(11, 25), miss: "Onze heures vingt-cinq… Benoît m'a oublié. Bon. Eh bien, je vais tout porter moi-même.", missLearn: 'van', missIf: (v) => !v.f.van_help },
    { at: h(11, 26), to: [EGL, 740, 495, -1], act: 'Pose la première caisse', walk: 'Porte une caisse trop lourde', slow: 2.6, if: (v) => !v.f.van_help, on: (v) => { v.items.colis === 'porte' && (v.items.colis = 'eglise'); } },
    { at: h(11, 48), to: [PND, 850, 665, -1], act: 'Souffle un peu', slow: 1.6, if: (v) => !v.f.van_help },
    { at: h(12, 2), to: [EGL, 740, 495, -1], act: 'Se tient le dos', walk: 'Porte la dernière caisse', slow: 3, if: (v) => !v.f.van_help, on: (v) => { v.f.henri_dos = true; v.mutter('henri', "Aïe, mon dos ! Une heure pour deux caisses… On ne sera jamais prêts.", 'back'); } },
    { at: h(14, 20), to: [EGL, 700, 495, -1], act: 'Règle le son avec Julien' },
    { at: h(15, 4), to: [PAR, 608, 590, -1], act: 'Répète son discours', meet: 'e_discours', until: h(15, 40) },
    { at: h(16, 50), to: [EGL, 700, 495, -1], act: 'Compte les chaises' },
    { at: h(18, 58), to: [EGL, 790, 498, -1], act: 'Relit son discours', meet: 'e_pew_d', until: h(19, 26) },
    { at: h(20, 46), to: [CAF, 835, 525, -1], act: 'Se repose enfin' },
    { at: h(21, 6), to: [PC, 540, 540, -1], act: 'Fait un dernier tour', meet: 'e_retour', until: h(21, 28) },
    { at: h(22, 30), off: HOME_N, act: 'Rentré' }
  ],
  benoit: [
    { at: h(9), to: [PC, 670, 635], act: 'Vend ses cèpes sous la Halle' },
    { at: h(11, 7), to: [PND, 795, 678], act: 'Vient aider Henri', walk: 'File à la Porte Notre-Dame', if: (v) => v.enc.e_recette?.state !== 'done', skipAfter: h(11, 16), meet: 'e_fourgon', until: h(11, 24) },
    { at: h(11, 37), to: [RSJ, 655, 562, -1], act: 'Hésite devant la fromagerie', meet: 'e_fromage', until: h(12, 1) },
    { at: h(11, 53), to: [PC, 662, 640], act: 'Remballe ses paniers', meet: 'e_chevre', until: h(12, 6) },
    { at: h(13, 0), to: [CAF, 860, 645], act: 'Boit un verre de Pécharmant', meet: 'e_rugby', until: h(13, 25) },
    { at: h(14, 30), off: HOME_N, act: 'Dans les bois' },
    { at: h(15, 30), to: [PND, 795, 678], act: 'Revient des bois, un panier au bras', meet: 'e_bois', until: h(16, 5) },
    { at: h(15, 54), off: HOME_N, act: 'Chez lui' },
    { at: h(19), to: [PAR, 465, 612], act: "Discute devant l'église" },
    { at: h(19, 22), to: [EGL, 690, 600], act: 'Écoute le concert, debout au fond' },
    { at: h(20, 46), to: [PC, 712, 468], act: 'Marche à côté de Nadia', if: (v) => v.f.couple },
    { at: h(21, 6), to: [SOI, 640, 520], act: 'Goûte du chèvre. Par amour.', if: (v) => v.f.couple && v.f.party_on },
    { at: h(20, 46), to: [CAF, 495, 590], act: 'Boit un verre, seul', if: (v) => !v.f.couple }
  ],
  mathilde: [
    { at: h(9), to: [PC, 795, 485, -1], act: 'Fait le tour du marché' },
    { at: h(11, 2), to: [PC, 712, 655, -1], act: 'Revient voir Benoît', meet: 'e_recette', until: h(11, 9) },
    { at: h(11, 25), to: [CAR, 540, 572], act: 'Passe par le Carreyrou', on: (v) => {
      if (v.items.capo === 'banc') { v.items.capo = 'mathilde'; v.mutter('mathilde', 'Tiens ? Une pince en métal et une partition… Quelqu’un a oublié ça sur le banc.', 'capo_bench'); }
    } },
    { at: h(11, 30), to: [RND, 548, 540, -1], act: 'Passe voir Sabine', meet: 'e_trouvaille', until: h(11, 45) },
    { at: h(11, 46), to: [RSJ, 665, 540, -1], act: 'Achète son fromage', meet: 'e_commeres', until: h(12, 20) },
    { at: h(12, 30), off: HOME_RSJ, act: 'Cuisine chez elle' },
    { at: h(14, 54), to: [PC, 712, 655, -1], act: 'Raconte le village à des touristes', meet: 'e_visite', until: h(15, 20) },
    { at: h(15, 32), to: [PND, 850, 665, -1], act: 'Fait sa promenade', meet: 'e_bois', until: h(16, 5) },
    { at: h(15, 56), to: [RND, 585, 560], act: 'Regarde les vitrines' },
    { at: h(17), off: HOME_RSJ, act: 'Chez elle' },
    { at: h(18, 12), to: [RND, 548, 540, -1], act: 'Passe chercher Sabine', meet: 'e_cles', until: h(18, 50) },
    { at: h(18, 52), to: [EGL, 690, 640], act: 'Écoute le concert' },
    { at: h(20, 46), to: [PC, 505, 520], act: 'Commente la soirée' },
    { at: h(21, 30), off: HOME_RSJ, act: 'Rentrée' }
  ],
  sabine: [
    { at: h(9), to: [RND, 495, 517], act: 'Tient sa librairie' },
    { at: h(12, 46), to: [CAF, 745, 535], act: 'Déjeune en lisant' },
    { at: h(13, 55), to: [RND, 495, 517], act: 'Tient sa librairie' },
    { at: h(18, 55), to: [EGL, 765, 502, -1], act: 'Attend le concert' },
    { at: h(20, 46), to: [PC, 690, 470, -1], act: 'Profite de la nuit' },
    { at: h(21, 5), to: [SOI, 452, 470], act: 'Parle poésie près de la cheminée', if: (v) => v.f.party_on },
    { at: h(21, 10), off: ATELIER, act: 'Rentrée', if: (v) => !v.f.party_on }
  ],
  marc: [
    { at: h(9), to: [PND, 540, 662], act: 'Lit le journal à voix haute' },
    { at: h(10, 18), to: [PC, 592, 484], act: 'Vient aux nouvelles', meet: 'e_rien', until: h(10, 40) },
    { at: h(10, 42), to: [PND, 540, 662], act: 'Raconte sa vie aux livreurs' },
    { at: h(10, 58), to: [CAF, 795, 630, -1], act: 'Écoute les conversations des autres', if: (v) => !v.f.rugby },
    { at: h(11, 40), to: [CAF, 795, 630, -1], act: 'Écoute les conversations des autres', if: (v) => v.f.rugby }, // he has told his match to everybody first
    { at: h(14, 20), to: [RJ, 885, 615], act: 'Assis tout seul sur le banc', meet: 'e_message', until: h(16, 40) },
    { at: h(16, 38), to: [CAF, 795, 630, -1], act: 'Écoute les conversations des autres' },
    { at: h(20, 46), to: [PC, 558, 560], act: 'Débarque avec ses copains', if: (v) => v.f.leak && !v.f.marc_friend },
    { at: h(21, 8), to: [CAF, 795, 630, -1], act: 'Ne sait plus trop où se mettre', if: (v) => v.f.leak && !v.f.marc_friend },
    { at: h(21, 6), to: [SOI, 600, 545], act: 'Sert le vin à tout le monde, ravi', if: (v) => v.f.marc_friend && v.f.party_on }
  ],
  nadia: [
    { at: h(9), to: [RSJ, 608, 545], act: 'Tient sa fromagerie' },
    { at: h(13, 14), to: [CAF, 795, 630, -1], act: 'Rapporte un livre à Sabine', meet: 'e_livre', until: h(13, 50) },
    { at: h(13, 32), to: [RJ, 525, 620], act: 'Lit au soleil' },
    { at: h(16), to: [RSJ, 608, 545], act: 'Retourne ses fromages' },
    { at: h(18, 56), to: [EGL, 535, 502], act: 'Attend le concert' },
    { at: h(20, 46), to: [PC, 745, 462, -1], act: 'Regarde les lanternes' },
    { at: h(21, 6), to: [SOI, 605, 505], act: 'Découpe le Cabécou', if: (v) => v.f.couple && v.f.party_on },
    { at: h(21, 20), off: HOME_RSJ, act: 'Rentrée', if: (v) => !(v.f.couple && v.f.party_on) }
  ]
};

// ================= ENCOUNTERS =================
const encounters = [
  { id: 'e_marche', title: '{E} & Talia au marché', scene: PC, who: ['elodie', 'talia'], from: h(9, 55), to: h(10, 20), lines: [
    L('talia', "Alors, ce cadre ? Tu dors la nuit, au moins ?", { g: [['au moins', 'at least']] }),
    L('elodie', "Ça va, ça va. J'attends juste un colis. Il devait arriver mardi…", { learn: 'parcel_wait', g: [['un colis', 'a parcel'], ['il devait arriver', 'it was supposed to arrive', 'devoir in the imparfait: something planned that did not happen']] }),
    L('talia', "Et si tu prenais ta soirée, pour une fois ? Il y a le concert de Julien.", { g: [['pour une fois', 'for once'], ['si tu prenais', 'how about taking…', 'si + imparfait = a gentle suggestion']] }),
    L('elodie', "Le concert, promis. Après, on verra.", { g: [['on verra', "we'll see"]], cue: ['on verra', 'on y va', 'on arrive'] })
  ] },
  { id: 'e_projet', title: 'Julien & Lucas au café', scene: CAF, who: ['lucas', 'julien'], from: h(9, 47), to: h(10), lines: [
    L('lucas', "Voilà ton café. Alors, c'est toujours bon pour ce soir, après le concert ?", { g: [["c'est toujours bon", "is it still on?", 'toujours = still (here), not always']] }),
    L('julien', "Oui ! Dans la cour de la grand-mère de Claire. On sera cinq ou six, pas plus.", { learn: 'party', g: [['pas plus', 'no more than that']] }),
    L('lucas', "Et on n'en parle pas à Marc, hein…", { g: [["n'en parle pas", "don't mention it", 'en replaces « de la soirée »']], cue: ["on n'en parle pas", "on n'y pense pas", "on n'en veut pas"] }),
    L('julien', "Surtout pas ! Claire a promis à sa grand-mère : si ça fait du bruit, c'est fini.", { learn: 'party_rule', g: [['surtout pas', 'absolutely not!', 'surtout + pas: a false friend for "especially"']] })
  ] },
  { id: 'e_promesse', title: 'Henri & Benoît sous la Halle', scene: PC, who: ['henri', 'benoit'], from: h(9, 59), to: h(10, 15), lines: [
    L('henri', "Benoît ! Le fourgon de la sono arrive à onze heures et quart. Tu pourrais me donner un coup de main ?", { g: [['un coup de main', 'a helping hand'], ['le fourgon', 'the van']] }),
    L('benoit', "Bien sûr. Onze heures et quart, Porte Notre-Dame. J'y serai.", { learn: 'promise', g: [["j'y serai", "I'll be there", 'y = à la Porte Notre-Dame']], cue: ["j'y serai", "j'y suis", "j'en serai"] }),
    L('henri', "Je compte sur toi ! Tout seul, j'en ai pour plus d'une heure.", { learn: 'van', g: [['je compte sur toi', "I'm counting on you"], ["j'en ai pour", 'it will take me', 'en avoir pour + a length of time']] }),
    L('benoit', "Ne t'inquiète pas. Je n'oublie jamais rien, moi.", { g: [["ne t'inquiète pas", "don't worry"]] })
  ] },
  { id: 'e_rien', title: 'Marc & Claire au marché', scene: PC, who: ['marc', 'claire'], from: h(10, 20), to: h(10, 40), lines: [
    L('marc', "Salut Claire ! Alors, il se passe quoi, ce soir ?", { g: [['il se passe quoi', "what's going on?", 'Spoken form of « que se passe-t-il ? »']] }),
    L('claire', "Ce soir ? Euh… rien. Rien de spécial.", { g: [['rien de spécial', 'nothing special', 'rien + de + adjective']], cue: ['rien de spécial', 'rien du tout spécial', 'rien à spécial'] }),
    L('marc', "Ah. Rien, hein ? … Bon. Bah, bonne journée, alors.", { g: [['bah', 'well… (a small verbal shrug)']] }),
    L('claire', "(soupir) Je n'aime pas mentir, moi.", { g: [['mentir', 'to lie']] })
  ] },
  { id: 'e_tel_julien', title: 'Julien au téléphone', scene: CAR, who: ['julien'], from: h(10, 41), to: h(10, 51), lines: [
    L('julien', "Allô, maman ? Oui… Non, je n'ai pas le trac. Enfin… si, un peu.", { g: [['avoir le trac', 'to have stage fright'], ['si', 'yes (after a negative)', 'si contradicts a negative sentence']] }),
    L('julien', "Pour le rappel, je vais jouer LA chanson. Celle que {E} me réclame depuis trois ans.", { learn: 'song', g: [['le rappel', 'the encore'], ['réclame', 'keeps asking for']] }),
    L('julien', "Mince, il est déjà l'heure ? Je file, je t'embrasse !", { g: [['je file', "I'm off!"]], cue: ['je file', 'je fils', 'je fuis'], fx: (v) => { if (v.items.capo === 'julien' && !v.f.julien_range) v.items.capo = 'banc'; } })
  ] },
  { id: 'e_recette', title: 'Mathilde & Benoît : la recette', scene: PC, who: ['mathilde', 'benoit'], from: h(11, 2), to: h(11, 9), if: (v) => !v.f.benoit_remind, lasts: 23, lines: [
    L('mathilde', "Dites, Benoît, vos cèpes… vous les faites comment, vous ?", { g: [['vous les faites comment', 'how do you cook them?', 'faire = to cook, for a dish']] }),
    L('benoit', "Oh, tout simplement. Cinq minutes à la poêle, avec un peu d'ail.", { g: [['à la poêle', 'in a frying pan'], ["d'ail", 'garlic']] }),
    L('mathilde', "Cinq minutes ?! Mais c'est à Bordeaux, ça, malheureux ! Ici, on les laisse mijoter. Et on les brosse, jamais les laver !", { learn: 'recipe', g: [['malheureux', 'poor soul! (mock horror)'], ['mijoter', 'to simmer', 'Dordogne cooks them slowly, Bordeaux cooks them fast. People have feelings about this.'], ['brosse', 'brush (off the dirt)']], cue: ['jamais les laver', 'toujours les laver', 'surtout les laver'] }),
    L('mathilde', "Ensuite, vous prenez une poêle en fonte. Ma mère disait toujours…", { g: [['en fonte', 'cast iron'], ['disait toujours', 'always used to say', 'imparfait for habits']] }),
    L('benoit', "Madame Mathilde, c'est passionnant, mais quelle heure est-il ?", { g: [['passionnant', 'fascinating']] }),
    L('mathilde', "Attendez, attendez, je n'ai pas fini ! Le persil, maintenant…", { g: [['le persil', 'parsley']] })
  ], after: (v) => { v.mutter('benoit', "Onze heures vingt-cinq ?! Oh non… Henri !", 'promise'); }, cut: (v) => { if (v.t >= h(11, 7)) v.f.benoit_freed = true; } },
  { id: 'e_fuite', title: 'Lucas & Talia au café', scene: CAF, who: ['lucas', 'talia'], from: h(11, 9), to: h(11, 22), lines: (v) => [
    L('talia', "Un grand crème, s'il te plaît ! Et ce soir, c'est où, exactement ?", { g: [['un grand crème', 'a large milky coffee']] }),
    ...(v.f.lucas_warned ? [
      L('lucas', "(tout bas) Pas ici. Je te dirai après le concert.", { g: [['tout bas', 'in a whisper']] }),
      L('talia', "(tout bas) Ooh, top secret ! J'adore.", {})
    ] : [
      L('lucas', "Dans la cour de chez Claire ! Rue de la Justice, la porte en bois, tout au fond.", { learn: 'party', g: [['de chez Claire', "at Claire's place"], ['tout au fond', 'right at the end']] }),
      L('talia', "Parfait. Vers neuf heures, donc ?", { fx: (w) => { if (near(w, 'marc', CAF)) { w.f.leak = true; w.npcs.marc.act = 'Tend l’oreille'; } } }),
      L('lucas', "Neuf heures et quart. Et chut, c'est entre nous !", { learn: (w) => (w.f.leak ? 'leak' : null), g: [["c'est entre nous", "it's just between us"]], cue: ["c'est entre nous", "c'est contre nous", "c'est chez nous"] })
    ])
  ] },
  { id: 'e_tel_marc', title: 'Marc au téléphone', scene: CAF, who: ['marc'], from: h(11, 17), to: h(11, 40), if: (v) => v.f.leak, lines: [
    L('marc', "Allô, Didier ? Dis donc, j'ai un tuyau pour ce soir !", { g: [['un tuyau', 'a tip / inside information']], learn: 'leak' }),
    L('marc', "Une fête privée, rue de la Justice. Après le concert. Amène ton frère !", { learn: 'crash', g: [['amène', 'bring (a person)', 'amener for people, apporter for things']], cue: ['amène ton frère', 'apporte ton frère', 'emporte ton frère'] }),
    L('marc', "Invités ? Ben… presque. On verra bien leur tête !", { g: [['leur tête', 'the look on their faces']] })
  ] },
  { id: 'e_fourgon', title: 'Le fourgon de la sono', scene: PND, who: ['henri', 'benoit'], from: h(11, 15), to: h(11, 26), if: (v) => !v.f.van_help, lines: [
    L('benoit', "Me voilà ! Onze heures et quart, comme promis.", { g: [['me voilà', 'here I am!'], ['comme promis', 'as promised']] }),
    L('henri', "Tu me sauves la vie ! Prends la grande caisse, moi je prends les câbles.", { learn: 'van', g: [['tu me sauves la vie', "you're saving my life"]] }),
    L('benoit', "Et ce petit colis, là ? Ce n'est pas pour toi.", { g: [["ce n'est pas pour toi", "it isn't for you"]], learn: 'parcel_church' }),
    L('henri', "On verra ça plus tard ! Mets-le avec le reste, on n'a pas le temps.", { g: [['mets-le avec le reste', 'put it with the rest']], cue: ['plus tard', 'plus tôt', 'trop tard'] })
  ], after: (v) => { v.f.van_help = 'benoit'; if (v.items.colis === 'porte') v.items.colis = 'eglise'; v.redirect('henri', [{ to: [EGL, 740, 495, -1], act: 'Branche les câbles', walk: 'Porte les câbles' }]); v.redirect('benoit', [{ to: [EGL, 700, 520], act: 'Pose la grande caisse', walk: 'Porte la grande caisse' }]); } },
  { id: 'e_trouvaille', title: 'Mathilde & Sabine', scene: RND, who: ['mathilde', 'sabine'], from: h(11, 30), to: h(11, 45), lines: (v) => v.items.capo === 'mathilde' ? [
    L('mathilde', "Adieu Sabine ! Regardez ce que j'ai trouvé sur un banc, dans le Carreyrou.", { learn: 'capo_bench', g: [['adieu', 'hello! (south-west)', 'Not a dramatic farewell: in the south-west, older people say it for hello as well as goodbye.'], ["ce que j'ai trouvé", 'what I found']] }),
    L('sabine', "Une pince en métal… et une partition. Ça doit être à un musicien.", { g: [['ça doit être', 'it must be', 'devoir for a deduction']], cue: ['ça doit être', 'ça devait être', 'ça veut être'] }),
    L('mathilde', "Je vous le laisse ? Tout le monde passe chez vous.", { fx: (w) => { w.items.capo = 'sabine'; }, learn: 'capo_sabine', g: [['je vous le laisse', "shall I leave it with you?"]] }),
    L('sabine', "Je le mets dans mon tiroir. Si quelqu'un le réclame…", { learn: 'capo_sabine', g: [['mon tiroir', 'my drawer'], ['réclame', 'asks for / claims']] })
  ] : [
    L('mathilde', "Bonjour Sabine ! Rien de neuf ?", { g: [['rien de neuf', 'anything new? / nothing new']] }),
    L('sabine', "Rien du tout. C'est jeudi : tout le monde est au marché.", {}),
    L('mathilde', "Alors je file acheter mon fromage.", {})
  ] },
  { id: 'e_fromage', title: 'Benoît & Nadia, 11h45', scene: RSJ, who: ['benoit', 'nadia'], from: h(11, 44), to: h(12, 1), lines: (v) => v.f.nadia_sait ? [
    L('benoit', "Bonjour Nadia. Euh… un Cabécou, s'il vous plaît. Comme d'habitude.", { g: [["comme d'habitude", 'as usual']] }),
    L('nadia', "Benoît. On me dit que vous avez horreur du chèvre.", { g: [['avoir horreur de', "can't stand"]] }),
    L('benoit', "Ah. … Qui dit ça ?", {}),
    L('nadia', "Trois ans de Cabécou, Benoît. Pourquoi vous venez, alors ?", { g: [['trois ans de', 'three years of']] }),
    L('benoit', "… Pour vous, Nadia. Je viens pour vous.", { fx: (w) => { w.f.couple = true; } }),
    L('nadia', "Il vous en a fallu, du temps ! Venez donc m'attendre après le concert.", { g: [["il vous en a fallu, du temps", 'it certainly took you long enough!']] })
  ] : [
    L('benoit', "Bonjour Nadia. Euh… un Cabécou sec, s'il vous plaît. Comme d'habitude.", { learn: 'benoit_nadia', g: [["comme d'habitude", 'as usual']], cue: ["comme d'habitude", "comme d'habitant", 'comme une habitude'] }),
    L('nadia', basket(v).includes('sec') ? "Ah, le dernier est parti ce matin ! Un frais, alors ? Je vous le mets dans une poche ?" : "C'est le dernier de la journée ! Je vous le mets dans une poche ?", { g: [['une poche', 'a bag (south-west)', 'Elsewhere in France: un sac. Here « une poche » is the normal word in any shop.']] }),
    L('benoit', "C'est que… il est très… enfin, c'est très bon. Le fromage.", { g: [["c'est que", 'the thing is…']] }),
    L('nadia', "Et avec ceci ?", { g: [['et avec ceci', 'anything else?', 'What every French shopkeeper says']], cue: ['et avec ceci', 'et avec celui', 'et sans ceci'] }),
    L('benoit', "Rien. Enfin… non. Rien. Bonne journée, Nadia.", {})
  ] },
  { id: 'e_chevre', title: 'Benoît & Claire', scene: PC, who: ['benoit', 'claire'], from: h(11, 50), to: h(12, 6), if: (v) => !v.f.couple, lines: [
    L('benoit', "Tenez, Claire. Un Cabécou. Cadeau.", { g: [['cadeau', "it's a gift"]] }),
    L('claire', "Encore ? Vous ne voulez pas le garder pour vous ?", { g: [['garder', 'to keep']] }),
    L('benoit', "Ah non, merci. J'ai horreur du chèvre.", { learn: 'goat', g: [["j'ai horreur de", "I can't stand"]], cue: ["j'ai horreur du chèvre", "j'ai peur du chèvre", "j'ai envie de chèvre"] }),
    L('claire', "Mais… vous en achetez tous les jeudis !", { g: [['vous en achetez', 'you buy some', 'en = du chèvre']] }),
    L('benoit', "… Il fait beau, hein, aujourd'hui.", { g: [['hein', "right? / isn't it?"]] })
  ] },
  { id: 'e_capo_cafe', title: 'Julien & Lucas', scene: CAF, who: ['julien', 'lucas'], from: h(11, 46), to: h(12, 5), if: (v) => v.items.capo !== 'julien', lines: [
    L('julien', "Lucas ! Tu n'aurais pas vu mon capodastre ? Une petite pince en laiton.", { learn: 'capo_lost', g: [["tu n'aurais pas vu", "you wouldn't have seen…?", 'conditionnel passé, to ask softly'], ['en laiton', 'made of brass']] }),
    L('lucas', "Non, rien. Tu l'avais en partant ?", { g: [['en partant', 'when you left']] }),
    L('julien', "Je croyais, oui ! Sans ça, pas de rappel. Je ne peux pas la jouer, cette chanson.", { learn: 'song', g: [['sans ça', 'without that']], cue: ['pas de rappel', 'pas de rapport', 'pas de repas'] }),
    L('lucas', "Respire. Quelqu'un l'a forcément ramassé.", { g: [["l'a ramassé", 'picked it up'], ['forcément', 'necessarily / surely']] })
  ] },
  { id: 'e_commeres', title: 'Mathilde & Nadia', scene: RSJ, who: ['mathilde', 'nadia'], from: h(11, 50), to: h(12, 25), lines: (v) => [
    L('mathilde', v.f.couple ? "Je viens de croiser Benoît. Il sifflait ! Je ne l'avais jamais entendu siffler." : "J'ai croisé Benoît. Il avait encore son petit fromage à la main.", { g: [['croiser', 'to run into'], ...(v.f.couple ? [['siffler', 'to whistle']] : [])] }),
    L('nadia', v.f.couple ? "Il m'a enfin parlé, Mathilde." : "Tous les jeudis, à onze heures quarante-cinq. C'est curieux, non ?", { learn: v.f.couple ? null : 'benoit_nadia', g: [['enfin', 'at last']] }),
    L('mathilde', v.f.couple ? "Eh bien ! Il était temps. Tout le village le savait, sauf vous." : "Curieux ? Ma petite Nadia… il n'y a que vous pour ne rien voir !", { g: v.f.couple ? [['il était temps', 'about time!'], ['sauf', 'except']] : [["il n'y a que vous pour", 'only you could…']] }),
    L('mathilde', "Allez, je rentre. Mais à quinze heures, je ressors : le soleil entre dans le fournil de Claire. Dix minutes, et puis c'est fini.", { learn: 'photo_when', g: [['je ressors', "I'm going out again"], ['et puis c’est fini', "and then it's over"]], cue: ['à quinze heures', 'à treize heures', 'à cinq heures'] }),
    L('nadia', "Dix minutes ? Et Claire ne m'a jamais rien dit !", {})
  ] },
  { id: 'e_livre', title: 'Nadia & Sabine : la page quarante', scene: CAF, who: ['nadia', 'sabine'], from: h(13, 18), to: h(13, 50), lines: [
    L('nadia', "Sabine, je vous rapporte votre livre. Il y a… une petite tache.", { g: [['rapporte', "I'm bringing back"], ['une tache', 'a stain', 'Not « une tâche », with an accent: that is a task.']] }),
    L('sabine', "Une petite tache ? Nadia, la page quarante sent le chèvre !", { g: [['sent le chèvre', 'smells of goat cheese']] }),
    L('nadia', "Je suis désolée. Je lisais en travaillant.", { g: [['en travaillant', 'while working', 'en + -ant: two things at the same time']] }),
    L('sabine', "Gardez-le. Un livre qui sent le fromage, c'est un livre qui a vécu.", { g: [['qui a vécu', 'that has lived', 'vivre, past participle vécu']] }),
    L('nadia', "Merci ! Bon, moi, je vais au soleil. Claire, elle, va pétrir tout l'après-midi devant sa fenêtre, rue Saint-Jacques. La pauvre !", { learn: 'photo_where', g: [['pétrir', 'to knead'], ['tout l’après-midi', 'all afternoon']], cue: ['rue Saint-Jacques', 'rue Notre-Dame', 'rue de la Justice'] })
  ] },
  { id: 'e_dejeuner', title: 'Claire & Talia à table', scene: CAF, who: ['claire', 'talia'], from: h(12, 6), to: h(12, 30), lines: [
    L('claire', "{E} ne mange pas avec nous ?", {}),
    L('talia', "<Elle|Il> reste à l'atelier. Son colis n'est toujours pas arrivé, <elle|il> est <stressée|stressé>.", { learn: 'parcel_wait', g: [["n'est toujours pas arrivé", "still hasn't arrived"]] }),
    L('claire', "Et c'est quoi, dans ce colis ?", {}),
    L('talia', "Des feuilles d'or, pour finir le cadre. Sans ça, <elle|il> ne sortira pas ce soir, je <la|le> connais.", { learn: 'parcel_wait', g: [["des feuilles d'or", 'gold leaf'], ['ne sortira pas', "won't go out"]], cue: ["des feuilles d'or", "des feuilles d'ordre", 'des feuilles dehors'] }),
    L('talia', "Et toi, Claire, je peux te photographier au travail ? Il me manque une dernière photo, dans une belle lumière.", { learn: 'photo_what', g: [['il me manque', "I'm missing", 'Literally "it is missing to me"'], ['au travail', 'at work']] }),
    L('claire', "Moi ? Viens quand tu veux, mais il n'y a rien à voir !", { g: [["il n'y a rien à voir", "there's nothing to see"]] })
  ] },
  { id: 'e_librairie', title: '{E} & Sabine', scene: RND, who: ['elodie', 'sabine'], from: h(12, 23), to: h(12, 40), lines: (v) => [
    L('sabine', "{E} ! Votre René Char vous attend. Il est mis de côté.", { learn: 'char', g: [['mis de côté', 'put aside']] }),
    ...(v.items.colis === 'elodie' ? [
      L('elodie', "Merci Sabine ! Et vous savez quoi ? Mon colis est arrivé. Je vais pouvoir finir !", { learn: 'worry', g: [['je vais pouvoir', "I'll be able to"]] }),
      L('sabine', "Alors profitez de votre soirée. Vous l'avez méritée.", { g: [['méritée', 'earned / deserved']] })
    ] : [
      L('elodie', "Merci Sabine. Vous n'auriez pas vu passer un colis pour moi, par hasard ?", { learn: 'parcel_wait', g: [['par hasard', 'by any chance']] }),
      L('sabine', "Non, rien. C'est pour le cadre de Bordeaux ?", {}),
      L('elodie', "Oui. Il a deux cent cinquante ans, ce cadre. Et moi, j'ai peur de l'abîmer.", { learn: 'worry', g: [["l'abîmer", 'to damage it']], cue: ["j'ai peur de l'abîmer", "j'ai peur de l'abri", "j'ai hâte de l'abîmer"] }),
      L('sabine', "Ceux qui ont peur de l'abîmer sont ceux à qui il faut le confier.", { g: [['confier', 'to entrust']] })
    ])
  ] },
  { id: 'e_rugby', title: 'Marc & Benoît au comptoir', scene: CAF, who: ['marc', 'benoit'], from: h(13, 2), to: h(13, 30), lasts: 12, lines: [
    L('benoit', "Tu étais là, toi, en 98 ?", {}),
    L('marc', "Si j'étais là ?! La demi-finale contre Beaumont ! J'étais remplaçant !", { learn: 'rugby', g: [["si j'étais là", 'was I there?!'], ['remplaçant', 'substitute player']], cue: ["j'étais remplaçant", "j'étais remplacé", "j'étais replacé"] }),
    L('marc', "Il pleuvait, on perdait de deux points, et là…", { g: [['il pleuvait', 'it was raining', 'imparfait sets the scene, passé composé moves the story on']] }),
    L('benoit', "(à voix basse) Et c'est reparti pour une demi-heure…", { learn: 'rugby', g: [["c'est reparti pour", 'here we go again for…']] })
  ] },
  { id: 'e_essais', title: 'Julien & Henri : les essais', scene: EGL, who: ['julien', 'henri'], from: h(14, 22), to: h(15), lines: (v) => v.f.van_help ? (v.items.capo === 'julien' ? [
    L('henri', "Un, deux… Parfait ! On est en avance, pour une fois.", { g: [['en avance', 'early / ahead of time']] }),
    L('julien', "Alors on garde le rappel ! J'ai tout ce qu'il me faut.", { learn: 'song', g: [["tout ce qu'il me faut", 'everything I need']] }),
    L('henri', "Ce soir, ça va être beau.", {})
  ] : [
    L('henri', "Un, deux… Le son est parfait. Et ton rappel ?", {}),
    L('julien', "Pas sans mon capodastre. Je l'ai perdu ce matin.", { learn: 'capo_lost', g: [['pas sans', 'not without']] }),
    L('henri', "Dommage. Si tu le retrouves avant ce soir, préviens-moi !", { g: [['préviens-moi', 'let me know']] })
  ]) : [
    L('henri', "Rien n'est branché, j'ai le dos en compote et il est déjà deux heures et demie !", { learn: 'back', g: [['en compote', 'in pieces (like stewed fruit)']] }),
    L('julien', "Et les câbles des retours ? Ils sont où ?", { g: [['les retours', 'stage monitors']] }),
    L('henri', "Encore à la porte. On fera court, Julien. Pas de rappel.", { learn: 'no_encore', g: [['on fera court', "we'll keep it short"]], cue: ['on fera court', 'on fera cours', 'on fera la cour'] })
  ] },
  { id: 'e_photo', title: 'Talia & Claire devant le fournil', scene: RSJ, who: ['talia', 'claire'], from: h(14, 55), to: h(15, 30), if: tipOk, lines: [
    L('talia', "Ne bouge plus ! La farine dans la lumière, c'est magnifique.", { g: [['ne bouge plus', "don't move!"], ['la farine', 'flour']] }),
    L('claire', "Et moi, j'ai de la pâte plein les doigts. Ça pègue !", { g: [['plein les doigts', 'all over my fingers'], ['ça pègue', "it's sticky (south-west)", 'péguer = coller, from Occitan. You will not hear it in Paris.']] }),
    L('talia', "Justement ! C'est ça, ma photo. Ça fait une semaine que je la cherche.", { g: [['justement', 'exactly!'], ['ça fait une semaine que', "I've been … for a week", 'ça fait + time + que + present: still going on now']] }),
    L('claire', "Mais qui t'a dit de venir à cette heure-ci ?", { g: [['à cette heure-ci', 'at this time of day']] }),
    L('talia', "Quelqu'un qui écoute mieux que nous.", { g: [['mieux que nous', 'better than we do']] })
  ], after: (v) => { v.f.photo = true; } },
  { id: 'e_visite', title: 'Mathilde raconte le village', scene: PC, who: ['mathilde'], from: h(15), to: h(15, 20), crowd: [[662, 636], [640, 664], [678, 674], [610, 645]], lines: [
    L('mathilde', "Approchez, approchez ! Monpazier a été construit en 1284, par les Anglais.", { g: [['approchez', 'come closer'], ['a été construit', 'was built', 'Passive voice. And it is true: for the English king Edward I.']] }),
    L('mathilde', "Sous cette halle, on mesurait le blé. Mon arrière-grand-père y a même mesuré un éléphant.", { g: [['on mesurait le blé', 'people used to measure wheat', 'imparfait: a habit in the past'], ['mon arrière-grand-père', 'my great-grandfather']] }),
    L('mathilde', "Un éléphant, oui, monsieur. Il y avait un cirque. C'était en 1912. Ou en 1913.", { g: [['un cirque', 'a circus']] }),
    L('mathilde', "Et dans la rue Saint-Jacques, à quinze heures, le soleil entre par la petite fenêtre du fournil. Dix minutes, pas une de plus.", { learn: 'photo_when', g: [['le fournil', 'the bakehouse'], ['pas une de plus', 'not one more']], cue: ['à quinze heures', 'à cinq heures', 'à treize heures'] }),
    L('mathilde', "Ça, c'est vrai. L'éléphant, bon… Ma mère exagérait peut-être.", { g: [['exagérait', 'used to exaggerate']] })
  ] },
  { id: 'e_discours', title: 'Henri répète son discours', scene: PAR, who: ['henri'], from: h(15, 8), to: h(15, 40), lines: [
    L('henri', "« Mesdames et messieurs, c'est avec une immense joie… » Non. Trop long.", { g: [["c'est avec une immense joie", 'it is with great joy', 'The standard opening of every French speech']] }),
    L('henri', "« Cette église, construite il y a plus de sept cents ans… » Non plus.", { g: [['il y a plus de sept cents ans', 'more than seven hundred years ago', 'il y a + time = ago'], ['non plus', "that won't do either"]] }),
    L('henri', "Douze minutes ! Ma femme a raison : c'est dix de trop.", { g: [["c'est dix de trop", "that's ten too many"]], cue: ["c'est dix de trop", "c'est six de trop", "c'est dix trop tôt"] })
  ] },
  { id: 'e_bois', title: 'Benoît revient des bois', scene: PND, who: ['mathilde', 'benoit'], from: h(15, 32), to: h(16, 5), lines: [
    L('mathilde', "Tiens, Benoît ! Vous revenez des bois ? Vous étiez de quel côté ?", { g: [['de quel côté', 'on which side / whereabouts']] }),
    L('benoit', "Oh… par là-bas. Vers les arbres.", { g: [['par là-bas', 'over that way']] }),
    L('mathilde', "Des arbres, dans une forêt. Merci, c'est très précis.", { g: [['précis', 'accurate']] }),
    L('benoit', "À gauche. Ou à droite. Je marche sans regarder, moi.", { g: [['sans regarder', 'without looking', 'sans + infinitive']] }),
    L('mathilde', "Et ce panier plein, il s'est rempli tout seul ?", { g: [["s'est rempli tout seul", 'filled itself', 'tout seul = all by itself']], cue: ['tout seul', 'tout à l’heure', 'tout de suite'] })
  ] },
  { id: 'e_aveu', title: 'Claire & Nadia', scene: RSJ, who: ['claire', 'nadia'], from: h(16, 3), to: h(16, 38), lines: [
    L('nadia', "Ça ne va pas, Claire ? Tu n'as pas dit un mot.", { g: [['un mot', 'a word']] }),
    L('claire', "Tu sais, ce matin, j'ai menti à Marc. Je m'en veux un peu.", { g: [["je m'en veux", 'I feel bad about it', "s'en vouloir = to be annoyed with oneself"]], cue: ["je m'en veux", "je t'en veux", "je m'en vais"] }),
    L('nadia', "Il est gentil, au fond. Bruyant, mais gentil.", { g: [['au fond', 'deep down'], ['bruyant', 'noisy']] }),
    L('claire', "Je sais. C'est bien ça, le problème.", { g: [["c'est bien ça", "that's exactly it"]] })
  ] },
  { id: 'e_pause', title: '{E} & Sabine : cinq minutes', scene: RND, who: ['elodie', 'sabine'], from: h(16, 14), to: h(16, 35), lines: [
    L('sabine', "Cinq minutes, {E}. Buvez votre thé. Le cadre ne va pas s'envoler.", { g: [["s'envoler", 'to fly away']] }),
    L('elodie', "Il sent la cire, ce cadre. Comme l'atelier de mon grand-père.", { g: [['la cire', 'wax']] }),
    L('sabine', "Votre grand-père ? Il était peintre, non ?", { g: [['peintre', 'painter']] }),
    L('elodie', "Menuisier. C'est lui qui m'a appris à regarder le bois avant de le toucher.", { learn: 'grandpere', g: [['menuisier', 'carpenter'], ["m'a appris à", 'taught me to'], ['avant de le toucher', 'before touching it', 'avant de + infinitive']], cue: ['regarder le bois', 'garder le bois', 'boire du bois'] }),
    L('sabine', "Il serait fier de vous.", { g: [['il serait fier', 'he would be proud', 'conditionnel']] }),
    L('elodie', "Peut-être. J'aimerais bien.", { g: [["j'aimerais bien", "I'd like that"]] })
  ] },
  { id: 'e_message', title: 'Marc, seul sur son banc', scene: RJ, who: ['marc'], from: h(16, 20), to: h(16, 40), lines: (v) => [
    L('marc', "Salut frangine, c'est moi. Tu ne réponds pas, c'est pas grave.", { g: [['frangine', 'sis (slang for sister)']] }),
    L('marc', "Ici, ça va. Enfin… ils font un truc, ce soir. Personne ne m'a rien dit.", { learn: 'lonely', g: [["personne ne m'a rien dit", 'nobody told me anything', 'personne + ne + rien: French happily doubles them']] }),
    L('marc', "Je crois que je parle trop fort. C'est toujours pareil.", { learn: 'lonely', g: [["c'est toujours pareil", "it's always the same"]], cue: ['toujours pareil', 'toujours appareil', 'jamais pareil'] }),
    L('marc', "Bon. Rappelle-moi, si tu veux. Bisous.", {})
  ] },
  { id: 'e_invitation_marc', title: 'Claire & Marc', scene: CAF, who: ['claire', 'marc'], from: h(16, 46), to: h(17), if: (v) => v.f.claire_convaincue, lines: [
    L('claire', "Marc ? Ce matin, je t'ai menti. Il y a une petite soirée, chez ma grand-mère.", { g: [["je t'ai menti", 'I lied to you']] }),
    L('marc', "Ah. Oui, je… je suis au courant, en fait.", { g: [['être au courant', 'to know about it']] }),
    L('claire', "Viens. Mais seul, et doucement. Ma grand-mère dort juste au-dessus.", { g: [['au-dessus', 'upstairs / above']], fx: (v) => { v.f.marc_friend = true; } }),
    L('marc', "Seul. Doucement. Promis ! … J'apporte du vin ?", { g: [["j'apporte", "I'll bring (a thing)", 'apporter for things, amener for people']] })
  ] },
  { id: 'e_toast', title: 'Lucas répète quelque chose', scene: CAF, who: ['lucas', 'marc'], from: h(17, 14), to: h(17, 40), lines: (v) => v.f.marc_friend ? [
    L('lucas', "« Chers amis, ce soir… » Marc, écoute. C'est bien, ça ?", { g: [['chers amis', 'dear friends']] }),
    L('marc', "Trop long ! Regarde Julien, lève ton verre, et c'est tout.", { g: [['lève ton verre', 'raise your glass']] }),
    L('lucas', "Et si je pleure ?", {}),
    L('marc', "Alors je parlerai à ta place. Doucement.", { g: [['à ta place', 'for you / in your place']] })
  ] : [
    L('marc', "Tu parles tout seul, Lucas ? C'est quoi, ce papier ?", { g: [['tu parles tout seul', "you're talking to yourself"]] }),
    L('lucas', "Ça ? Euh… un discours. Pour le mariage de mon cousin.", { g: [['un discours', 'a speech']] }),
    L('marc', "Ton cousin ? Il est marié depuis dix ans !", { g: [['depuis dix ans', 'for ten years', 'depuis + present tense: it is still true']], cue: ['depuis dix ans', 'dans dix ans', 'il y a dix ans'] }),
    L('lucas', "… Oui. C'est pour fêter ça.", { g: [['fêter', 'to celebrate']] })
  ] },
  { id: 'e_veste', title: 'Julien cherche une veste', scene: CAF, who: ['julien', 'lucas'], from: h(18), to: h(18, 40), lines: [
    L('julien', "Lucas, tu n'aurais pas une veste ? La mienne a une tache. Sur le devant, bien sûr.", { g: [['la mienne', 'mine'], ['sur le devant', 'on the front']] }),
    L('lucas', "Prends la mienne. Elle est un peu grande.", {}),
    L('julien', "Un peu ?! On pourrait jouer à deux, là-dedans !", { g: [['à deux', 'two of us together'], ['là-dedans', 'in there']] }),
    L('lucas', "Remonte les manches. Un guitariste, on ne le regarde pas, on l'écoute.", { g: [['remonte les manches', 'roll up the sleeves']], cue: ['les manches', 'les mains', 'les marches'] }),
    L('julien', "Merci. Regarde mes mains : elles tremblent.", { g: [['tremblent', 'are shaking']] })
  ] },
  { id: 'e_cles', title: 'Les clés de Sabine', scene: RND, who: ['mathilde', 'sabine'], from: h(18, 14), to: h(18, 50), lines: [
    L('sabine', "Mathilde, c'est terrible. J'ai perdu mes clés.", {}),
    L('mathilde', "Vous ? Mais tout le monde vient chercher ses clés chez vous !", { learn: 'drawer', g: [['vient chercher', 'comes to collect']] }),
    L('sabine', "Justement. Qui garde les clés de celle qui garde les clés ?", { g: [['celle qui', 'the one who (f.)']] }),
    L('mathilde', "Vous avez regardé dans votre tiroir ?", { g: [['tiroir', 'drawer']], cue: ['dans votre tiroir', 'dans votre miroir', 'dans votre trou noir'] }),
    L('sabine', "… Ah. Elles sont là.", {})
  ] },
  // ---- In the pews, before the concert: you only hear the side you sit on ----
  { id: 'e_pew_g', title: 'À gauche : Talia & {E}', scene: EGL, near: 110, who: ['talia', 'elodie'], from: h(19, 3), to: h(19, 26), lines: (v) => v.f.photo ? [
    L('talia', "Tu vois {l'Américain|l'Américaine}, là-bas ? Ma plus belle photo, c'est grâce à {lui|elle}.", { g: [['grâce à', 'thanks to']] }),
    L('elodie', "{Il|Elle} t'a aidée ?", {}),
    L('talia', "{Il|Elle} a écouté les gens toute la journée. Ça, c'est rare.", {})
  ] : v.f.photo_rate ? [
    L('talia', "{L'Américain|L'Américaine} m'a mal renseignée. J'ai raté ma photo.", { learn: 'photo_what', g: [["m'a mal renseignée", 'gave me the wrong information'], ["j'ai raté", 'I missed']] }),
    L('elodie', "{Il|Elle} s'est {trompé|trompée}, c'est tout.", { g: [["s'est trompé", 'made a mistake'], ["s'est trompée", 'made a mistake']] }),
    L('talia', "Oui. {Il|Elle} a entendu, mais {il|elle} n'a pas écouté.", {})
  ] : [
    L('talia', "{Cet Américain|Cette Américaine}, là-bas… tu sais quelque chose {de lui|d'elle}, toi ?", {}),
    L('elodie', v.f.met ? "Pas vraiment. On a parlé cinq minutes, ce matin." : "Rien du tout. On ne s'est même pas parlé.", { g: [['même pas', 'not even']] }),
    L('talia', "Alors pas de surprise, ce soir. La cour est petite, et c'est moi qui réponds des invités.", { learn: 'vouch', g: [['je réponds de', 'I vouch for', 'répondre de quelqu’un = to vouch for someone'], ['réponds des invités', 'vouch for the guests']] })
  ] },
  { id: 'e_pew_d', title: 'À droite : Henri & Sabine', scene: EGL, near: 110, who: ['henri', 'sabine'], from: h(19, 3), to: h(19, 26), lines: (v) => v.f.discours === 'court' ? [
    L('sabine', "Vous avez votre discours, Henri ?", {}),
    L('henri', "Une phrase ! Une seule. On m'a bien conseillé.", { g: [["on m'a bien conseillé", 'I got good advice']] }),
    L('sabine', "C'est votre plus beau texte.", {})
  ] : [
    L('sabine', "Vous avez votre discours, Henri ?", {}),
    L('henri', "Six pages. J'ai seulement enlevé les blagues.", { g: [['enlevé', 'taken out'], ['les blagues', 'the jokes']] }),
    L('sabine', "Il fallait garder les blagues et enlever le reste.", { g: [['il fallait', 'you should have'], ['le reste', 'the rest']] })
  ] },
  // ---- After the concert ----
  { id: 'e_adieu', title: '{E} & Talia après le concert', scene: PC, who: ['elodie', 'talia'], from: h(20, 47), to: h(21, 4), lines: (v) => staysUp(v) ? [
    L('talia', v.f.encore ? "Tu as pleuré. Je t'ai <vue|vu>." : "Alors, ça t'a plu ?", { g: v.f.encore ? [] : [["ça t'a plu", 'did you like it?', 'plaire, past participle plu']] }),
    L('elodie', v.f.encore ? "Trois ans que je lui demande, cette chanson… Évidemment que j'ai pleuré." : "Beaucoup. J'attendais un rappel, mais bon.", { g: v.f.encore ? [['évidemment que', 'of course…']] : [] }),
    L('talia', "Et ton cadre ?", {}),
    L('elodie', "Fini ! Ce soir, je suis libre comme l'air.", { g: [["libre comme l'air", 'free as a bird']] })
  ] : [
    L('talia', "Tu restes un peu avec nous ?", {}),
    L('elodie', "Je ne peux pas. Mon colis n'est jamais arrivé. J'appelle le transporteur demain, à la première heure.", { learn: 'left_early', g: [['à la première heure', 'first thing in the morning']], cue: ['à la première heure', 'à la dernière heure', 'à la bonne heure'] }),
    L('talia', "Dommage… Bonne nuit, alors.", {})
  ] },
  { id: 'e_decision', title: 'Julien, Claire & Lucas', scene: PC, who: ['julien', 'claire', 'lucas'], from: h(20, 51), to: h(21, 4), lines: (v) => {
    if (v.f.leak && !v.f.marc_friend) return [
      L('marc', "Alors, les amis ! C'est par où, la fête ? Rue de la Justice, c'est ça ?!", { learn: 'crash', g: [["c'est par où", 'which way is it?']] }),
      L('claire', "Mais… qui t'a dit ça ? Et c'est qui, tous ces gens ?", {}),
      L('lucas', "Il était assis juste à côté, ce matin. C'est ma faute…", { learn: 'leak', g: [["c'est ma faute", "it's my fault"]] }),
      L('claire', "J'ai promis à ma grand-mère. Désolée, on annule.", { learn: 'cancelled', g: [['on annule', "we're cancelling"]] })
    ];
    if (!v.f.encore) return [
      L('claire', "On y va ? J'ai tout préparé dans la cour.", {}),
      L('julien', "Allez-y sans moi. Je n'ai pas joué le rappel. Je n'ai pas la tête à ça.", { learn: 'no_encore', g: [["je n'ai pas la tête à ça", "I'm not in the mood"]], cue: ["pas la tête à ça", "pas la tête en l'air", 'pas la fête à ça'] }),
      L('lucas', "Sans toi et sans guitare ? Non. Une autre fois.", { learn: 'no_encore', g: [['une autre fois', 'another time']] })
    ];
    return [
      L('claire', "Le rappel… Julien, j'en ai encore des frissons.", { g: [['des frissons', 'goosebumps']] }),
      L('julien', "On y va ? J'ai envie de jouer toute la nuit !", { g: [["j'ai envie de", 'I feel like']], fx: (w) => { w.f.party_on = true; } }),
      L('lucas', "Doucement, la grand-mère ! Allez, je prends le vin.", {})
    ];
  } },
  // ---- Two villagers talk over the day. They always start with the first thing that went wrong. ----
  { id: 'e_retour', title: 'Mathilde & Henri, sur la place', scene: PC, who: ['mathilde', 'henri'], from: h(21, 8), to: h(21, 28), lines: (v) => ({
    van: [
      L('henri', "J'ai tout porté seul, ce matin. Benoît avait promis de venir.", { learn: 'promise', g: [['avait promis', 'had promised']] }),
      L('mathilde', "Benoît ? Mais à onze heures, il était avec moi ! On parlait de cèpes…", { learn: 'recipe' }),
      L('henri', "Alors, c'est vous !", {})
    ],
    capo: [
      L('mathilde', "Julien n'a pas joué sa dernière chanson.", { learn: 'no_encore' }),
      L('henri', "Il a perdu une petite pince en métal, ce matin. Sans elle, rien.", { learn: 'capo_lost', g: [['une pince', 'a clip']] }),
      L('mathilde', "En métal ? … Mais j'ai trouvé ça, moi ! Sur un banc, dans le Carreyrou.", { learn: 'capo_bench' })
    ],
    crash: [
      L('mathilde', "Et toute cette bande, sur la place ! Qui les a prévenus ?", { g: [['prévenus', 'told / warned'], ['cette bande', 'that gang']] }),
      L('henri', "Marc, évidemment.", {}),
      L('mathilde', "Et qui a prévenu Marc ? Vers onze heures, il était au café. Et au café, il écoute tout.", { learn: 'leak' })
    ],
    colis: [
      L('mathilde', "{E} est <rentrée|rentré> bien tôt. Toujours cette histoire de colis ?", { learn: 'left_early' }),
      L('henri', "Un colis ? Tiens… Il y avait un petit paquet dans mon fourgon, ce matin. Il n'était pas pour moi.", { learn: 'paquet' }),
      L('mathilde', "Henri ! Et vous n'avez rien dit ?", {})
    ],
    vide: [
      L('mathilde', "{L'Américain|L'Américaine} n'est pas chez Claire ? Talia voulait bien, pourtant.", {}),
      L('henri', "Les mains vides ? Ah non. Chez Claire, chacun apporte quelque chose.", { learn: 'gift', g: [['les mains vides', 'empty-handed'], ['chacun', 'everybody / each person']] }),
      L('mathilde', "Et à cette heure-ci, tout est fermé. Il fallait y penser ce matin !", { g: [['il fallait y penser', 'you should have thought of it']] })
    ],
    photo: [
      L('henri', "{L'Américain|L'Américaine} n'est pas avec les autres ?", {}),
      L('mathilde', "Talia ne {le|la} connaît pas. Elle a cherché une photo toute la journée, et personne ne l'a aidée.", { learn: 'photo_what' }),
      L('henri', "Une photo de quoi ?", {})
    ]
  }[diagnose(v)[0]] || [
    L('mathilde', "Quelle journée, Henri !", {}),
    L('henri', "Tout a marché. Je ne comprends pas comment.", { g: [['tout a marché', 'everything worked', 'marcher = to walk, but also to work']] }),
    L('mathilde', "Quelqu'un a bien écouté, c'est tout.", {})
  ]) },
  // ---- In the courtyard ----
  { id: 'e_sante', title: 'Dans la cour', scene: SOI, who: ['claire', 'lucas'], from: h(21, 6), to: h(22), if: (v) => v.f.arrivee, lines: (v) => [
    L('lucas', "Allez, santé ! À Julien, et à son rappel !", { g: [['santé', 'cheers!']] }),
    ...(v.f.verres === 'deux' ? [L('claire', "Deux verres pour tout le monde ! On m'a apporté deux verres !", {}), L('lucas', "C'est ce qu'on m'a dit ! Bon… on partage.", { g: [['on partage', "we'll share"]] })] : v.f.verres === 'tard' ? [L('claire', "Doucement, avec ces verres : ils viennent d'arriver, et ils sont encore mouillés !", { g: [['mouillés', 'wet']] })] : v.f.verres === 'ok' ? [L('claire', "Douze verres, et à l'heure ! Merci au messager.", { g: [["à l'heure", 'on time'], ['messager', 'messenger']] })] : []),
    L('claire', v.f.marc_friend ? "Et à Marc, qui n'a pas crié une seule fois !" : v.f.couple ? "Et à Nadia et Benoît, qui ont mis trois ans !" : "Et à ma grand-mère, qui nous a laissé un tourin sur le feu !", { g: [['une seule fois', 'a single time'], ['un tourin', 'garlic and onion soup', 'The soup of the Périgord, served very late, when the party refuses to end.']] })
  ] },
  { id: 'e_banc', title: '{E} & Talia sous les guirlandes', scene: SOI, who: ['elodie', 'talia'], from: h(21, 10), to: h(21, 31), if: (v) => v.f.arrivee, lines: [
    L('talia', "{Il|Elle} est sympa, {ton Américain|ton Américaine}.", {}),
    L('elodie', "Ce n'est pas « mon » {Américain|Américaine}. … Mais oui.", {}),
    L('talia', "Va prendre l'air. Je te garde ton verre.", { g: [["prendre l'air", 'to get some fresh air']] })
  ] }
];

// ================= THE CLOCK =================
const clock = [
  [h(11, 15), (v) => { v.items.colis = 'porte'; v.f.van_here = true; }],
  [h(19, 30), (v) => { v.f.encore = encoreOk(v); v.f.concert = true; }]
];

// ================= WHAT THE PLAYER'S WORDS DO =================
// Somebody who says goodbye really goes: the words change the rails
const goesHome = (v) => { if (v.f.rentree || ![SOI, PC].includes(v.npcs.elodie.scene)) return; v.f.rentree = true; v.redirect('elodie', [{ off: ATELIER, act: '<Rentrée|Rentré>', walk: 'Rentre se coucher' }]); };
const backToWork = (v) => { if (v.npcs.elodie.scene === PC && v.t < h(11)) v.redirect('elodie', [{ off: ATELIER, act: "À l'atelier", walk: "Retourne à l'atelier" }]); };
const effects = {
  remind_benoit: (v) => { v.f.benoit_remind = true; },
  help_henri: (v) => {
    v.f.van_help = 'player'; if (v.items.colis === 'porte') v.items.colis = 'eglise';
    const n = v.npcs.henri; n.scene = EGL; n.x = 740; n.y = 495; n.mv = null; n.paused = null; n.act = 'Branche les câbles';
  },
  henri_parcel: (v) => { v.items.colis = 'player'; },
  tell_julien_bench: (v) => { v.redirect('julien', [{ to: [CAR, 560, 566], act: 'Regarde autour du banc', walk: 'Court vers le Carreyrou', on: (w) => { if (w.items.capo === 'banc') { w.items.capo = 'julien'; w.f.julien_ami = true; w.mutter('julien', "Il est là ! Tu avais raison !"); } else w.mutter('julien', "Rien… Il n'y est plus.", 'capo_lost'); } }]); },
  tell_julien_sabine: (v) => { v.redirect('julien', [{ to: [RND, 545, 545, -1], act: 'Parle à Sabine', walk: 'Court à la librairie', on: (w) => { if (w.items.capo === 'sabine') { w.items.capo = 'julien'; w.f.julien_ami = true; w.mutter('julien', "Merci Sabine ! Vous me sauvez !"); } else w.mutter('julien', "Elle n'a rien vu…", 'capo_lost'); } }, { at: h(12, 8), to: [EGL, 640, 496], act: 'Répète dans la nef' }]); },
  give_capo: (v) => { v.items.capo = 'julien'; v.f.julien_ami = true; },
  sabine_gives: (v) => { v.items.capo = 'player'; },
  warn_lucas: (v) => { v.f.lucas_warned = true; },
  rugby: (v) => { v.f.rugby = true; }, // whenever it is, he starts the match again for the delivery men, and his coffee waits
  ...drinking,
  sa_adapt: (v) => { v.f.adapter = true; },
  arrivee: (v) => { v.f.arrivee = true; }, // the evening starts when you come in, not before
  ...buying,
  el_tantpis: (v) => { v.f.rate_repas = true; v.redirect('elodie', [{ to: [SOI, 560, 600, -1], act: 'Écoute Julien près du feu', walk: 'Va écouter Julien' }]); },
  tip_fournil: (v) => { v.f.tip_place = 'fournil'; }, tip_stand: (v) => { v.f.tip_place = 'stand'; }, tip_eglise: (v) => { v.f.tip_place = 'eglise'; },
  tip_13: (v) => { v.f.tip_h = 13; }, tip_15: (v) => { v.f.tip_h = 15; }, tip_16: (v) => { v.f.tip_h = 16; }, tip_17: (v) => { v.f.tip_h = 17; },
  verres_ok: (v) => { v.f.verres = 'ok'; }, verres_deux: (v) => { v.f.verres = 'deux'; }, verres_tard: (v) => { v.f.verres = 'tard'; },
  courses_ok: (v) => { v.f.courses = 'ok'; }, courses_inv: (v) => { v.f.courses = 'non'; }, courses_deux: (v) => { v.f.courses = 'non'; },
  disc_merci: (v) => { v.f.discours = 'court'; }, disc_histoire: (v) => { v.f.discours = 'court'; }, disc_tout: (v) => { v.f.discours = 'long'; },
  vouch: (v) => { v.f.vouched = true; }, touche: (v) => { v.f.touche = true; }, refus: (v) => { v.f.refus = true; goesHome(v); },
  cl_cadeau: (v) => { v.f.cadeau_donne = true; },
  ju_range: (v) => { v.f.julien_range = true; if (v.items.capo === 'banc') v.items.capo = 'julien'; },
  marc_sorry: (v) => { v.f.marc_parle = true; },
  claire_marc: (v) => { v.f.claire_convaincue = true; v.f.claire_ami = true; },
  tell_nadia: (v) => { v.f.nadia_sait = true; },
  parcel_elodie: (v) => { v.items.colis = 'elodie'; v.f.parcel_at = v.t; v.f.elodie_ami = true; },
  met_elodie: (v) => { v.f.met = true; backToWork(v); },
  rude_elodie: (v) => { v.f.met = true; v.f.froid = true; backToWork(v); },
  talia_ami: (v) => { v.f.talia_ami = true; },
  claire_ami: (v) => { v.f.claire_ami = true; },
  elodie_ami: (v) => { v.f.elodie_ami = true; },
  cold: (v) => { v.f.froid_soir = (v.f.froid_soir || 0) + 1; if (v.f.froid_soir >= 2) goesHome(v); },
  b3_no: goesHome, el_reste: goesHome,
  date: (v) => { v.f.date = true; goesHome(v); }
};

// Is everybody who is coming already there, and sitting down?
export const allThere = (v) => ['claire', 'lucas', 'julien', 'talia', 'sabine', 'elodie', 'nadia', 'benoit', 'marc'].every((id) => {
  const n = v.npcs[id]; const comes = n.plan.find((s) => s.to?.[0] === SOI && (!s.if || s.if(v))); return !comes || v.at(id, SOI) || (id === 'elodie' && v.f.rentree);
});

// Answers that come from hearing something wrong: in story mode, your earlier self does not repeat them
export const MISTAKES = /^(tip_(stand|eglise|13|16|17)|verres_(deux|tard)|courses_(inv|deux)|rude_elodie|el_trop|cl_regle|disc_tout)$/;

export const THURSDAY = {
  id: 'thursday', start: h(9, 40), end: h(23, 30),
  items: { capo: 'julien', colis: null },
  agendas, encounters, clock, effects,
  taken: (v, item) => { if (item === 'capo') v.f.took_capo = true; }
};
