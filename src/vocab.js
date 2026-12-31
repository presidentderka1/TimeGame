// Idiom-Aware Longest-Match-First French Tokenizer, Dictionary & 0/3 Organic Spaced Repetition

import { defineWordWithGemini } from './api.js';
import { saveProfile } from './state.js';

const DICT_CACHE_KEY = 'timegame_dict_cache_v1';

// 50+ Everyday Modern Spoken French Idioms & Multi-Word Expressions
export const CORE_IDIOMS = {
  "jeter un œil": { lemma: "jeter un œil", pos: "expression", meaning: "to take a quick look / check on", note: "Super common in spoken French: 'Je vais jeter un œil.'" },
  "jette un œil": { lemma: "jeter un œil", pos: "expression", meaning: "take a quick look", note: "Imperative or present form of 'jeter un œil'." },
  "du coup": { lemma: "du coup", pos: "expression", meaning: "so / as a result / therefore", note: "One of the most frequent spoken connectors in modern France." },
  "en fait": { lemma: "en fait", pos: "expression", meaning: "actually / in fact", note: "Used constantly to clarify or gently correct something." },
  "faire gaffe": { lemma: "faire gaffe", pos: "expression", meaning: "to watch out / be careful", note: "Natural casual alternative to 'faire attention'." },
  "fais gaffe": { lemma: "faire gaffe", pos: "expression", meaning: "watch out / be careful", note: "Casual spoken French among friends." },
  "quand même": { lemma: "quand même", pos: "expression", meaning: "still / even so / anyway / really", note: "Adds gentle emphasis, reassurance, or mild surprise." },
  "avoir la flemme": { lemma: "avoir la flemme", pos: "expression", meaning: "to feel too lazy / not feel up to it", note: "Very natural everyday slang in France." },
  "j'ai la flemme": { lemma: "avoir la flemme", pos: "expression", meaning: "I can't be bothered / I feel too lazy", note: "Everyday spoken French." },
  "pas grave": { lemma: "pas grave", pos: "expression", meaning: "no worries / it doesn't matter", note: "Short for 'ce n'est pas grave'." },
  "c'est pas grave": { lemma: "ne pas être grave", pos: "expression", meaning: "it's no big deal / don't worry about it", note: "Spoken French commonly drops the 'ne'." },
  "t'inquiète pas": { lemma: "ne t'inquiète pas", pos: "expression", meaning: "don't worry", note: "Everyday friendly reassurance (also shortened to just 't'inquiète')." },
  "t'inquiète": { lemma: "ne t'inquiète pas", pos: "expression", meaning: "don't worry / no sweat", note: "Very common spoken shortcut among peers." },
  "un coup de main": { lemma: "un coup de main", pos: "expression", meaning: "a helping hand", note: "Ex: 'Tu peux me donner un coup de main ?'" },
  "coup de main": { lemma: "un coup de main", pos: "expression", meaning: "a helping hand", note: "Friendly way to ask for or offer help." },
  "avoir du mal à": { lemma: "avoir du mal à", pos: "expression", meaning: "to have a hard time / struggle to", note: "Ex: 'J'ai du mal à me réveiller.'" },
  "du mal à": { lemma: "avoir du mal à", pos: "expression", meaning: "trouble / difficulty doing", note: "Very natural spoken phrasing." },
  "ça marche": { lemma: "ça marche", pos: "expression", meaning: "sounds good / deal / works for me", note: "The default way to agree to a plan in modern French." },
  "au fait": { lemma: "au fait", pos: "expression", meaning: "by the way", note: "Used when shifting topic or remembering a detail." },
  "à la bourre": { lemma: "être à la bourre", pos: "expression", meaning: "running late / behind schedule", note: "Casual everyday alternative to 'en retard'." },
  "n'importe quoi": { lemma: "n'importe quoi", pos: "expression", meaning: "nonsense / anything at all", note: "Context determines whether it means 'nonsense!' or 'just anything'." },
  "laisser tomber": { lemma: "laisser tomber", pos: "expression", meaning: "to drop it / forget about it / give up", note: "Everyday expression." },
  "laisse tomber": { lemma: "laisser tomber", pos: "expression", meaning: "forget it / never mind", note: "Casual imperative." },
  "se prendre la tête": { lemma: "se prendre la tête", pos: "expression", meaning: "to stress out / overthink", note: "Ex: 'Ne te prends pas la tête !'" },
  "te prends pas la tête": { lemma: "se prendre la tête", pos: "expression", meaning: "don't stress / don't overthink it", note: "Warm, reassuring colloquial French." },
  "un truc de fou": { lemma: "un truc de fou", pos: "expression", meaning: "something crazy / amazing", note: "Modern casual spoken French." },
  "bon courage": { lemma: "bon courage", pos: "expression", meaning: "good luck / hang in there", note: "Used when someone has a task, errand, or workday ahead." },
  "ça te dit": { lemma: "ça te dit", pos: "expression", meaning: "are you up for / how about...?", note: "Natural casual invitation." },
  "coup de fil": { lemma: "un coup de fil", pos: "expression", meaning: "a quick phone call", note: "Ex: 'Passer un coup de fil.'" },
  "au cas où": { lemma: "au cas où", pos: "expression", meaning: "just in case", note: "Often placed right at the end of a spoken sentence." },
  "tout à l'heure": { lemma: "tout à l'heure", pos: "expression", meaning: "earlier today / in a little while", note: "Means 'a bit ago' in past tense and 'later today' in future." },
  "ça ne fait rien": { lemma: "ça ne fait rien", pos: "expression", meaning: "it doesn't matter / never mind", note: "Polite reassurance." },
  "à peine": { lemma: "à peine", pos: "expression", meaning: "barely / hardly / just", note: "Ex: 'Je viens à peine d'arriver.'" },
  "en train de": { lemma: "être en train de", pos: "expression", meaning: "in the middle of doing", note: "How French expresses ongoing action right now." },
  "tout de suite": { lemma: "tout de suite", pos: "expression", meaning: "right away / immediately", note: "Very common in shops and cafés." },
  "il vaut mieux": { lemma: "valoir mieux", pos: "expression", meaning: "it's better to", note: "Polite way to recommend an option." },
  "vaut mieux": { lemma: "valoir mieux", pos: "expression", meaning: "better to", note: "Spoken shortening of 'il vaut mieux'." },
  "avoir envie de": { lemma: "avoir envie de", pos: "expression", meaning: "to feel like / want to", note: "Softer and more natural than 'vouloir'." },
  "ça dépend": { lemma: "ça dépend", pos: "expression", meaning: "it depends", note: "Everyday response." },
  "on dirait": { lemma: "on dirait", pos: "expression", meaning: "it looks like / sounds like", note: "Ex: 'On dirait que tu as oublié quelque chose.'" },
  "sans blague": { lemma: "sans blague", pos: "expression", meaning: "no kidding / seriously?", note: "Playful expression of surprise." },
  "ça y est": { lemma: "ça y est", pos: "expression", meaning: "that's it / all done / here we go", note: "Used constantly when finishing a task or realizing something." },
  "mettre la main sur": { lemma: "mettre la main sur", pos: "expression", meaning: "to get hold of / track down", note: "Ex: 'Impossible de mettre la main sur mon adaptateur.'" },
  "avoir raison": { lemma: "avoir raison", pos: "expression", meaning: "to be right", note: "Always uses 'avoir', never 'être'." },
  "tu as raison": { lemma: "avoir raison", pos: "expression", meaning: "you're right", note: "Warm agreement." },
  "à vrai dire": { lemma: "à vrai dire", pos: "expression", meaning: "to tell the truth / honestly", note: "Polite candid phrasing." },
  "en gros": { lemma: "en gros", pos: "expression", meaning: "basically / in short", note: "Super common when summarizing." },
  "bien sûr": { lemma: "bien sûr", pos: "expression", meaning: "of course", note: "Polite and natural." },
  "de toute façon": { lemma: "de toute façon", pos: "expression", meaning: "anyway / in any case", note: "Everyday spoken connector." },
  "au courant": { lemma: "être au courant", pos: "expression", meaning: "in the loop / aware of", note: "Ex: 'Tu es au courant pour midi ?'" },
  "prendre son temps": { lemma: "prendre son temps", pos: "expression", meaning: "to take one's time", note: "Natural advice." },
  "tenir au courant": { lemma: "tenir au courant", pos: "expression", meaning: "to keep someone posted", note: "Ex: 'Je te tiens au courant !'" },
  "à midi pile": { lemma: "à midi pile", pos: "expression", meaning: "at noon sharp", note: "'Pile' means 'on the dot / sharp'." },
  "midi pile": { lemma: "midi pile", pos: "expression", meaning: "noon sharp", note: "Everyday French time precision." },
  "d'accord": { lemma: "d'accord", pos: "expression", meaning: "okay / agreed", note: "Standard agreement." },
  "s'il vous plaît": { lemma: "s'il vous plaît", pos: "expression", meaning: "please (formal)", note: "Use with strangers, shopkeepers, and service staff." },
  "s'il te plaît": { lemma: "s'il te plaît", pos: "expression", meaning: "please (informal)", note: "Use with friends and peers." },
  "pas de souci": { lemma: "pas de souci", pos: "expression", meaning: "no problem", note: "Friendly everyday alternative to 'de rien'." },
  "avec plaisir": { lemma: "avec plaisir", pos: "expression", meaning: "gladly / with pleasure", note: "Warm and polished response." }
};

