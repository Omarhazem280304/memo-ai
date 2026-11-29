import { Companion, targetFps, Activity } from '../core/companion/companion.js';
import { Deck } from '../core/companion/deck.js';
import { ACTIVITY_LINES, ACTIVITY_LINES_AR, ARABIC_GREETINGS, DRAG, DRAG_AR, ENGLISH_GREETINGS, GRUMPY, GRUMPY_AR, JOKES } from '../core/companion/lines.js';
import { FRAME_H, FRAME_W, renderState, StateName } from '../core/sprites/scene.js';
import { Appearance } from '../core/sprites/palette.js';
import { CharacterStyle } from '../core/sprites/person.js';

const api = (window as any).memo as { invoke(ch: string, ...a: any[]): Promise<any>; on(ch: string, fn: (...a: any[]) => void): () => void };
const canvas = document.getElementById('memo') as HTMLCanvasElement, ctx = canvas.getContext('2d')!;
const girlCanvas = document.getElementById('girl') as HTMLCanvasElement, girlCtx = girlCanvas.getContext('2d')!;
const girlSheet = new Image(); let girlSheetReady = false;
girlSheet.onload = () => { girlSheetReady = true; girlCanvas.dataset.k = ''; lastKey = ''; needsPaint = true; kick(); };
girlSheet.src = './assets/girl_spritesheet.png';
girlCtx.imageSmoothingEnabled = false;
const bubble = document.getElementById('bubble')!, tab = document.getElementById('tab')!;
const speaker = document.getElementById('speaker')!;
let scale = 2, settings: any = { chatty: 'normal', paused: false, sounds: false };
let outfit: Appearance = 'classic';
const appearanceKey = (value: Appearance = outfit) => typeof value === 'string' ? value : JSON.stringify(value);
let vis = { onBattery: false, fullscreenAppActive: false };
const comp = new Companion({ rng: Math.random, screenW: innerWidth, floorY: innerHeight, spriteW: FRAME_W * 2, spriteH: FRAME_H * 2 });

// ---- sprite cache: ImageData -> offscreen canvas, mirrored copies for facing left -------------------------
const cache = new Map<string, HTMLCanvasElement>();
function sprite(state: StateName, frame: number, facing: 1 | -1, outfitId: Appearance, character: CharacterStyle = 'memo') {
  const key = `${character}:${state}:${frame}:${facing}:${appearanceKey(outfitId)}`; let c = cache.get(key); if (c) return c;
  const g = renderState(state, frame, outfitId, character); c = document.createElement('canvas'); c.width = FRAME_W; c.height = FRAME_H;
  const id = new ImageData(new Uint8ClampedArray(g.data), g.w, g.h); const x = c.getContext('2d')!;
  if (facing === -1) { const t = document.createElement('canvas'); t.width = FRAME_W; t.height = FRAME_H; t.getContext('2d')!.putImageData(id, 0, 0); x.translate(FRAME_W, 0); x.scale(-1, 1); x.drawImage(t, 0, 0); }
  else x.putImageData(id, 0, 0);
  cache.set(key, c); return c;
}
function drawGirlSprite(state: StateName, frame: number, facing: 1 | -1) {
  girlCtx.clearRect(0, 0, FRAME_W, FRAME_H);
  if (!girlSheetReady) { girlCtx.drawImage(sprite(state, frame, facing, 'classic', 'girl'), 0, 0); return; }
  const row = state === 'walking' || state === 'running' ? 2
    : state === 'celebrating' || state === 'dancing' || state === 'jumping' ? 3
      : state === 'talking' || state === 'listening' ? 5
        : state === 'thinking' ? 7
          : state === 'warning' || state === 'error' ? 8 : frame % 2;
  const col = frame % 4, left = Math.floor(col * girlSheet.width / 4);
  const start = row === 2 ? [11, 12, 0, 10][col] : row === 3 || row === 4 || row === 5 ? 27 : 29;
  const width = row === 2 ? [63, 63, 75, 64][col] : row === 3 ? 50 : row === 4 || row === 5 ? 47 : 45;
  const sourceY = row * 108 + 7, sourceHeight = 90, drawWidth = row === 2 ? 48 : 34;
  girlCtx.save();
  if (facing === -1) { girlCtx.translate(FRAME_W, 0); girlCtx.scale(-1, 1); }
  girlCtx.drawImage(girlSheet, left + start, sourceY, width, sourceHeight, (FRAME_W - drawWidth) / 2, 0, drawWidth, FRAME_H);
  girlCtx.restore();
  const pixels = girlCtx.getImageData(0, 0, FRAME_W, FRAME_H), data = pixels.data;
  for (let i = 0; i < data.length; i += 4) if (data[i] === 54 && data[i + 1] === 60 && data[i + 2] === 90) data[i + 3] = 0;
  girlCtx.putImageData(pixels, 0, 0);
}

