// Between two songs, whoever you sit next to whispers something. Every seat is a different evening. ⚠️ SPOILERS
export const SEATS = { elodie: [618, 566], talia: [590, 560], sabine: [752, 560], henri: [792, 562], mathilde: [640, 655], claire: [556, 560], nadia: [530, 560] };
const ok = (v) => v.items.colis === 'elodie' && v.f.parcel_at < 17 * 60;
const encore = (v) => Boolean(v.f.van_help) && v.items.capo === 'julien';
const WHISPER = {
  elodie: (v) => ({ mood: 'warm', open: ok(v) ? "(tout bas) Chut… J'adore ce morceau. Ferme les yeux, tu vas voir." : "(tout bas) C'est beau… Mais je n'arrive pas à écouter. Je pense encore à mon colis.", learn: ok(v) ? null : 'parcel_wait', g: [["je n'arrive pas à", "I can't manage to"]], topics: [
    { id: 'cw_el_gp', tier: 'best', say: "Tu viens souvent écouter de la musique ?", reply: "Avec mon grand-père, oui. Il était menuisier, et il sifflait en regardant le bois. J'ai tout appris avec lui.", learn: 'grandpere', g: [['il sifflait', 'he used to whistle'], ['menuisier', 'carpenter']], why: 'A simple question about habits often opens a real memory.' },
    { id: 'cw_el_song', tier: 'good', say: "Tu attends une chanson en particulier ?", reply: "Oui ! Je la demande à Julien depuis trois ans. S'il la joue ce soir, je pleure.", learn: 'song', g: [['je la demande', 'I ask for it']] }
  ] }),
  talia: (v) => ({ mood: 'amused', open: v.f.photo ? "(tout bas) Ah, c'est toi ! Viens, je te garde une place. Tu l'as bien méritée." : "(tout bas) Ah… bonsoir. C'est libre, si tu veux.", g: [["tu l'as bien méritée", 'you really earned it']], topics: [
    { id: 'cw_ta_photo', tier: 'best', say: "Tu ne prends pas de photos, ce soir ?", reply: v.f.photo ? "Non. J'ai déjà ma plus belle photo de la semaine. Ce soir, j'écoute." : "Non. Je voulais quelqu'un du village, au travail, dans une belle lumière. Je n'ai rien trouvé.", learn: 'photo_what', g: [['ce soir, j’écoute', "tonight I'm listening"]] },
    { id: 'cw_ta_el', tier: 'good', say: "Et {E}, <elle|il> aime le concert ?", reply: ok(v) ? "Regarde son visage ! Son cadre est fini. Je ne <la|le> reconnais pas." : "<Elle|Il> regarde l'heure. Son colis n'est jamais arrivé, alors <elle|il> va partir tôt.", learn: ok(v) ? null : 'left_early', g: [["regarde l'heure", 'is checking the time']] }
  ] }),
  sabine: (v) => ({ mood: 'warm', open: "(tout bas) Un concert, c'est comme un livre : il ne faut pas parler pendant les belles pages.", g: [['pendant', 'during']], topics: [
    { id: 'cw_sa_capo', tier: 'best', say: "Julien a l'air triste, non ?", reply: v.items.capo === 'sabine' ? "Il a perdu quelque chose ce matin. Et moi, j'ai une petite pince en métal dans mon tiroir… Oh. Oh là là." : encore(v) ? "Triste ? Non, il a peur. Il nous prépare une surprise, je crois." : "Il a perdu quelque chose ce matin. Sans ça, il ne jouera pas sa dernière chanson.", learn: v.items.capo === 'sabine' ? 'capo_sabine' : encore(v) ? null : 'capo_lost', g: [['une petite pince', 'a little clip'], ["a l'air", 'looks / seems']] },
    { id: 'cw_sa_livre', tier: 'good', say: "Vous avez apporté un livre ?", reply: "Toujours. Celui-ci est pour {E}. René Char, pour les soirs où les mots manquent.", learn: 'char', g: [['les mots manquent', 'words fail you']] }
  ] }),
  henri: (v) => ({ mood: v.f.van_help ? 'warm' : 'annoyed', open: v.f.van_help ? "(tout bas) Vous entendez ce son ? Tout est parfait. Je peux enfin m'asseoir !" : "(tout bas) Ne regardez pas les câbles. J'ai tout porté seul, et j'ai très mal au dos.", learn: v.f.van_help ? null : 'back', g: [['je peux enfin', 'I can finally']], topics: [
    { id: 'cw_he_aide', tier: 'best', say: "Vous n'aviez personne pour vous aider ?", reply: v.f.van_help ? "Si, et ça change tout ! Seul, j'y serais encore." : "Benoît avait promis ! Onze heures et quart, Porte Notre-Dame. Il n'est jamais venu.", learn: v.f.van_help ? null : 'promise', g: [["j'y serais encore", "I'd still be at it"]] },
    { id: 'cw_he_colis', tier: 'good', say: "Tout était dans le fourgon, ce matin ?", reply: v.items.colis === 'elodie' || v.items.colis === 'player' ? "Oui, tout. Il y avait même un petit paquet en trop, mais vous vous en êtes occupé. Merci !".replace('occupé', '{occupé|occupée}') : "Oui, et même trop ! Il reste un petit paquet entre les câbles. Je ne sais pas à qui il est.", learn: v.items.colis === 'elodie' || v.items.colis === 'player' ? null : 'paquet', g: [['un petit paquet', 'a small package'], ['en trop', 'extra / too many']] }
  ] }),
  mathilde: (v) => ({ mood: 'amused', open: "(tout bas) D'ici, on voit tout le monde. C'est la meilleure place !", g: [["d'ici", 'from here']], topics: [
    { id: 'cw_ma_benoit', tier: 'best', say: "Et qu'est-ce qu'on voit ?", reply: v.f.couple ? "Benoît et Nadia ! Il lui a enfin parlé. Regardez-les : ils n'écoutent pas une note." : "Benoît, debout au fond. Il ne regarde pas les musiciens. Il regarde Nadia, depuis trois ans !", learn: v.f.couple ? null : 'benoit_nadia', g: [['au fond', 'at the back']] },
    { id: 'cw_ma_marc', tier: 'good', say: "Marc n'est pas là ?", reply: "Non. Personne ne lui a rien dit, le pauvre. Il parle fort, mais il est souvent seul.", learn: 'lonely', g: [['le pauvre', 'poor thing']] }
  ] }),
  claire: (v) => ({ mood: 'warm', open: "(tout bas) Si je m'endors, réveille-moi : je suis debout depuis quatre heures du matin !", g: [["si je m'endors", 'if I fall asleep'], ['debout', 'up']], topics: [
    { id: 'cw_cl_gift', tier: 'best', say: "Et après le concert, tu rentres dormir ?", reply: "Pas tout de suite… Ma grand-mère dit toujours : on n'arrive jamais chez des amis les mains vides.", learn: 'gift', g: [['les mains vides', 'empty-handed']] },
    { id: 'cw_cl_pain', tier: 'good', say: "Le pain de demain est prêt ?", reply: "Oui, je l'ai pétri cet après-midi, au fournil. À trois heures, il y a un soleil magnifique.", learn: 'photo_when', g: [["je l'ai pétri", 'I kneaded it'], ['le fournil', 'the bakehouse']] }
  ] }),
  nadia: (v) => ({ mood: 'amused', open: v.f.couple ? "(tout bas) Je n'entends rien du tout : mon cœur fait trop de bruit !" : "(tout bas) J'aime bien la musique. Mais je n'aime pas quand on me regarde.", g: [['trop de bruit', 'too much noise']], topics: [
    { id: 'cw_na_benoit', tier: 'best', say: "Qui est-ce qui vous regarde ?", reply: v.f.couple ? "Benoît ! Et maintenant, je sais pourquoi il achetait mon fromage." : "Benoît. Il achète un Cabécou tous les jeudis, et il rougit. C'est étrange, non ?", learn: 'benoit_nadia', g: [['il rougit', 'he blushes']] },
    { id: 'cw_na_gout', tier: 'good', say: "{E} aime aussi votre fromage ?", reply: "Oh oui ! Le Cabécou sec, toujours avec des noix. Et du pain de seigle, bien sûr.", learn: 'gout', g: [['des noix', 'walnuts'], ['le seigle', 'rye']] }
  ] })
};
export const whisper = (v, id) => WHISPER[id](v);
export const neighbours = (v) => Object.keys(SEATS).filter((id) => v.where(v.npcs[id]).scene === 'eglise_interieur');
export const HUSH = "Chut… La musique reprend.";