// Fast 0ms built-in modern vocabulary dictionary
export const CORE_WORDS = {
  "carrément": { lemma: "carrément", pos: "adverbe", meaning: "totally / definitely", note: "Enthusiastic everyday spoken agreement." },
  "valise": { lemma: "valise", pos: "nom f.", meaning: "suitcase", note: "Faire sa valise = to pack one's suitcase." },
  "adaptateur": { lemma: "adaptateur", pos: "nom m.", meaning: "power adapter", note: "Essential when traveling from the US to France." },
  "dossier": { lemma: "dossier", pos: "nom m.", meaning: "folder / file / reservation packet", note: "Used for travel paperwork, vouchers, or documents." },
  "réservation": { lemma: "réservation", pos: "nom f.", meaning: "booking / reservation", note: "Numéro de réservation = booking reference." },
  "référence": { lemma: "référence", pos: "nom f.", meaning: "reference number", note: "Often asked at shops, agencies, and pick-up counters." },
  "boulangerie": { lemma: "boulangerie", pos: "nom f.", meaning: "bakery", note: "Heart of every French neighborhood." },
  "marché": { lemma: "marché", pos: "nom m.", meaning: "market", note: "Monpazier's famous weekly market takes place every Thursday." },
  "cèpes": { lemma: "cèpe", pos: "nom m.", meaning: "porcini mushrooms", note: "Prized Périgord specialty in Dordogne!" },
  "girolles": { lemma: "girolle", pos: "nom f.", meaning: "chanterelle mushrooms", note: "Golden wild mushrooms sold under Monpazier's wooden halle." },
  "champignons": { lemma: "champignon", pos: "nom m.", meaning: "mushrooms", note: "Plural of champignon." },
  "halle": { lemma: "halle", pos: "nom f.", meaning: "covered market hall", note: "Historic open-sided timber market roof in French bastides." },
  "bastide": { lemma: "bastide", pos: "nom f.", meaning: "medieval planned grid town", note: "Monpazier (founded 1284) is one of France's best-preserved bastides." },
  "carnet": { lemma: "carnet", pos: "nom m.", meaning: "notebook / little guidebook", note: "Un carnet d'adresses = a little notebook of favorite spots." },
  "vol": { lemma: "vol", pos: "nom m.", meaning: "flight (also: theft)", note: "In travel context, 'ton vol' means your flight." },
  "demain": { lemma: "demain", pos: "adverbe", meaning: "tomorrow", note: "Demain matin = tomorrow morning." },
  "aujourd'hui": { lemma: "aujourd'hui", pos: "adverbe", meaning: "today", note: "Never split the apostrophe in aujourd'hui." },
  "quelqu'un": { lemma: "quelqu'un", pos: "pronom", meaning: "someone", note: "Everyday pronoun." },
  "dentiste": { lemma: "dentiste", pos: "nom", meaning: "dentist", note: "Rendez-vous chez le dentiste = dentist appointment." },
  "rendez-vous": { lemma: "rendez-vous", pos: "nom m.", meaning: "appointment / meet-up / date", note: "Used for both errands and meeting friends." },
  "horaire": { lemma: "horaire", pos: "nom m.", meaning: "schedule / opening hours", note: "Les horaires = opening hours." },
  "fermer": { lemma: "fermer", pos: "verbe", meaning: "to close", note: "Elle ferme à midi = she closes at noon." },
  "ferme": { lemma: "fermer", pos: "verbe", meaning: "closes", note: "Present tense of fermer." },
  "ouvert": { lemma: "ouvert", pos: "adjectif", meaning: "open", note: "Opposite of fermé." },
  "fermé": { lemma: "fermé", pos: "adjectif", meaning: "closed", note: "Used for shops and offices." },
  "récupérer": { lemma: "récupérer", pos: "verbe", meaning: "to pick up / collect / retrieve", note: "Very common verb for picking up orders, parcels, or friends." },
  "récupères": { lemma: "récupérer", pos: "verbe", meaning: "you pick up", note: "Present tense (tu)." },
  "imprimer": { lemma: "imprimer", pos: "verbe", meaning: "to print", note: "Imprimé = printed." },
  "enveloppe": { lemma: "enveloppe", pos: "nom f.", meaning: "envelope", note: "Une enveloppe jaune = a yellow envelope." },
  "comptoir": { lemma: "comptoir", pos: "nom m.", meaning: "counter / bar", note: "Derrière le comptoir = behind the counter." },
  "terrasse": { lemma: "terrasse", pos: "nom f.", meaning: "café patio / outdoor seating", note: "En terrasse = sitting outside at a café." },
  "allongé": { lemma: "café allongé", pos: "nom m.", meaning: "long espresso (americano-style)", note: "Classic French café order." },
  "noisette": { lemma: "café noisette", pos: "nom m.", meaning: "espresso with a dash of milk", note: "Named for its hazelnut color." },
  "croissant": { lemma: "croissant", pos: "nom m.", meaning: "croissant", note: "Morning staple." },
  "montre": { lemma: "montre", pos: "nom f.", meaning: "watch (also: shows)", note: "Ta montre = your watch." },
  "temps": { lemma: "temps", pos: "nom m.", meaning: "time / weather", note: "Can mean both time and weather depending on context." },
  "prêt": { lemma: "prêt", pos: "adjectif", meaning: "ready", note: "Tu es prêt ? = Are you ready?" },
  "prête": { lemma: "prêt", pos: "adjectif", meaning: "ready (f.)", note: "Feminine form of prêt." },
  "oublier": { lemma: "oublier", pos: "verbe", meaning: "to forget", note: "N'oublie pas = don't forget." },
  "oublié": { lemma: "oublier", pos: "verbe", meaning: "forgotten / forgot", note: "Past participle of oublier." },
  "presse": { lemma: "presser", pos: "verbe/nom", meaning: "rush / hurry (or newsstand)", note: "Rien ne presse = there's no rush." },
  "pressé": { lemma: "pressé", pos: "adjectif", meaning: "in a hurry", note: "Je suis un peu pressé = I'm in a bit of a hurry." },
  "bizarre": { lemma: "bizarre", pos: "adjectif", meaning: "weird / strange", note: "Very common in everyday conversation." },
  "sympa": { lemma: "sympa", pos: "adjectif", meaning: "nice / friendly / cool", note: "Short for sympathique; used everywhere in France." },
  "super": { lemma: "super", pos: "adjectif", meaning: "great / awesome", note: "Invariable everyday positive word." },
  "franchement": { lemma: "franchement", pos: "adverbe", meaning: "honestly / frankly", note: "Natural conversation starter." },
  "tranquille": { lemma: "tranquille", pos: "adjectif", meaning: "relaxed / calm / easygoing", note: "Very versatile spoken French word." },
  "conseil": { lemma: "conseil", pos: "nom m.", meaning: "tip / piece of advice", note: "Un bon conseil = a good tip." },
  "coin": { lemma: "coin", pos: "nom m.", meaning: "area / neighborhood / corner", note: "Dans le coin = around here / in the area." },
  "truc": { lemma: "truc", pos: "nom m.", meaning: "thing / stuff / tip", note: "Essential spoken French catch-all noun." },
  "boulot": { lemma: "boulot", pos: "nom m.", meaning: "work / job", note: "Casual everyday word for 'travail'." },
  "quartier": { lemma: "quartier", pos: "nom m.", meaning: "neighborhood / district", note: "Le café du quartier = the neighborhood café." },
  "voisin": { lemma: "voisin", pos: "nom m.", meaning: "neighbor", note: "Voisin (m.) / voisine (f.)." },
  "oncle": { lemma: "oncle", pos: "nom m.", meaning: "uncle", note: "Mon oncle = my uncle." },
  "voyage": { lemma: "voyage", pos: "nom m.", meaning: "trip / journey", note: "Bon voyage ! = Have a great trip!" },
  "partir": { lemma: "partir", pos: "verbe", meaning: "to leave / depart", note: "Je pars demain = I'm leaving tomorrow." },
  "pars": { lemma: "partir", pos: "verbe", meaning: "leave / am leaving", note: "Present tense of partir." },
  "arriver": { lemma: "arriver", pos: "verbe", meaning: "to arrive / to manage to", note: "J'arrive ! = I'm on my way!" },
  "attendre": { lemma: "attendre", pos: "verbe", meaning: "to wait (for)", note: "No 'for' needed in French: j'attends Camille." },
  "chercher": { lemma: "chercher", pos: "verbe", meaning: "to look for / pick up", note: "Passer chercher = to swing by and pick up." },
  "trouver": { lemma: "trouver", pos: "verbe", meaning: "to find / to think (opinion)", note: "Tu trouves ? = Do you think so?" },
  "penser": { lemma: "penser", pos: "verbe", meaning: "to think", note: "Je pense que = I think that." },
  "savoir": { lemma: "savoir", pos: "verbe", meaning: "to know (a fact / how to)", note: "Je ne sais pas (often 'je sais pas')." },
  "connaître": { lemma: "connaître", pos: "verbe", meaning: "to know (a person or place)", note: "Tu connais Monpazier ? = Do you know Monpazier?" },
  "connais": { lemma: "connaître", pos: "verbe", meaning: "know (person/place)", note: "Present tense of connaître." },
  "revenir": { lemma: "revenir", pos: "verbe", meaning: "to come back", note: "Revenir en arrière = to go back in time." },
  "vérifier": { lemma: "vérifier", pos: "verbe", meaning: "to check / verify", note: "Je vais vérifier = I'll check." },
  "prêter": { lemma: "prêter", pos: "verbe", meaning: "to lend", note: "Je te prête mon carnet = I'm lending you my notebook." },
  "prête": { lemma: "prêter", pos: "verbe", meaning: "lend / ready", note: "Context: 'je te prête' = I lend you; 'elle est prête' = she's ready." },
  "garder": { lemma: "garder", pos: "verbe", meaning: "to keep / hold onto", note: "Je te le garde de côté = I'll hold it aside for you." },
  "dernier": { lemma: "dernier", pos: "adjectif", meaning: "last / latest", note: "Le dernier adaptateur = the last adapter." },
  "dernière": { lemma: "dernier", pos: "adjectif", meaning: "last (f.)", note: "La dernière minute = the last minute." },
  "client": { lemma: "client", pos: "nom m.", meaning: "customer / client", note: "Client (m.) / cliente (f.)." },
  "code": { lemma: "code", pos: "nom m.", meaning: "code / number", note: "Code de confirmation = confirmation code." },
  "mail": { lemma: "mail", pos: "nom m.", meaning: "email", note: "Standard modern French word for email." },
  "message": { lemma: "message", pos: "nom m.", meaning: "text / message", note: "Envoyer un message = to send a text." },
  "salut": { lemma: "salut", pos: "interjection", meaning: "hi / bye (casual)", note: "Only use with friends/peers, not formal shopkeepers." },
  "bonjour": { lemma: "bonjour", pos: "interjection", meaning: "hello / good day", note: "Essential cultural rule in France: always say Bonjour before asking anything!" },
  "merci": { lemma: "merci", pos: "interjection", meaning: "thank you", note: "Merci beaucoup = thank you very much." },
  "excusez-moi": { lemma: "excuser", pos: "expression", meaning: "excuse me (formal)", note: "Polite way to get a stranger's attention." },
  "pardon": { lemma: "pardon", pos: "interjection", meaning: "sorry / excuse me", note: "Natural quick apology." },
  "zut": { lemma: "zut", pos: "interjection", meaning: "darn / shoot", note: "Mild, polite exclamation of annoyance." },
  "mince": { lemma: "mince", pos: "interjection", meaning: "oh shoot / darn", note: "Very natural everyday mild exclamation." },
  "pile": { lemma: "pile", pos: "adverbe", meaning: "sharp / exact / right on", note: "À midi pile = at noon sharp." },
  "vraiment": { lemma: "vraiment", pos: "adverbe", meaning: "really / truly", note: "Natural emphasis." },
  "surtout": { lemma: "surtout", pos: "adverbe", meaning: "especially / above all", note: "Surtout le jeudi = especially on Wednesdays." },
  "juste": { lemma: "juste", pos: "adverbe", meaning: "just / barely / fair", note: "Juste à temps = just in time." },
  "encore": { lemma: "encore", pos: "adverbe", meaning: "still / again / more", note: "Pas encore = not yet." },
  "déjà": { lemma: "déjà", pos: "adverbe", meaning: "already", note: "Tu es déjà là ? = You're here already?" },
  "toujours": { lemma: "toujours", pos: "adverbe", meaning: "always / still", note: "Toujours ouvert = still open." },
  "jamais": { lemma: "jamais", pos: "adverbe", meaning: "never / ever", note: "On ne sait jamais = you never know." },
  "peut-être": { lemma: "peut-être", pos: "adverbe", meaning: "maybe / perhaps", note: "Everyday adverb." },
  "bientôt": { lemma: "bientôt", pos: "adverbe", meaning: "soon", note: "À bientôt = see you soon." },
  "matin": { lemma: "matin", pos: "nom m.", meaning: "morning", note: "Ce matin = this morning." },
  "midi": { lemma: "midi", pos: "nom m.", meaning: "noon / lunchtime", note: "Avant midi = before noon." },
  "soir": { lemma: "soir", pos: "nom m.", meaning: "evening", note: "Ce soir = tonight." },
  "heure": { lemma: "heure", pos: "nom f.", meaning: "hour / time", note: "Quelle heure est-il ? = What time is it?" },
  "minute": { lemma: "minute", pos: "nom f.", meaning: "minute", note: "Cinq minutes = five minutes." },
  "jeudi": { lemma: "jeudi", pos: "nom m.", meaning: "Thursday", note: "Monpazier's real weekly market day!" },
  "mercredi": { lemma: "mercredi", pos: "nom m.", meaning: "Wednesday", note: "Midweek day." },
  "semaine": { lemma: "semaine", pos: "nom f.", meaning: "week", note: "La semaine prochaine = next week." },
  "maison": { lemma: "maison", pos: "nom f.", meaning: "house / home", note: "À la maison = at home." },
  "rue": { lemma: "rue", pos: "nom f.", meaning: "street", note: "Juste au bout de la rue = right down the street." },
  "place": { lemma: "place", pos: "nom f.", meaning: "town square / seat / room", note: "Place des Cornières = Monpazier's famous central square." },
  "arcades": { lemma: "arcade", pos: "nom f.", meaning: "stone arches / covered walkways", note: "Monpazier's iconic honey-stone arcades." },
  "photo": { lemma: "photo", pos: "nom f.", meaning: "photo", note: "Photos d'identité = passport photos." },
  "identité": { lemma: "identité", pos: "nom f.", meaning: "identity / ID", note: "Pièce d'identité = ID card/passport." },
  "location": { lemma: "location", pos: "nom f.", meaning: "rental", note: "Voiture de location = rental car." },
  "voiture": { lemma: "voiture", pos: "nom f.", meaning: "car", note: "Essential for exploring the Dordogne countryside." },
  "train": { lemma: "train", pos: "nom m.", meaning: "train", note: "Prendre le train = to take the train." },
  "avion": { lemma: "avion", pos: "nom m.", meaning: "airplane", note: "Prendre l'avion = to catch a flight." },
  "dormir": { lemma: "dormir", pos: "verbe", meaning: "to sleep", note: "Sleeping permanently locks in the day's timeline." },
  "sommeil": { lemma: "sommeil", pos: "nom m.", meaning: "sleep / sleepiness", note: "Avoir sommeil = to be sleepy." },
  "pause": { lemma: "pause", pos: "nom f.", meaning: "break", note: "Faire une pause = to take a break." },
  "café": { lemma: "café", pos: "nom m.", meaning: "coffee / café", note: "Un petit café = a quick coffee." },
  "thé": { lemma: "thé", pos: "nom m.", meaning: "tea", note: "Un thé = a tea." },
  "chaleur": { lemma: "chaleur", pos: "nom f.", meaning: "warmth / heat", note: "Il fait chaud dans le Sud-Ouest." },
  "soleil": { lemma: "soleil", pos: "nom m.", meaning: "sun", note: "Au soleil = in the sun." },
  "histoire": { lemma: "histoire", pos: "nom f.", meaning: "story / history / matter", note: "C'est toute une histoire = it's a whole story." },
  "secret": { lemma: "secret", pos: "nom m.", meaning: "secret", note: "Garder un secret = to keep a secret." },
  "chance": { lemma: "chance", pos: "nom f.", meaning: "luck", note: "Quelle chance ! = How lucky!" },
  "erreur": { lemma: "erreur", pos: "nom f.", meaning: "mistake / error", note: "Une petite erreur = a small mistake." },
  "solution": { lemma: "solution", pos: "nom f.", meaning: "solution", note: "Trouver une solution = to find a solution." },
  "problème": { lemma: "problème", pos: "nom m.", meaning: "problem", note: "Aucun problème = no problem at all." },
  "temps-là": { lemma: "ce temps-là", pos: "expression", meaning: "that time", note: "À ce temps-là." },
  "gens": { lemma: "gens", pos: "nom pl.", meaning: "people", note: "Les gens du coin = the locals." },
  "monde": { lemma: "monde", pos: "nom m.", meaning: "world / crowd of people", note: "Il y a du monde = it's busy/crowded." },
  "cèpe": { lemma: "cèpe", pos: "nom m.", meaning: "porcini mushroom", note: "King of Périgord mushrooms in Dordogne." },
  "girolle": { lemma: "girolle", pos: "nom f.", meaning: "chanterelle mushroom", note: "Golden wild mushroom with an apricot-like aroma." },
  "poêlée": { lemma: "poêlée", pos: "nom f.", meaning: "pan-fried dish / sauté", note: "Une poêlée de cèpes à l'ail et au persil." },
  "persil": { lemma: "persil", pos: "nom m.", meaning: "parsley", note: "Classic pairing with garlic and cèpes." },
  "ail": { lemma: "ail", pos: "nom m.", meaning: "garlic", note: "Pronounced like 'eye'." },
  "panier": { lemma: "panier", pos: "nom m.", meaning: "basket", note: "Un panier d'osier = a wicker market basket." },
  "étal": { lemma: "étal", pos: "nom m.", meaning: "market stall", note: "Plural: des étals." },
  "tourte": { lemma: "tourte", pos: "nom f.", meaning: "round country sourdough loaf (or pie)", note: "Une tourte de seigle = traditional round rye loaf in southwest France." },
  "seigle": { lemma: "seigle", pos: "nom m.", meaning: "rye", note: "Pain de seigle = rye bread." },
  "baguette": { lemma: "baguette", pos: "nom f.", meaning: "baguette", note: "Une tradition = artisanal baguette." },
  "tradition": { lemma: "baguette tradition", pos: "nom f.", meaning: "artisanal sourdough-style baguette", note: "Ask for 'une tradition bien cuite' (well-baked) or 'pas trop cuite'." },
  "fournée": { lemma: "fournée", pos: "nom f.", meaning: "fresh batch out of the oven", note: "La prochaine fournée sort dans dix minutes." },
  "croûte": { lemma: "croûte", pos: "nom f.", meaning: "crust", note: "Une croûte bien dorée = a golden crispy crust." },
  "concert": { lemma: "concert", pos: "nom m.", meaning: "concert", note: "Le concert de ce soir à l'église." },
  "église": { lemma: "église", pos: "nom f.", meaning: "church", note: "L'Église Saint-Dominique sits just off Place des Cornières." },
  "acoustique": { lemma: "acoustique", pos: "nom f. / adj.", meaning: "acoustics / acoustic", note: "L'acoustique de l'église est incroyable." },
  "affiche": { lemma: "affiche", pos: "nom f.", meaning: "poster / flyer", note: "Coller une affiche = to put up a poster." },
  "carreyrou": { lemma: "carreyrou", pos: "nom m.", meaning: "narrow medieval alley (Occitan/Périgord)", note: "Monpazier's famous 2-meter alleys between bastide blocks." },
  "cornières": { lemma: "cornière", pos: "nom f.", meaning: "covered stone arcade", note: "Place des Cornières = the iconic arcaded heart of Monpazier." },
  "habitué": { lemma: "habitué", pos: "nom m.", meaning: "regular (at a café or market)", note: "Habitué (m.) / habituée (f.)." },
  "apéro": { lemma: "apéritif", pos: "nom m.", meaning: "pre-dinner drinks & snacks", note: "Prendre l'apéro = one of France's greatest social rituals." },
  "déguster": { lemma: "déguster", pos: "verbe", meaning: "to savor / taste", note: "Used for good food, mushrooms, wine, and pastries." },
  "régaler": { lemma: "se régaler", pos: "verbe", meaning: "to really enjoy / have a treat", note: "Tu vas te régaler ! = You're in for a treat!" },
  "périgord": { lemma: "Périgord", pos: "nom propre", meaning: "historic region of Dordogne", note: "Monpazier is in the Périgord Pourpre." },
  "cueillis": { lemma: "cueillir", pos: "verbe", meaning: "picked / foraged", note: "Cueillis ce matin dans les bois = foraged this morning in the woods." },
  "bois": { lemma: "bois", pos: "nom m.", meaning: "woods / wood", note: "Dans les bois = in the woods; halle en bois = timber market hall." },
  "pierre": { lemma: "pierre", pos: "nom f.", meaning: "stone", note: "La pierre dorée de Monpazier = Monpazier's golden limestone." },
  "ombre": { lemma: "ombre", pos: "nom f.", meaning: "shade / shadow", note: "À l'ombre sous les arcades = in the shade under the arcades." },
  "souvenir": { lemma: "souvenir", pos: "nom m.", meaning: "memory / souvenir", note: "Un bon souvenir = a fond memory." }
};