// ---- speech -------------------------------------------------------------------------------------------------
const decks = {
  greetEn: new Deck(ENGLISH_GREETINGS), greetAr: new Deck(ARABIC_GREETINGS),
  joke: new Deck(JOKES), grumpyEn: new Deck(GRUMPY), grumpyAr: new Deck(GRUMPY_AR),
  dragEn: new Deck(DRAG), dragAr: new Deck(DRAG_AR),
};
type Question = { prompt: string[]; yes: string[]; no: string[]; positive: Activity; negative: Activity; kind: 'check' | 'game' | 'focus' | 'chat' };
const questions: Question[] = [
  { prompt: ["Have you eaten something that isn't coffee?", "أكلت حاجة مش قهوة النهارده؟"], yes: ["Coffee is a bean. Beans are food. Fine.", "القهوة حبوب، والحبوب أكل. خلاص، اتحسبت."], no: ["Grab a real snack. I'll keep you company.", "هاتلك حاجة خفيفة بجد، وأنا هفضل معاك."], positive: 'celebrate', negative: 'listening', kind: 'check' },
  { prompt: ["Wanna play catch the coffee?", "نلعب نلقط القهوة؟"], yes: ["Let's go! Move your mouse to catch the cups!", "يلا! حرّك الماوس عشان تلحق فناجين القهوة!"], no: ["All good. I'll sip mine here.", "تمام، هشرب قهوتي لوحدي."], positive: 'coffee', negative: 'coffee', kind: 'game' },
  { prompt: ["Up for a 25-minute focus session?", "جاهز نركز ٢٥ دقيقة؟"], yes: ["Let's lock in.", "يلا نركز وننجز."], no: ["No problem. We can start later.", "ولا يهمك، نبدأ لما تبقى جاهز."], positive: 'working', negative: 'listening', kind: 'focus' },
  { prompt: ["Did you finish something you'd been putting off?", "خلصت حاجة كنت مأجلها؟"], yes: ["That's worth celebrating!", "دي تستاهل احتفال صغير!"], no: ["One small step is a good start.", "خطوة صغيرة أحسن من مفيش."], positive: 'celebrate', negative: 'thinking', kind: 'check' },
  { prompt: ["When was your last stretch break?", "آخر مرة عملت فيها إطالات كانت إمتى؟"], yes: ["Nice. Your shoulders say thank you.", "عاش، كتافك بتشكرك."], no: ["Roll your shoulders for ten seconds. Tiny reset.", "لف كتافك عشر ثواني، هتفرق."], positive: 'celebrate', negative: 'thinking', kind: 'check' },
  { prompt: ["Quick water check: had a glass recently?", "شربت مية من قريب؟"], yes: ["Hydrated and thriving. Love that.", "تمام، كده جسمك مبسوط."], no: ["Go grab a glass. I'll wait right here.", "هاتلك كوباية مية، هستناك هنا."], positive: 'celebrate', negative: 'listening', kind: 'check' },
  { prompt: ["What's the one thing you want to finish next?", "إيه أهم حاجة عايز تخلصها دلوقتي؟"], yes: ["Tell me about it in chat; we can break it down.", "قولي عليها في الشات ونقسمها سوا."], no: ["No rush. Pick the smallest next step.", "براحتك، اختار أصغر خطوة جاية."], positive: 'thinking', negative: 'listening', kind: 'chat' },
  { prompt: ["Need a five-minute reset?", "محتاج تفصل خمس دقايق؟"], yes: ["Stand up, stretch, then we'll come back fresh.", "قوم اتمشى واتمدد شوية وارجع بفَوقان."], no: ["Cool. I'll stay out of your way.", "تمام، هسيبك تركز."], positive: 'celebrate', negative: 'working', kind: 'check' },
  { prompt: ["Want help turning that big task into small steps?", "تحب نقسم المهمة الكبيرة لخطوات صغيرة؟"], yes: ["Open Chat and tell me what you're tackling.", "افتح الشات وقولي هتشتغل على إيه."], no: ["You've got this. One step at a time.", "قدها، خطوة خطوة."], positive: 'thinking', negative: 'celebrate', kind: 'chat' },
  { prompt: ["How's your energy right now: steady or running low?", "طاقتك عاملة إيه دلوقتي؟"], yes: ["Good. Let's use that momentum.", "حلو، استغل النشاط ده."], no: ["Take a breath and choose one easy next step.", "خد نفس واختار خطوة بسيطة."], positive: 'celebrate', negative: 'listening', kind: 'check' },
  { prompt: ["Ready to close a couple of distracting tabs?", "جاهز تقفل كام تاب مشتتينك؟"], yes: ["Clean screen, clearer head.", "شاشة أهدى وتركيز أحسن."], no: ["Fair. Just park the one you don't need.", "براحتك، اقفل بس اللي مش محتاجه."], positive: 'working', negative: 'thinking', kind: 'check' },
  { prompt: ["Want to lock in for 25 minutes and then take a real break?", "تحب نركز ٢٥ دقيقة وبعدها ناخد بريك بجد؟"], yes: ["Timer on. Let's make this one count.", "المؤقت بدأ، يلا ننجز."], no: ["All good. We'll try again when you're ready.", "ولا يهمك، نجرب تاني لما تبقى جاهز."], positive: 'working', negative: 'listening', kind: 'focus' },
  { prompt: ["Did you make any progress, even a little?", "عملت أي تقدم ولو بسيط؟"], yes: ["A little progress still counts. Nice work.", "أي تقدم بيتحسب، عاش."], no: ["Let's pick one two-minute task to get moving.", "اختار حاجة تتعمل في دقيقتين ونبدأ."], positive: 'celebrate', negative: 'thinking', kind: 'check' },
  { prompt: ["Want to tell me what's on your mind?", "تحب تحكيلي إيه اللي شاغل بالك؟"], yes: ["I'm here. Open Chat and tell me.", "أنا معاك، افتح الشات واحكيلي."], no: ["No pressure. I'm right here if you need me.", "مفيش ضغط، أنا موجود لو احتجتني."], positive: 'listening', negative: 'listening', kind: 'chat' },
  { prompt: ["Could your eyes use a short screen break?", "عينك محتاجة تبعد عن الشاشة شوية؟"], yes: ["Look across the room for twenty seconds.", "بص لبعيد عن الشاشة عشرين ثانية."], no: ["Great. Keep going at your pace.", "تمام، كمل براحتك."], positive: 'thinking', negative: 'working', kind: 'check' },
  { prompt: ["Want a coffee game, or should I let you focus?", "نلعب لعبة القهوة ولا أسيبك تركز؟"], yes: ["Catch those cups! Move your mouse!", "يلا نلقط الفناجين! حرّك الماوس!"], no: ["Deal. Focus mode it is.", "اتفقنا، نركز بقى."], positive: 'coffee', negative: 'working', kind: 'game' },
];
const questionDeck = new Deck(questions);
const pairLines = new Deck([
  { memo: ['Sherry, you make this little corner feel brighter.', 'يا شيري، وجودك منوّر الركن الصغير ده.'], sherry: ['And you make even a quiet day feel sweet, Memo.', 'وأنت بتخلّي حتى اليوم الهادي حلو يا ميمو.'] },
  { memo: ['I saved the best spot right beside me for you.', 'حجزتلك أحلى مكان جنبي.'], sherry: ['Then I’m exactly where I want to be.', 'يبقى أنا في مكاني المفضل فعلًا.'] },
  { memo: ['You know what? I really like being around you.', 'عارفة؟ أنا بحب أكون جنبك أوي.'], sherry: ['Good, because I was hoping you’d say that.', 'حلو، عشان كنت مستنية أسمعها منك.'] },
  { memo: ['Want to stay here together a little longer?', 'إيه رأيك نقعد سوا هنا شوية كمان؟'], sherry: ['Always. Time goes faster when I’m with you.', 'طبعًا. الوقت بيجري وأنا معاك.'] },
  { memo: ['Your smile is my favorite little surprise.', 'ابتسامتك أحلى مفاجأة في يومي.'], sherry: ['And your silly jokes are growing on me.', 'وهزارك السخيف بقى بيعجبني على فكرة.'] },
  { memo: ['I think we make a pretty good team.', 'حاسس إننا فريق حلو أوي.'], sherry: ['A great team. You bring the charm, I bring the sparkle.', 'فريق جامد. أنت تجيب اللطافة وأنا أجيب اللمعة.'] },
  { memo: ['If I could pick anyone to sit with, I’d pick you.', 'لو هختار أقعد مع حد، هختارك إنتِ.'], sherry: ['Lucky for you, I picked you too.', 'محظوظ بقى، أنا كمان اخترتك.'] },
  { memo: ['I was waiting for you to say something, Sherry.', 'كنت مستنيكي تقولي أي حاجة يا شيري.'], sherry: ['I was just enjoying the moment with you.', 'كنت بس مستمتعة باللحظة وإحنا سوا.'] },
  { memo: ['You make the screen feel less lonely.', 'بتخلّي الشاشة أقل وحدة.'], sherry: ['Then let’s keep each other company.', 'يبقى نخلي بالنا من بعض ونفضل سوا.'] },
  { memo: ['Can I tell you a secret? You’re my favorite.', 'ممكن أقولك سر؟ إنتِ المفضلة عندي.'], sherry: ['Secret kept. You’re my favorite too.', 'سرك في أمان. وإنت كمان المفضل عندي.'] },
]);
let language: 0 | 1 = 0;
let languageMode: 'auto' | 'en' | 'ar' = 'auto';
const line = document.getElementById('line')!;
const choices = document.getElementById('choices')!;
const panel = document.getElementById('session')!;
const statusLine = document.getElementById('status')!;
const cup = document.getElementById('cup')!;
let currentQuestion: Question | undefined;
let sessionTimer: number | undefined;
let session: 'game' | 'focus' | undefined;
let score = 0;
let drop = -1;
let cupX = 0, cupY = -32, lastTickAt = 0;
let jokeTimer: number | undefined;
function askQuestion() {
  if (session || currentQuestion) return;
  const q = questionDeck.next();
  comp.wake();
  comp.setActivity('listening', 18000);
  say(q.prompt[currentLanguage()], 18000);
  currentQuestion = q;
  choices.hidden = false;
  document.getElementById('yes')!.textContent = currentLanguage() ? 'أيوه' : 'Yes';
  document.getElementById('no')!.textContent = currentLanguage() ? 'لأ' : 'No';
  document.getElementById('chat')!.textContent = currentLanguage() ? 'نتكلم' : 'Chat';
  placeBubble();
}
function currentLanguage(): 0 | 1 { return language; }
function answer(which: 'yes' | 'no') {
  const q = currentQuestion;
  if (!q) return;
  comp.setActivity(which === 'yes' ? q.positive : q.negative, 5000);
  say(q[which][currentLanguage()], 5000);
  if (which === 'yes' && q.kind === 'chat') void api.invoke('overlay:open-control', 'AI Chat');
  else if (which === 'yes' && (q.kind === 'game' || q.kind === 'focus')) startSession(q.kind);
}
function endSession(announce: boolean) {
  if (!session) return;
  const wasGame = session === 'game';
  session = undefined;
  clearInterval(sessionTimer);
  panel.hidden = true;
  cup.hidden = true;
  api.invoke('overlay:poll-rate', interactive ? 60 : 8);
  comp.clearActivity();
  if (!announce) return;
  comp.setActivity('celebrate', 3500);
  say(wasGame ? (currentLanguage() ? 'Cups caught: ' + score + '!' : 'لحقت ' + score + ' فنجان قهوة!') : (currentLanguage() ? 'Time for a break!' : 'وقت راحة!'));
}
function startSession(kind: 'game' | 'focus') {
  session = kind;
  panel.hidden = false;
  cup.hidden = kind !== 'game';
  panel.classList.toggle('playing', kind === 'game');
  score = 0; drop = -1;
  const start = Date.now();
  lastTickAt = start;
  api.invoke('overlay:poll-rate', kind === 'game' ? 60 : 8);
  const duration = kind === 'game' ? 15000 : 25 * 60000;
  comp.setActivity(kind === 'game' ? 'coffee' : 'working', Infinity);
  function tick() {
    const now = Date.now();
    const elapsed = now - start;
    const dt = Math.min(100, now - lastTickAt);
    lastTickAt = now;
    if (elapsed >= duration) { endSession(true); return; }
    const seconds = Math.ceil((duration - elapsed) / 1000);
    const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    statusLine.textContent = (kind === 'game' ? '☕ ' + score : (currentLanguage() ? 'FOCUS' : 'تركيز')) + ' · ' + clock;
    if (kind === 'game') {
      const index = Math.floor(elapsed / 2200);
      if (index !== drop) { drop = index; cupX = Math.random() * Math.max(1, innerWidth - 36); cupY = -36; cup.hidden = false; }
      cupY += dt * 0.5;
      cup.style.left = Math.round(cupX) + 'px';
      cup.style.top = Math.round(cupY) + 'px';
      if (cupY >= comp.y + FRAME_H * scale * 0.55 && cupY <= comp.y + FRAME_H * scale && Math.abs(cupX - (comp.x + FRAME_W * scale / 2)) < 46) {
        score++; cup.hidden = true;
      } else if (cupY > innerHeight) cup.hidden = true;
    }
    panel.style.left = Math.max(4, Math.min(innerWidth - panel.offsetWidth - 4, comp.x)) + 'px';
    panel.style.top = Math.max(4, comp.y - panel.offsetHeight - (bubble.style.display === 'none' ? 8 : bubble.offsetHeight + 24)) + 'px';
  }
  tick(); sessionTimer = window.setInterval(tick, kind === 'game' ? 40 : 500);
}
document.getElementById('stop')!.onclick = () => endSession(false);
document.getElementById('yes')!.onclick = () => answer('yes');
document.getElementById('no')!.onclick = () => answer('no');
document.getElementById('chat')!.onclick = () => {
  if (!currentQuestion) return;
  say(currentLanguage() ? 'Tell me what is on your mind.' : 'قولي اللي في بالك.');
  void api.invoke('overlay:open-control', 'AI Chat');
};


