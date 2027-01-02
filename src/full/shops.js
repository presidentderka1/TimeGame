import { spent } from './cafe.js';
// The three stalls. What is left depends on the hour and on who came before you. ⚠️ SPOILERS
// Nobody warns you that you picked the wrong thing: you find out in the evening, like everyone else.
const h = (hh, mm = 0) => hh * 60 + mm;
const bag = (v) => v.f.bag || [];
// Benoît takes the last aged Cabécou at 11:45, unless he finally says what he really came for
const secSold = (v) => Boolean(!v.f.nadia_sait && v.enc.e_fromage && v.enc.e_fromage.line >= 1);
const morning = (v) => v.npcs.claire.scene === 'place_cornieres';
export const PRODUCTS = {
  frais: { shop: 'nadia', name: 'Un Cabécou frais', price: 3, text: 'Fait hier. Blanc, doux et crémeux.', en: 'A fresh Cabécou. Made yesterday: white, mild and creamy.', left: (v) => v.t < h(12, 40) || v.t > h(16) },
  sec: { shop: 'nadia', name: 'Un Cabécou sec', price: 4, text: "Affiné un mois. Petit, ferme, avec beaucoup de goût.", en: 'An aged Cabécou. Matured for a month: small, firm, full of flavour.', left: (v) => !secSold(v) && v.t < h(12, 40) },
  brebis: { shop: 'nadia', name: 'Une tomme de brebis', price: 9, text: 'Un fromage de montagne, au lait de brebis.', en: "A mountain cheese made from ewe's milk.", left: () => true },
  noisettes: { shop: 'nadia', name: 'Un sachet de noisettes', price: 5, text: 'Grillées, avec un peu de sel.', en: 'A bag of hazelnuts, roasted, with a little salt.', left: (v) => v.t < h(12, 40) },
  noix: { shop: 'nadia', name: 'Un sachet de noix', price: 5, text: 'Des noix du Périgord, déjà ouvertes.', en: 'A bag of Périgord walnuts, already shelled.', left: (v) => v.t < h(12, 10) },
  baguette: { shop: 'claire', name: 'Une baguette', price: 1, text: 'Dorée et croustillante.', en: 'A baguette, golden and crusty.', left: () => true },
  campagne: { shop: 'claire', name: 'Un pain de campagne', price: 4, text: 'Au levain, pour toute la semaine.', en: 'A sourdough country loaf, for the whole week.', left: () => true },
  seigle: { shop: 'claire', name: 'Une tourte de seigle', price: 6, text: 'Ronde, brune, encore tiède.', en: 'A rye loaf: round, brown, still warm.', left: (v) => morning(v) && v.t < h(11, 45) },
  tourtiere: { shop: 'claire', name: 'Une tourtière aux pommes', price: 8, text: 'Un dessert très fin, avec un peu d’armagnac.', en: 'An apple tourtière: a very thin, flaky dessert with a little Armagnac.', soon: (v) => v.t <= h(10, 15), left: (v) => morning(v) && v.t > h(10, 15) },
  chocolatine: { shop: 'claire', name: 'Une chocolatine', price: 2, text: 'Au beurre. Elle sort du four.', en: 'A chocolatine (pain au chocolat), made with butter, fresh from the oven.', left: (v) => morning(v) && v.t < h(10, 45) },
  cepes: { shop: 'benoit', name: 'Une livre de cèpes', price: 12, text: 'Ramassés ce matin, à six heures.', en: 'A pound of porcini, picked at six this morning.', left: (v) => v.t < h(10, 50) },
  girolles: { shop: 'benoit', name: 'Une livre de girolles', price: 10, text: 'Petites et jaunes, pour une omelette.', en: 'A pound of chanterelles: small and yellow, good in an omelette.', left: () => true }
};
export const PAIRING = ['sec', 'noix', 'seigle'];
export const SHOPS = {
  nadia: { title: 'La fromagerie de Nadia', vous: true, open: (v) => v.npcs.nadia.scene === 'rue_saint_jacques' },
  claire: { title: 'Le pain de Claire', vous: false, open: (v) => ['place_cornieres', 'rue_saint_jacques'].includes(v.npcs.claire.scene) && v.t < h(17) },
  benoit: { title: 'Les champignons de Benoît', vous: true, open: (v) => v.npcs.benoit.scene === 'place_cornieres' && v.t < h(13) }
};
// Cash only, until your phone has some battery again
export const purse = (v) => (v.f.adapter ? 40 : 20) - spent(v) - bag(v).reduce((s, id) => s + PRODUCTS[id].price, 0);
export const inStock = (v, id) => SHOPS[PRODUCTS[id].shop].open(v) && PRODUCTS[id].left(v) && !bag(v).includes(id);
export const perfect = (v) => PAIRING.every((id) => bag(v).includes(id));
export const basket = bag;
export const buying = Object.fromEntries(Object.keys(PRODUCTS).map((id) => [`buy_${id}`, (v) => { if (purse(v) >= PRODUCTS[id].price && !bag(v).includes(id)) v.f.bag = [...bag(v), id]; }]));
// How you close a purchase
export const CLOSING = [
  { tier: 'best', text: (vous) => `Je vais prendre ça, s'il ${vous ? 'vous' : 'te'} plaît. Ce sera tout !`, why: '« Je vais prendre… » and « ce sera tout » are what every customer around you says.' },
  { tier: 'good', text: (vous) => `J'aimerais acheter ceci, s'il ${vous ? 'vous' : 'te'} plaît.`, why: 'Polite and correct. At a counter, « acheter » is obvious, so nobody says it.' },
  { tier: 'bad', text: (vous) => `Je veux ça, s'il ${vous ? 'vous' : 'te'} plaît.`, why: '« Je veux » is too blunt in a shop, even with « s’il vous plaît ».' }
];
