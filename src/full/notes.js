// « Tu notes quoi ? » — after a scene you have just overheard: [right, wrong, wrong]. All three are plausible.
// when: some scenes change with the day; only ask when this is the version that was heard.
export const NOTES = {
  p_keys: { ok: "We're leaving tomorrow at exactly five.", no: ["We're leaving in five hours.", 'Aunt Sylvie has lost the adapter.'] },
  p_lesson: { ok: "« S'il vous plaît » is for asking, « voilà » is for handing something over.", no: ["« Voilà » is for asking, « s'il vous plaît » is for handing something over.", "« S'il vous plaît » is only used with close friends."] },
  e_marche: { ok: "{E} attend un colis en retard.", no: ["{E} a reçu un colis mardi.", "{E} ne veut pas aller au concert."] },
  e_projet: { ok: "Il y a une petite soirée ce soir, et c'est un secret.", no: ["Il y a une grande soirée ce soir, pour tout le village.", "La grand-mère de Claire fait la fête ce soir."] },
  e_promesse: { ok: "Benoît va aider Henri à 11h15.", no: ["Henri va aider Benoît à 11h15.", "Benoît ne peut pas aider Henri aujourd'hui."] },
  e_rien: { ok: "Claire ne dit pas la vérité à Marc.", no: ["Claire invite Marc ce soir.", "Marc ne veut pas sortir ce soir."] },
  e_tel_julien: { ok: "Julien prépare une chanson spéciale pour la fin du concert.", no: ["Julien ne veut plus jouer ce soir.", "Julien a écrit une chanson pour sa mère."] },
  e_recette: { ok: "Il ne faut pas laver les cèpes.", no: ["Il faut bien laver les cèpes avant de les cuire.", "Mathilde n'aime pas les cèpes."] },
  e_fourgon: { ok: "Il y a un petit colis qui n'est pas pour Henri.", no: ["Le petit colis est pour Benoît.", "Benoît est arrivé trop tard."] },
  e_trouvaille: { when: (v) => v.enc.e_trouvaille?.lines.length === 4, ok: "La pince en métal est maintenant chez Sabine.", no: ["La pince en métal est à Mathilde.", "Sabine a perdu sa pince en métal."] },
  e_fromage: { when: (v) => !v.f.nadia_sait, ok: "Benoît est très timide avec Nadia.", no: ["Benoît trouve le fromage trop cher.", "Nadia ne connaît pas Benoît."] },
  e_chevre: { ok: "Benoît achète un fromage qu'il déteste.", no: ["Claire déteste le fromage de chèvre.", "Benoît a acheté deux fromages."] },
  e_capo_cafe: { ok: "Julien a perdu un objet important pour sa guitare.", no: ["Julien a cassé sa guitare.", "Lucas a trouvé l'objet de Julien."] },
  e_dejeuner: { ok: "Sans son colis, {E} ne sortira pas ce soir.", no: ["{E} a reçu ses feuilles d'or.", "{E} n'aime pas Claire."] },
  e_librairie: { when: (v) => v.items.colis !== 'elodie', ok: "{E} a peur d'abîmer le cadre.", no: ["{E} a abîmé le cadre.", "{E} veut vendre le cadre."] },
  e_rugby: { ok: "Marc adore parler d'un vieux match de rugby.", no: ["Marc va jouer un match ce soir.", "Benoît a joué la demi-finale de 1998."] },
  e_photo: { ok: "Claire regrette d'avoir menti à Marc.", no: ["Claire est fâchée contre Marc.", "Talia trouve Marc méchant."] },
  e_message: { ok: "Marc se sent seul.", no: ["Marc est fâché contre sa sœur.", "Marc organise une soirée."] },
  e_fuite: { ok: "Marc a entendu parler de la soirée.", no: ["Talia ne veut pas venir à la soirée.", "Lucas invite Marc à la soirée."] }
};