let typeTimer: number | undefined, hideTimer: number | undefined, speaking = false;
function say(text: string, hold = 3500) {
  sayAs(text, 'Memo', hold);
}
function sayAs(text: string, who: 'Memo' | 'Sherry', hold = 3500) {
  clearTimeout(jokeTimer); currentQuestion = undefined; choices.hidden = true;
  speaker.textContent = who; bubble.classList.toggle('sherry', who === 'Sherry');
  clearTimeout(typeTimer); clearTimeout(hideTimer); bubble.style.display = 'block'; line.textContent = ''; speaking = true; let i = 0;
  const step = () => { line.textContent = text.slice(0, ++i); placeBubble(); if (i < text.length) typeTimer = window.setTimeout(step, 28); else { speaking = false; hideTimer = window.setTimeout(() => { bubble.style.display = 'none'; currentQuestion = undefined; choices.hidden = true; updateInteractive(); }, hold); } };
  step(); needsPaint = true; kick();
}
function placeBubble() {
  const isSherry = speaker.textContent === 'Sherry' && settings.girlEnabled !== false;
  let anchorX = comp.x;
  if (isSherry) {
    const separation = 54 * scale, width = FRAME_W * scale;
    anchorX = comp.x + separation;
    if (anchorX + width > innerWidth) anchorX = comp.x - separation;
  }
  bubble.style.left = Math.max(4, Math.min(innerWidth - bubble.offsetWidth - 4, anchorX - 10)) + 'px';
  bubble.style.top = Math.max(4, comp.y - bubble.offsetHeight - 18) + 'px';
}
function sayJoke() { const j = decks.joke.next(); say(j.setup, 2500); jokeTimer = window.setTimeout(() => say(j.punch, 4000), 3200); }
function pairConversation() {
  if (session || !settings.girlEnabled || settings.hidden || settings.paused || vis.fullscreenAppActive || dragging || comp.mode === 'sleep' || comp.activity || bubble.style.display !== 'none') return;
  const exchange = pairLines.next();
  comp.wake(); comp.setActivity('speaking', 8500);
  sayAs(exchange.memo[currentLanguage()], 'Memo', 1300);
  window.setTimeout(() => sayAs(exchange.sherry[currentLanguage()], 'Sherry', 2600), 3200);
}
function scheduleChatter(first = false) {
  const delays = { quiet: [120,240], normal: [40,90], chatty: [15,30] };
  const [lo, hi] = delays[settings.chatty as keyof typeof delays] ?? delays.normal;
  const wait = first ? 7000 : (lo + Math.random() * (hi - lo)) * 1000;
  window.setTimeout(() => {
    if (!session && !settings.hidden && !settings.paused && !vis.fullscreenAppActive && !dragging && comp.mode !== 'sleep' && !comp.activity && bubble.style.display === 'none') {
      if (settings.girlEnabled !== false) pairConversation(); else askQuestion();
    }
    scheduleChatter();
  }, wait);
}

