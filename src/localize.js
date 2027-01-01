// Dynamic French Gender Agreement & Romance Variant Transformer (v9.2)
// Supports Hero Gender (male / female) x Romance Preference (women = Élodie / men = Bastien)

export function getLoveInterestName(state) {
  return state?.romancePreference === 'men' ? 'Bastien' : 'Élodie';
}

export function isFemaleHero(state) {
  return state?.playerGender === 'female';
}

export function isBastienRoute(state) {
  return state?.romancePreference === 'men';
}

export function localizeText(rawText, state, { speakerNpcId = null, isChoice = false } = {}) {
  if (!rawText || typeof rawText !== 'string') return rawText || '';
  let txt = rawText.replace(/\{PLAYER\}/g, state?.displayName || 'Traveler');

  const femaleHero = isFemaleHero(state);
  const bastien = isBastienRoute(state);

  // 1. Romance Route: Élodie -> Bastien (grammatically exact French!)
  if (bastien) {
    const romancePairs = [
      ["à son amie Élodie", "à son ami Bastien"],
      ["son amie Élodie", "son ami Bastien"],
      ["l'atelier d'Élodie", "l'atelier de Bastien"],
      ["auprès d'Élodie", "auprès de Bastien"],
      ["à côté d'Élodie", "à côté de Bastien"],
      ["Élodie sur la place ? Elle avait l'air ravie", "Bastien sur la place ? Il avait l'air ravi"],
      ["Élodie ! Elle avait l'air ravie", "Bastien ! Il avait l'air ravi"],
      ["Élodie — elle vient chercher", "Bastien — il vient chercher"],
      ["Élodie est passée prendre son livre à midi, un peu tendue : on lui a confié la restauration d'un cadre doré du XVIIIe siècle pour une grande exposition à Bordeaux, et elle doute d'être à la hauteur", "Bastien est passé prendre son livre à midi, un peu tendu : on lui a confié la restauration d'un cadre doré du XVIIIe siècle pour une grande exposition à Bordeaux, et il doute d'être à la hauteur"],
      ["Élodie ! Elle te glisse", "Bastien ! Il te glisse"],
      ["juste à côté de Bastien ! Elle te glisse", "juste à côté de Bastien ! Il te glisse"],
      ["devant Élodie ! Moi c'est Talia, je voyage avec elle", "devant Bastien ! Moi c'est Talia, je voyage avec lui"],
      ["auprès d'Élodie à l'apéro ce soir, elle craque", "auprès de Bastien à l'apéro ce soir, il craque"],
      ["regarde le regard d'Élodie depuis la cour quand elle a vu", "regarde le regard de Bastien depuis la cour quand il a vu"],
      ["file la rejoindre sur le banc", "file le rejoindre sur le banc"],
      ["Va t'asseoir près d'elle sur le banc", "Va t'asseoir près de lui sur le banc"],
      ["Elle est à son atelier", "Il est à son atelier"],
      ["elle est à son atelier", "il est à son atelier"],
      ["pendant qu'elle s'éloigne", "pendant qu'il s'éloigne"],
      ["Élodie se retourne", "Bastien se retourne"],
      ["qu'elle avait l'air sympa", "qu'il avait l'air sympa"],
      ["qu'elle aime lire", "qu'il aime lire"],
      ["qu'Élodie passe", "que Bastien passe"],
      ["qu'Élodie adore", "que Bastien adore"],
      ["qu'Élodie se met", "que Bastien se met"],
      ["qu'Élodie craque", "que Bastien craque"],
      ["qu'Élodie t'invite", "que Bastien t'invite"],
      ["d'Élodie", "de Bastien"],
      ["d'Elodie", "de Bastien"],
      ["Élodie s'est refermée", "Bastien s'est refermé"],
      ["Élodie est restée sur la défensive", "Bastien est resté sur la défensive"],
      ["Elle a décliné pour demain en disant être débordée", "Il a décliné pour demain en disant être débordé"],
      ["Quand elle s'est confiée sur le stress", "Quand il s'est confié sur le stress"],
      ["l'a fait se sentir incomprise", "l'a fait se sentir incompris"],
      ["Quand Élodie s'est confiée", "Quand Bastien s'est confié"],
      ["Elle a poliment refusé", "Il a poliment refusé"],
      ["Quand elle a testé tes intentions", "Quand il a testé tes intentions"],
      ["Élodie redoute", "Bastien redoute"],
      ["ça l'a mise mal à l'aise", "ça l'a mis mal à l'aise"],
      ["Élodie a trouvé étrange", "Bastien a trouvé étrange"],
      ["Élodie a apprécié", "Bastien a apprécié"],
      ["Élodie a dit oui", "Bastien a dit oui"],
      ["Élodie n'a pas encore dit oui", "Bastien n'a pas encore dit oui"],
      ["Élodie t'a remarqué", "Bastien t'a remarqué"],
      ["elle t'attend sur le banc", "il t'attend sur le banc"],
      ["protectrice d'Élodie", "protectrice de Bastien"],
      ["protège Élodie", "protège Bastien"],
      ["Élodie", "Bastien"],
      ["Elodie", "Bastien"]
    ];
    for (const [a, b] of romancePairs) {
      if (txt.includes(a)) txt = txt.split(a).join(b);
    }

    if (speakerNpcId === 'elodie' && !isChoice) {
      const bastienSelf = [
        ["je suis attendue", "je suis attendu"],
        ["Désolée", "Désolé"],
        ["désolée", "désolé"],
        ["je suis toute à toi", "je suis tout à toi"],
        ["une imposteure", "un imposteur"],
        ["tu m'as espionnée", "tu m'as espionné"],
        ["vraiment débordée", "vraiment débordé"],
        ["rester concentrée", "rester concentré"],
        ["un peu refroidie", "un peu refroidi"]
      ];
      for (const [a, b] of bastienSelf) {
        if (txt.includes(a)) txt = txt.split(a).join(b);
      }
    }

    if (speakerNpcId === 'elodie' && isChoice) {
      txt = txt
        .replace(/tu es très douée/g, 'tu es très doué')
        .replace(/pas si mystérieuse/g, 'pas si mystérieux');
    }
  }

  // 2. Female Protagonist French Agreement
  if (femaleHero) {
    const heroFemPairs = [
      ["un jeune homme galant", "une jeune femme galante"],
      ["jeune homme", "jeune femme"],
      ["Jeune homme", "Jeune femme"],
      ["le voyageur américain", "la voyageuse américaine"],
      ["le voyageur dont", "la voyageuse dont"],
      ["le voyageur", "la voyageuse"],
      ["Bonjour monsieur", "Bonjour madame"],
      ["monsieur !", "madame !"],
      ["monsieur.", "madame."],
      ["monsieur,", "madame,"],
      ["mon pote", "mon amie"],
      ["salut l'ami", "salut l'amie"],
      ["Salut l'ami", "Salut l'amie"],
      ["Merci mec", "Merci"],
      ["T'es un chef", "T'es une cheffe"],
      ["tu étais génial", "tu étais géniale"],
      ["Tu es venu !", "Tu es venue !"],
      ["tu es venu à Monpazier", "tu es venue à Monpazier"],
      ["je suis venu aujourd'hui", "je suis venue aujourd'hui"],
      ["tu es prêt à écouter", "tu es prête à écouter"],
      ["dès que tu es prêt", "dès que tu es prête"],
      ["tu es invité", "tu es invitée"],
      ["vous êtes invité", "vous êtes invitée"],
      ["Pas encore invité", "Pas encore invitée"],
      ["Invité à la cour", "Invitée à la cour"],
      ["Toujours aussi curieux", "Toujours aussi curieuse"],
      ["tu es direct", "tu es directe"],
      ["vous avez l'air bienveillant", "vous avez l'air bienveillante"],
      ["comme un vrai Périgourdin", "comme une vraie Périgourdine"],
      ["je suis sûr que", "je suis sûre que"],
      ["un voyageur temporel", "une voyageuse temporelle"],
      ["pris en flagrant délit", "prise en flagrant délit"],
      ["un peu trop pressé", "un peu trop pressée"],
      ["t'a remarqué à la table", "t'a remarquée à la table"],
      ["t'a chaudement recommandé", "t'a chaudement recommandée"],
      ["ne joue pas au devin", "ne joue pas à la devineresse"]
    ];
    // Player lines address other people; NPC lines speak about the player
    const spokenToHero = ['monsieur', 'eune homme', 'mon pote', "alut l'ami", 'Merci mec', "T'es un chef"];
    const spokenByHero = ['je suis sûr que', "je suis venu aujourd'hui", 'pris en flagrant délit'];
    for (const [a, b] of heroFemPairs) {
      if (isChoice && spokenToHero.some((x) => a.includes(x))) continue;
      if (speakerNpcId && !isChoice && spokenByHero.includes(a)) continue;
      if (txt.includes(a)) txt = txt.split(a).join(b);
    }
  }

  return txt;
}

