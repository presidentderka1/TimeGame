// The game's own conversation window, taught to listen: it chooses how much help to show from the player's level,
// separates WHAT you want to say from HOW you say it, and turns every answer into evidence for level.js.
import { DialogueController } from '../dialogue.js';
import { addLinguisticXp } from '../state.js';
import { renderTappableFrench } from '../vocab.js';
import { t, ui } from './ui.js';
import { evidence, judgeTyped } from './level.js';
import { getGeminiKey } from '../api.js';
import { smallReply } from './chat.js';
import { mask } from './caption.js';

const $ = (id) => document.getElementById(id);
const CHAT = '__CHAT__';
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

export class FullDialogue extends DialogueController {
  constructor(opts) { super(opts); this.full = opts.full; $('f-dlg-en').onclick = () => this.showHelp('en'); $('dlg-free-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('btn-free-send').click(); } }); }
  get k() { return this.full.k(); }
  get node() { return this.currentScene?.nodes?.[this.currentNodeId]; }

  showNode(id) {
    if (id === CHAT) { const npc = this.getWorldData().npcs[this.currentScene.npcId]; this.node.help = { simple: '', en: this.stock.en }; this.presentAudioFirstLine(npc, this.stock.text); this.renderContinueButton({ next: CHAT }); return; } // the online judge did not answer
    super.showNode(id);
    if (!this.active || !this.node) return;
    const npc = this.getWorldData().npcs[this.currentScene.npcId];
    if (ui.lang === 'en') { $('dlg-portrait-primary-caption').textContent = npc.name; if (this.currentLineLang.startsWith('fr')) $('dlg-mood-badge').textContent = 'en français'; }
  }

  presentAudioFirstLine(npc, text, glossary = [], eaves = false, lang = 'fr-FR') {
    this.lastLine = text; super.presentAudioFirstLine(npc, text, glossary, eaves, lang);
    const fr = String(lang).startsWith('fr'); const lv = this.full.band(); const check = Boolean(this.node?.check);
    $('f-dlg-en').classList.toggle('hidden', !fr || !this.node?.help?.en); $('btn-dlg-simplify').classList.toggle('hidden', !fr || !this.node?.help?.simple);
    $('f-partial').innerHTML = ''; this.helped = false;
    if (!fr) return;
    if (this.full.audioOff() || this.k.subs === 'on' || (lv === 1 && !check)) { this.openText(); return; }
    if (check) return;
    if (lv === 2) {
      $('f-partial').innerHTML = mask(text, glossary); const conv = this.conversationId, node = this.currentNodeId;
      setTimeout(() => { if (this.active && conv === this.conversationId && node === this.currentNodeId) this.openText(); }, this.full.fast() ? 1 : 1200 + text.length * 72);
    }
  }
  openText() { this.textRevealed = true; $('dlg-hidden-prompt').classList.add('hidden'); $('dlg-french-text').classList.remove('hidden'); }
  revealText() { if (!this.textRevealed && this.full.band() === 3 && !this.node?.check) evidence(this.k, 2.6, 0, 0.05); this.helped = true; super.revealText(); }
  handleSimplifyLine() { this.showHelp('simple'); }
  showHelp(kind) {
    const h = this.node?.help; if (!h?.[kind]) return;
    $('dlg-simple-box').classList.remove('hidden'); const el = $('dlg-simple-text'); if (!this.helped) evidence(this.k, this.k.lv, 0, 0.08); this.helped = true;
    if (kind === 'simple') renderTappableFrench(el, h.simple, { state: this.getState(), turnGlossary: this.currentGlossary, onWordTap: this.onWordTap }); else el.textContent = h.en;
  }

  coach(tier, why, best = '', check = false) {
    if (!why && !best) { this.hideNuanceCoach(); return; }
    this.showNuanceCoach({ tier, why });
    $('coach-badge').textContent = check ? t(tier === 'best' ? 'checkOk' : 'checkNo') : t(`${tier}Label`);
    $('coach-reformulation').textContent = best ? t('naturally', best) : '';
  }

  // choice: { text, tier, why, next, run, label?, ways?, en?, check?, free? }
  renderSocialChoices(choices, npc, lineFr, lang = 'fr-FR') {
    const area = $('dlg-response-area'); area.innerHTML = ''; const fr = String(lang).startsWith('fr'); const lv = this.full.band();
    const check = this.node?.check;
    if (check) { const q = document.createElement('p'); q.className = 'f-how'; q.textContent = check.q; area.append(q); }
    const free = choices.find((c) => c.free);
    if (free) { const p = document.createElement('p'); p.className = 'f-how'; p.textContent = t('freeSkip'); area.append(p); this.openFree(npc, lineFr, choices.filter((c) => c.free)); }
    const button = (label, en, cls, fn) => { const b = document.createElement('button'); b.className = `choice-btn ${cls}`; b.textContent = label; if (en && lv === 1 && fr) { const s = document.createElement('small'); s.className = 'f-choice-en'; s.textContent = en; b.append(s); } b.onclick = () => fn(b); area.append(b); return b; };
    for (const c of check || !choices.some((x) => x.leave || x.label) ? shuffle(choices) : choices) button(c.label && c.ways ? c.label : c.text, c.label ? '' : c.en, c.label && c.ways ? 'f-topic' : '', (b) => { if (this.inputLocked) return; if (c.ways) this.renderWays(c, choices, npc, lineFr, lang); else this.pick(c, c.tier, c.why, b); });
    if (fr && !check && !free && choices.length && choices.every((c) => c.leave)) this.chatLink(npc);
    if (fr && !check && !free && choices.some((c) => !c.leave)) {
      const row = document.createElement('div'); row.className = 'dlg-sub-actions'; const b = document.createElement('button'); b.className = 'btn-ghost-sm'; b.textContent = t('free');
      b.onclick = () => this.openFree(npc, lineFr, choices.filter((c) => !c.leave)); row.append(b); area.append(row);
    }
  }
  // At the end of a conversation you can always add something of your own. It costs a minute and changes nothing else.
  chatLink(npc) {
    const row = document.createElement('div'); row.className = 'dlg-sub-actions'; const b = document.createElement('button'); b.className = 'btn-ghost-sm'; b.id = 'f-chat'; b.textContent = t('chat'); row.append(b); $('dlg-response-area').append(row);
    b.onclick = () => {
      this.openFreeInputBox({ promptFr: t('freePrompt', npc.name), onSubmit: (playerText) => {
        const text = String(playerText || '').trim(); if (!text) return; const line = this.lastLine; this.chats = (this.chats || 0) + 1; this.stock = smallReply(text, npc.register === 'vous', this.chats); this.full.chatted();
        this.node.help = getGeminiKey() ? {} : { simple: '', en: this.stock.en };
        return this.evaluateAndContinueFreeReply({ npc, npcLineFr: line, playerText: text, sceneContext: `Small talk at the end of a conversation with ${npc.name} (${npc.role}), in Monpazier. Reply naturally to what the player says. No plot clues, no appointments, no invitations.`, offlineFallbackReply: this.stock.text, fallbackNext: CHAT, bestNext: CHAT, badNext: CHAT });
      } });
      if (!this.full.touch) $('dlg-free-input').focus();
    };
  }
  renderContinueButton(node, lang = 'fr-FR') {
    const chat = node.next === CHAT; super.renderContinueButton(chat ? { end: true } : node, lang);
    if ((chat || node.end) && !node.noFree && String(lang).startsWith('fr') && ui.lang === 'fr') this.chatLink(this.getWorldData().npcs[this.currentScene.npcId]);
  }
  renderWays(c, all, npc, lineFr, lang) {
    const area = $('dlg-response-area'); area.innerHTML = ''; this.hideFreeInput();
    const h = document.createElement('p'); h.className = 'f-how'; h.textContent = `${c.label} — ${t('howSay')}`; area.append(h);
    for (const w of shuffle(c.ways)) { const b = document.createElement('button'); b.className = 'choice-btn'; b.textContent = w.text; b.onclick = () => this.pick(c, w.tier, w.why, b, w); area.append(b); }
    const row = document.createElement('div'); row.className = 'dlg-sub-actions';
    const back = document.createElement('button'); back.className = 'btn-ghost-sm'; back.textContent = t('other'); back.onclick = () => this.renderSocialChoices(all, npc, lineFr, lang);
    const own = document.createElement('button'); own.className = 'btn-ghost-sm'; own.textContent = t('free'); own.onclick = () => this.openFree(npc, lineFr, [c]);
    row.append(back, own); area.append(row);
  }
  openFree(npc, lineFr, options) {
    this.openFreeInputBox({ promptFr: t('freePrompt', npc.name), onSubmit: (playerText) => this.evaluateAndContinueFreeReply({ npc, npcLineFr: lineFr, playerText, sceneContext: `Conversation with ${npc.name} (${npc.role}).`, choices: options }) });
    if (!this.full.touch) $('dlg-free-input').focus();
  }
  evaluateAndContinueFreeReply(args) { evidence(this.k, 2.2, judgeTyped(args.playerText), 0.3); this.k.typed = (this.k.typed || 0) + 1; return super.evaluateAndContinueFreeReply(args); }

  pick(c, tier, why, btn, way = null) {
    if (this.inputLocked) return; this.inputLocked = true; const conv = this.conversationId;
    btn.classList.add(`choice-${tier}`); $('dlg-response-area').querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const fr = this.currentLineLang.startsWith('fr');
    if (c.check) { const right = tier === 'best'; this.audio.playSfx(right ? 'best' : 'bad'); evidence(this.k, c.check.d - (this.helped || this.full.audioOff() ? 0.5 : 0), right ? 1 : 0, 0.34) /* reading is easier than listening */; }
    else if (fr && !c.leave && (way || why)) { this.audio.playSfx(tier); evidence(this.k, tier === 'bad' ? 1.5 : 2.1, tier === 'best' ? 1 : tier === 'good' ? 0.45 : 0, 0.07); this.k.ways = this.k.ways || { best: 0, good: 0, bad: 0 }; this.k.ways[tier]++; addLinguisticXp(this.getState(), tier === 'best' ? 18 : 8); this.recordTurnCompletion(true); }
    else this.audio.playSfx('tap');
    c.picked = way; this.applyChoiceEffects(c); this.hideFreeInput();
    this.coach(tier, why, way && tier !== 'best' ? c.text : '', Boolean(c.check));
    setTimeout(() => { if (conv === this.conversationId && this.active) this.showNode(c.next); }, this.full.fast() ? 20 : 420);
  }
}