// Pre-sorted idioms longest-first for greedy matching
const SORTED_IDIOM_KEYS = Object.keys(CORE_IDIOMS).sort((a, b) => b.length - a.length);
const PRESERVE_APOSTROPHE = new Set(["aujourd'hui", "quelqu'un", "quelqu'une", "d'accord", "t'inquiète", "presqu'île", "entr'aide"]);

function loadDictCache() {
  try {
    return JSON.parse(localStorage.getItem(DICT_CACHE_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function saveDictCache(cache) {
  try {
    localStorage.setItem(DICT_CACHE_KEY, JSON.stringify(cache));
  } catch (_) {}
}

export function normalizeLookupKey(text) {
  return (text || '')
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-zàâäçéèêëîïôöùûüœæ0-9]+|[^a-zàâäçéèêëîïôöùûüœæ0-9]+$/gi, '');
}

// Idiom-aware longest-match-first tokenizer preserving punctuation, elisions, and spaces
export function tokenizeFrenchText(text, turnGlossary = []) {
  if (!text) return [];
  const normalized = text.replace(/[’‘]/g, "'");
  const lower = normalized.toLowerCase();

  // Merge turn-specific multi-word glossary items + CORE_IDIOMS sorted longest-first
  const extraPhrases = (turnGlossary || [])
    .map((g) => normalizeLookupKey(g.surface || g.lemma || ''))
    .filter((k) => k && k.includes(' '));
  const allPhrases = Array.from(new Set([...extraPhrases, ...SORTED_IDIOM_KEYS]))
    .sort((a, b) => b.length - a.length);

  const tokens = [];
  let i = 0;
  const n = normalized.length;
  const isWordChar = (c) => /[A-Za-zÀ-ÖØ-öø-ÿœŒæÆ0-9'-]/.test(c);

  while (i < n) {
    // 1. Try longest-match-first multi-word idiom starting at word boundary
    const atBoundary = i === 0 || !isWordChar(normalized[i - 1]);
    let matchedIdiom = null;
    if (atBoundary) {
      for (const phrase of allPhrases) {
        if (lower.startsWith(phrase, i)) {
          const endIdx = i + phrase.length;
          if (endIdx === n || !isWordChar(normalized[endIdx])) {
            matchedIdiom = normalized.slice(i, endIdx);
            tokens.push({
              type: 'idiom',
              text: matchedIdiom,
              key: phrase
            });
            i = endIdx;
            break;
          }
        }
      }
    }
    if (matchedIdiom) continue;

    // 2. Non-word characters (spaces, punctuation)
    if (!isWordChar(normalized[i])) {
      let j = i + 1;
      while (j < n && !isWordChar(normalized[j])) j++;
      tokens.push({ type: 'sep', text: normalized.slice(i, j) });
      i = j;
      continue;
    }

    // 3. Single word — handle French elisions cleanly (l', d', s', j', qu', n', m', t', c')
    let j = i + 1;
    while (j < n && isWordChar(normalized[j])) j++;
    const rawWord = normalized.slice(i, j);
    const lowWord = rawWord.toLowerCase();

    if (!PRESERVE_APOSTROPHE.has(lowWord)) {
      const elisionMatch = rawWord.match(/^([ldsjnmct]|qu)'(.+)$/i);
      if (elisionMatch && elisionMatch[2].length >= 2) {
        tokens.push({ type: 'sep', text: `${elisionMatch[1]}'` });
        const root = elisionMatch[2];
        tokens.push({ type: 'word', text: root, key: normalizeLookupKey(root) });
        i = j;
        continue;
      }
    }

    tokens.push({
      type: /^\d+$/.test(rawWord) ? 'sep' : 'word',
      text: rawWord,
      key: normalizeLookupKey(rawWord)
    });
    i = j;
  }

  return tokens;
}

export function renderTappableFrench(containerEl, text, { state, turnGlossary = [], onWordTap }) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  const tokens = tokenizeFrenchText(text, turnGlossary);
  const flagged = state?.flaggedVocab || {};

  tokens.forEach((tok) => {
    if (tok.type === 'sep') {
      containerEl.appendChild(document.createTextNode(tok.text));
      return;
    }
    const span = document.createElement('span');
    span.textContent = tok.text;
    span.className = 'vocab-word';
    if (tok.type === 'idiom') span.classList.add('vocab-idiom');
    const rec = flagged[tok.key];
    if (rec) {
      if (rec.mastered) span.classList.add('vocab-mastered');
      else span.classList.add('vocab-flagged');
    }
    span.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onWordTap) onWordTap({ surface: tok.text, key: tok.key, isIdiom: tok.type === 'idiom', sentenceFr: text, turnGlossary });
    });
    containerEl.appendChild(span);
  });
}