export function applyRomanceToWorldData(worldData, state) {
  if (!worldData?.npcs?.elodie) return;
  const el = worldData.npcs.elodie;
  const bastien = isBastienRoute(state);

  if (bastien) {
    el.name = 'Bastien';
    el.role = "Restaurateur d'art · En séjour à Monpazier";
    el.gender = 'MALE';
    el.voiceName = 'fr-FR-Chirp3-HD-Enceladus';
    el.portraitId = 'bastien';
    el.spriteSet = { idle: './assets/sprites/bastien_idle.webp?v=14' };
    el.personaHint = "Charming, warm, sharp-witted 26-year-old French male art restorer spending the week in Monpazier restoring an 18th-century frame for a Bordeaux exhibition; loves René Char poetry, acoustic guitar, and Périgord Cabécou with walnuts; guarded against passing summer flings.";
  } else {
    el.name = 'Élodie';
    el.role = "Restauratrice d'art · En séjour à Monpazier";
    el.gender = 'FEMALE';
    el.voiceName = 'fr-FR-Chirp3-HD-Leda';
    el.portraitId = 'elodie';
    el.spriteSet = { idle: './assets/sprites/elodie_idle.webp?v=14' };
    el.personaHint = "Charming, warm, sharp-witted 26-year-old French female art restorer spending the week in Monpazier restoring an 18th-century frame for a Bordeaux exhibition; loves René Char poetry, acoustic guitar, and Périgord Cabécou with walnuts; guarded against passing summer flings.";
  }

  if (worldData.npcs.talia) {
    worldData.npcs.talia.role = bastien
      ? 'Amie proche de Bastien · Photographe en voyage'
      : "Amie proche d'Élodie · Photographe en voyage";
  }
}