// ---- interactivity (window is click-through; only turn clicks on over Memo/bubble/tab) --------------------------
let interactive = false, cursor = { x: -999, y: -999 }, dragging = false, dragOff = { x: 0, y: 0 }, downAt = 0, moved = false;
const over = (el: HTMLElement, p: { x: number; y: number }) => { const r = el.getBoundingClientRect(); return el.style.display !== 'none' && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; };
function updateInteractive() {
  const want = dragging || over(canvas, cursor) || over(bubble, cursor) || over(tab, cursor) || (!panel.hidden && over(panel, cursor));
  if (want !== interactive) { interactive = want; api.invoke('overlay:set-interactive', want); api.invoke('overlay:poll-rate', want ? 60 : 8); }
}
api.on('overlay:cursor', (p) => {
  cursor = p;
  if (session === 'game') {
    const width = FRAME_W * scale;
    const nextX = Math.max(0, Math.min(innerWidth - width, cursor.x - width / 2));
    comp.facing = nextX < comp.x ? -1 : 1;
    comp.x = nextX;
    needsPaint = true;
  }
  updateInteractive();
});
canvas.addEventListener('mousedown', (e) => { dragging = true; moved = false; downAt = performance.now(); dragOff = { x: e.clientX - comp.x, y: e.clientY - comp.y }; canvas.style.cursor = 'grabbing'; });
addEventListener('mousemove', (e) => { if (!dragging) return; if (!moved && performance.now() - downAt > 120) { moved = true; comp.startDrag(); say((currentLanguage() ? decks.dragAr : decks.dragEn).next(), 1200); } if (moved) { comp.dragTo(e.clientX - dragOff.x, e.clientY - dragOff.y); needsPaint = true; kick(); } });
addEventListener('mouseup', () => {
  if (!dragging) return; dragging = false; canvas.style.cursor = 'grab';
  if (moved) comp.endDrag(); else {
    if (session === 'focus') { say(currentLanguage() ? "Shh. We're locked in 🔒." : 'شش، إحنا مركزين دلوقتي 🔒', 2500); return; }
    if (session === 'game') return;
    if (comp.mode === 'sleep') { comp.click(); say((currentLanguage() ? decks.grumpyAr : decks.grumpyEn).next()); } else { askQuestion(); }
  }
  moved = false; needsPaint = true; kick();
});
tab.addEventListener('click', () => api.invoke('overlay:open-control'));