// Lookup order: turnGlossary -> CORE_IDIOMS / CORE_WORDS -> localStorage cache -> Gemini contextual definition
export async function resolveTokenDefinition({ surface, key, sentenceFr, turnGlossary = [] }) {
  const norm = normalizeLookupKey(key || surface);

  // 1. Turn glossary
  const gHit = (turnGlossary || []).find(
    (g) => normalizeLookupKey(g.surface) === norm || normalizeLookupKey(g.lemma) === norm
  );
  if (gHit) {
    return {
      word: surface,
      lemma: gHit.lemma || surface,
      pos: gHit.pos || 'expression',
      meaning: gHit.meaning,
      note: gHit.note || '',
      source: 'scene'
    };
  }

  // 2. Built-in idioms & core words (0ms)
  if (CORE_IDIOMS[norm]) return { word: surface, ...CORE_IDIOMS[norm], source: 'core' };
  if (CORE_WORDS[norm]) return { word: surface, ...CORE_WORDS[norm], source: 'core' };

  // Try singular strip for simple plurals
  if (norm.endsWith('s') && CORE_WORDS[norm.slice(0, -1)]) {
    return { word: surface, ...CORE_WORDS[norm.slice(0, -1)], source: 'core' };
  }

  // 3. localStorage cache
  const cache = loadDictCache();
  if (cache[norm]) {
    return { word: surface, ...cache[norm], source: 'cache' };
  }

  // 4. Gemini contextual lookup (zero generic placeholder definitions!)
  try {
    const def = await defineWordWithGemini({ word: surface, sentenceFr });
    cache[norm] = { lemma: def.lemma, pos: def.pos, meaning: def.meaning, note: def.note };
    saveDictCache(cache);
    return { ...def, source: 'gemini' };
  } catch (err) {
    return {
      word: surface,
      lemma: surface,
      pos: 'hors-ligne',
      meaning: "Ajoute ta clé API Gemini dans ⚙️ Réglages pour définir ce mot en contexte.",
      note: err.message || '',
      source: 'offline'
    };
  }
}

