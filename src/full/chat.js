// When you say something of your own and there is no online judge, people still answer, in keeping with what you said.
// [test, [tu, vous, English] ...]
const R = [
  [/au revoir|à (bient|plus|tout|ce soir|demain)|bonne (journ|soir|nuit)|ciao|salut !?$/i, [["À plus tard ! Et bonne journée.", "À plus tard ! Et bonne journée.", "See you later! And have a good day."], ["Oui, à bientôt ! Le village est petit.", "Oui, à bientôt ! Le village est petit.", "Yes, see you soon! It's a small village."]]],
  [/merci/i, [["De rien ! C'est normal.", "Je vous en prie, c'est normal.", "You're welcome! It's only natural."], ["Avec plaisir !", "Avec plaisir !", "My pleasure!"]]],
  [/pardon|désolé|excuse/i, [["Ce n'est pas grave du tout !", "Il n'y a pas de mal !", "No harm done!"]]],
  [/ça va|comment (vas|allez|tu vas|vous allez)|tu vas bien|vous allez bien/i, [["Ça va bien, merci ! Il fait beau, ça aide.", "Je vais bien, merci ! Il fait beau, ça aide.", "I'm well, thanks! The weather's nice, that helps."]]],
  [/\?|^(est-ce|qu|où|quand|comment|pourquoi|combien|tu |vous )/i, [["Bonne question ! Je ne sais pas trop, tu sais.", "Bonne question ! Je ne sais pas trop.", "Good question! I'm not really sure."], ["Ah, ça… il faut demander à tout le village !", "Ah, ça… il faut demander à tout le village !", "Ah, that… you'd have to ask the whole village!"]]],
  [/(beau|belle|joli|magnifique|super|génial|adore|aime|délicieu|bon\b|bonne\b)/i, [["Ça me fait plaisir d'entendre ça !", "Ça me fait plaisir d'entendre ça !", "I'm glad to hear that!"], ["Je suis d'accord avec toi !", "Je suis d'accord avec vous !", "I agree with you!"]]],
  [/bonjour|salut|coucou|bonsoir/i, [["Salut ! Tu parles bien français, dis donc.", "Bonjour ! Vous parlez bien français, dites donc.", "Hello! You speak good French, I must say."]]],
  [/^(oui|non|si|d'accord|ok|bien sûr)/i, [["D'accord, je vois.", "D'accord, je vois.", "All right, I see."]]]
];
const ELSE = [["Ah oui ? C'est intéressant, ça.", "Ah oui ? C'est intéressant, ça.", "Oh yes? That's interesting."], ["Je comprends. Tu t'exprimes bien !", "Je comprends. Vous vous exprimez bien !", "I understand. You express yourself well!"], ["Ha ! Je n'y avais jamais pensé.", "Ha ! Je n'y avais jamais pensé.", "Ha! I'd never thought of that."]];
export function smallReply(text, vous, n = 0) {
  const set = R.find(([re]) => re.test(text.trim()))?.[1] || ELSE; const r = set[n % set.length];
  return { text: r[vous ? 1 : 0], en: r[2] };
}