// ---- render loop: adaptive fps, repaint only when the frame key changes, time-based motion --------------------------
let needsPaint = true, lastKey = '', last = performance.now(), timer: number | undefined, paints = 0;
function kick() { clearTimeout(timer); schedule(0); }
function frame(now: number) {
  timer = undefined; const dt = Math.max(0, Math.min(100, now - last)); last = now;
  comp.setEnv({ screenW: innerWidth, floorY: layoutFloor });
  if (!settings.paused) {
    comp.update(dt);
    if (session === 'game') {
      const width = FRAME_W * scale;
      comp.x = Math.max(0, Math.min(innerWidth - width, cursor.x - width / 2));
    }
  }
  const a = comp.anim(); const lookKey = appearanceKey(); const key = `${a.state}:${a.frame}:${comp.facing}:${Math.round(comp.x)}:${Math.round(comp.y)}:${scale}:${lookKey}:${settings.girlEnabled !== false}`;
  if (key !== lastKey || needsPaint) {
    lastKey = key; needsPaint = false; paints++;
    if (canvas.dataset.k !== `${a.state}:${a.frame}:${comp.facing}:${lookKey}`) { canvas.dataset.k = `${a.state}:${a.frame}:${comp.facing}:${lookKey}`; ctx.clearRect(0, 0, FRAME_W, FRAME_H); ctx.drawImage(sprite(a.state, a.frame, comp.facing, outfit), 0, 0); }
    canvas.style.width = FRAME_W * scale + 'px'; canvas.style.height = FRAME_H * scale + 'px';
    canvas.style.left = Math.round(comp.x) + 'px'; canvas.style.top = Math.round(comp.y) + 'px'; if (bubble.style.display !== 'none') placeBubble();
    const showGirl = settings.girlEnabled !== false;
    girlCanvas.style.display = showGirl ? 'block' : 'none';
    if (showGirl) {
      const girlKey = `${a.state}:${a.frame}:${comp.facing}:girl`;
      if (girlCanvas.dataset.k !== girlKey) { girlCanvas.dataset.k = girlKey; drawGirlSprite(a.state, a.frame, comp.facing); }
      const separation = 54 * scale, girlWidth = FRAME_W * scale;
      let girlX = comp.x + separation;
      if (girlX + girlWidth > innerWidth) girlX = comp.x - separation;
      girlCanvas.style.width = girlWidth + 'px'; girlCanvas.style.height = FRAME_H * scale + 'px';
      girlCanvas.style.left = Math.max(0, Math.min(innerWidth - girlWidth, Math.round(girlX))) + 'px'; girlCanvas.style.top = Math.round(comp.y) + 'px';
    }
  }
  schedule(1000 / targetFps(a.state, { onBattery: vis.onBattery, dragging, fullscreenAppActive: vis.fullscreenAppActive }));
  updateInteractive();
}
function schedule(ms: number) { timer = window.setTimeout(() => frame(performance.now()), ms); }