// ==================== ORGANIC SPACED REPETITION (0/3 MASTERY) ====================
export function flagWord(state, def) {
  const key = normalizeLookupKey(def.word || def.lemma);
  if (!key) return null;
  if (!state.flaggedVocab[key]) {
    state.flaggedVocab[key] = {
      key,
      word: def.word || key,
      lemma: def.lemma || def.word || key,
      pos: def.pos || 'mot',
      meaning: def.meaning || '',
      note: def.note || '',
      mastery: 0,
      mastered: false
    };
  } else {
    // Looking up a word resets mastery back to 0 if not yet mastered (or refreshes note)
    if (!state.flaggedVocab[key].mastered) {
      state.flaggedVocab[key].mastery = 0;
    }
    if (def.meaning && def.source !== 'offline') {
      state.flaggedVocab[key].meaning = def.meaning;
      state.flaggedVocab[key].note = def.note || state.flaggedVocab[key].note;
    }
  }
  state.calibration.wordLookups = (state.calibration.wordLookups || 0) + 1;
  saveProfile(state);
  return state.flaggedVocab[key];
}

// Called when player completes a turn cleanly without looking up specific flagged words present in the line
export function recordCleanEncounters(state, textFr, lookedUpKeysSet = new Set()) {
  if (!textFr || !state?.flaggedVocab) return [];
  const tokens = tokenizeFrenchText(textFr);
  const seenInLine = new Set(tokens.filter((t) => t.type !== 'sep').map((t) => t.key));
  const newlyMastered = [];

  for (const key of seenInLine) {
    const rec = state.flaggedVocab[key];
    if (!rec || rec.mastered) continue;
    if (lookedUpKeysSet.has(key)) continue;
    rec.mastery = Math.min(3, (rec.mastery || 0) + 1);
    if (rec.mastery >= 3) {
      rec.mastered = true;
      newlyMastered.push(rec.word);
    }
  }
  if (seenInLine.size) saveProfile(state);
  return newlyMastered;
}

export function getActiveFlaggedWords(state, limit = 6) {
  return Object.values(state?.flaggedVocab || {})
    .filter((v) => !v.mastered)
    .slice(0, limit)
    .map((v) => v.word);
}