// ---- wiring ---------------------------------------------------------------------------------------------------
let layoutFloor = innerHeight;
function applyLayout(l: any) { scale = l.scale ?? scale; layoutFloor = l.floorY; comp.setEnv({ screenW: l.screenW, floorY: l.floorY, spriteW: FRAME_W * scale, spriteH: FRAME_H * scale }); needsPaint = true; kick(); }
api.on('overlay:layout', applyLayout);
api.on('overlay:settings', (s) => {
  const nextOutfit: Appearance = s.clothing ?? s.outfit ?? 'classic';
  if (appearanceKey(nextOutfit) !== appearanceKey()) { outfit = nextOutfit; cache.clear(); lastKey = ''; }
  settings = s; scale = s.scale; languageMode = s.language ?? 'auto';
  if (languageMode === 'ar') language = 1; else if (languageMode === 'en') language = 0;
  comp.paused = !!s.paused; needsPaint = true; kick();
});
api.on('overlay:language', (lang) => { if (languageMode === 'auto') language = lang === 'ar' ? 1 : 0; });
api.on('overlay:assistant-message', ({ text, ttl }: { text: string; ttl?: number }) => {
  if (typeof text !== 'string' || !text.trim()) return;
  comp.wake();
  comp.setActivity('speaking', ttl ?? 8000);
  say(text, Math.max(2500, Math.min(10_000, (ttl ?? 8000) - 1500)));
});
api.on('overlay:visibility', (v) => {
  const next = { ...vis, ...v };
  if (next.onBattery === vis.onBattery && next.fullscreenAppActive === vis.fullscreenAppActive) return;
  vis = next;
  kick();
});
api.on('overlay:activity', ({ activity, ttl }: { activity: string | null; ttl?: number }) => {
  endSession(false);
  if (activity === 'sleep') { comp.sleep(); say('zzz…', 1500); return; }
  comp.wake(); comp.setActivity(activity as Activity, ttl ?? 6000);
  const lineKey = activity === 'speaking' ? 'listening' : activity;
  const lines = lineKey ? (currentLanguage() ? ACTIVITY_LINES_AR[lineKey] : ACTIVITY_LINES[lineKey]) : undefined;
  if (lines && activity !== 'speaking') say(lines[Math.floor(Math.random() * lines.length)], 2000);
  needsPaint = true; kick();
});
Promise.all([api.invoke('overlay:get-layout'), api.invoke('settings:get')]).then(([l, saved]) => {
  outfit = saved.clothing ?? saved.outfit ?? 'classic'; settings = saved; languageMode = saved.language ?? 'auto';
  if (languageMode === 'ar') language = 1; else if (languageMode === 'en') language = 0;
  comp.paused = !!saved.paused; applyLayout(l); comp.x = Math.random() * (l.screenW - FRAME_W * scale);
  say((currentLanguage() ? decks.greetAr : decks.greetEn).next()); scheduleChatter(true); kick();
});
(window as any).__memoDebug = () => ({ paints, state: comp.anim(), x: Math.round(comp.x), y: Math.round(comp.y), floorTop: Math.round(comp.floorTop), scale, canvas: [canvas.width, canvas.height], bubble: bubble.textContent, interactive, w: innerWidth, h: innerHeight });
