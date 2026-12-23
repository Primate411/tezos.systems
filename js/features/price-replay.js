import { createRun } from './price-replay-model.mjs';

const BEST = 'tezos-systems-price-replay-best';
const SOUND = 'tezos-systems-price-replay-sound';
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const price = n => '$' + n.toFixed(4);
const points = n => n.toLocaleString('en-US');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const move = n => (n > 0 ? '+' : '−') + (Math.abs(n) < .01 ? '<0.01' : Math.abs(n).toFixed(2)) + '%';
const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };
function remember(key, value) {
  try { localStorage.setItem(key, String(value)); return true; } catch { return false; }
}

const marks = {
  higher: 'M5 17 19 3M6 3h13v13',
  lower: 'M5 5l14 14M6 19h13V6',
  sound: 'M4 9h4l5-4v14l-5-4H4z M16 9q3 3 0 6 M19 6q6 6 0 12',
  muted: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m-5 0 5-5',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v.5m0 3h.01',
  next: 'M4 12h16m-7-7 7 7-7 7',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  redo: 'M4 10a8 8 0 1 1 1.5 7M4 4v6h6',
  crown: 'M3 6l5 5 4-7 4 7 5-5-2 11H5z M6 21h12',
  copy: 'M9 9h11v12H9z M5 15H3V3h12v2'
};
export const icon = key => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${marks[key]}"/></svg>`;

// There is no audio context or playback until the player opts in.
function instrument() {
  let audio;
  return (notes, soft = false) => {
    try {
      audio ||= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      notes.forEach((frequency, i) => {
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        const start = audio.currentTime + i * .085;
        tone.type = soft ? 'sine' : 'triangle';
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(.0001, start);
        volume.gain.exponentialRampToValueAtTime(soft ? .038 : .064, start + .012);
        volume.gain.exponentialRampToValueAtTime(.0001, start + .34);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + .36);
      });
    } catch { /* The visual cues also work without audio support. */ }
  };
}

// Only the visible observations determine the original scale. On a breakout
// expand it for the reveal, keeping both parts of the line on the same axes.
function plot(round, reveal) {
  const data = reveal ? [...round.shown, ...round.hidden] : round.shown;
  const prices = data.map(row => row.price);
  const low = Math.min(...prices), high = Math.max(...prices);
  const x = i => 4 + 4 * i;
  const y = p => high === low ? 50 : 78 - 59 * (p - low) / (high - low);
  const coords = data.map(({ price }, i) => [x(i), y(price)]);
  const line = rows => 'M' + rows.map(([a, b]) => a + ' ' + b.toFixed(3)).join('L');
  const start = round.shown.length - 1;
  const base = line(coords.slice(0, start + 1));
  const [lastX, lastY] = coords.at(-1);
  const anchor = coords[start];
  // The badge can span six samples on a small phone. Keep the whole trace
  // visible, especially the three points the player has just uncovered.
  const badgeY = Math.min(...coords.slice(-7).map(([, y]) => y));
  const result = round.direction === 'higher' ? 'var(--up)' : 'var(--down)';
  const label = `${date.format(data[0].time)} to ${date.format(data.at(-1).time)}. XTZ began at ${price(prices[0])}, low ${price(low)}, high ${price(high)}, last ${price(prices.at(-1))}. Left and right arrows inspect each day.`;
  const markup = `
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="replay-fill" x2="0" y2="1">
          <stop stop-color="#47f5ed" stop-opacity=".28"/><stop offset="1" stop-color="#1fc8ec" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="${base}V95H4Z" fill="url(#replay-fill)"/>
      <path d="M4 ${anchor[1]}H98" class="replay-base"/>
      <path d="${base}" class="replay-line"/>
      ${reveal ? `<path d="${line(coords.slice(start))}" class="replay-line replay-trail" style="stroke:${result}"/>` : ''}
    </svg>
    ${reveal ? `<span class="replay-origin" style="top:${anchor[1]}%"></span>` : ''}
    <span class="replay-marker${reveal ? ' arrived' : ''}" style="left:${lastX}%;top:${badgeY}%;height:${lastY - badgeY}%;--pin:${reveal ? result : 'var(--line)'}">
      <b>${price(prices.at(-1))}</b><i class="replay-pin"></i>
    </span>
    <span class="replay-axis">${date.format(data[0].time)}<span>${date.format(data[Math.floor(start/2)].time)}</span>${date.format(data[start].time)}</span>
    <span class="replay-future">${reveal ? date.format(data.at(-1).time) : '+3d'}</span>
    <span class="replay-cursor" hidden><b></b></span>`;
  return { markup, coords, data, label, low, high };
}

function makeChart(node) {
  let reading, index;
  const hide = () => {
    node.querySelector('.replay-cursor').hidden = true;
    node.classList.remove('inspecting');
  };
  function inspect(i) {
    index = Math.max(0, Math.min(reading.data.length - 1, i));
    const cursor = node.querySelector('.replay-cursor');
    const [x, y] = reading.coords[index];
    const item = reading.data[index];
    const text = date.format(item.time) + ' · ' + price(item.price);
    cursor.style.left = x + '%';
    cursor.style.setProperty('--y', y + '%');
    cursor.firstElementChild.textContent = text;
    cursor.firstElementChild.style.transform = `translateX(-${x}%)`;
    cursor.hidden = false;
    node.classList.add('inspecting');
    node.setAttribute('aria-valuenow', index + 1);
    node.setAttribute('aria-valuetext', text);
  }
  node.onpointermove = node.onpointerdown = event => {
    if (event.type === 'pointermove' && event.pointerType === 'touch' && !event.buttons) return;
    const rect = node.getBoundingClientRect();
    inspect(Math.round(((event.clientX - rect.left) / rect.width * 100 - 4) / 4));
  };
  node.onpointerleave = event => { if (event.pointerType !== 'touch') hide(); };
  node.onpointercancel = node.onblur = hide;
  node.onfocus = () => inspect(index);
  node.onkeydown = event => {
    if (event.key === 'ArrowRight') inspect(index + 1);
    else if (event.key === 'ArrowLeft') inspect(index - 1);
    else if (event.key === 'Home') inspect(0);
    else if (event.key === 'End') inspect(reading.data.length - 1);
    else if (event.key === 'Escape') hide();
    else return;
    event.preventDefault();
  };
  return (round, reveal) => {
    const prior = reading;
    reading = plot(round, reveal);
    index = reading.data.length - 1;
    node.classList.remove('inspecting');
    node.innerHTML = reading.markup;
    // Only a breakout needs a scale change. Start at the exact old trace
    // and settle onto the wider range as the three new points appear.
    if (reveal && prior && prior.data === round.shown && !reduced() && prior.high > prior.low) {
      const scale = (reading.high - reading.low) / (prior.high - prior.low);
      const offset = prior.coords[0][1] - scale * reading.coords[0][1];
      if (scale > 1) node.querySelector('svg').animate([
        { transformOrigin: '0 0', transform: `translateY(${offset}%) scaleY(${scale})` },
        { transformOrigin: '0 0', transform: 'none' }
      ], { duration: 240, easing: 'ease-out' });
    }
    node.setAttribute('aria-valuemax', index + 1);
    node.setAttribute('aria-label', reading.label);
    inspect(index);
    hide();
  };
}

function gameShell() {
  return `<div class="replay-heading">
    <div><div class="replay-kicker">XTZ / USD <i></i> Historical replay</div>
      <h3 id="replay-title">Higher or Lower<span>?</span></h3></div>
    <div class="replay-tools">
      <button type="button" data-sound aria-label="Game sound" title="Game sound"></button>
      <button type="button" data-help aria-label="How to play" aria-controls="replay-guide" aria-expanded="false" title="How to play">${icon('help')}</button>
    </div>
  </div>
  <div class="replay-stats">
    <div class="replay-round"><strong data-round-title></strong><div data-rounds></div></div>
    <div>Streak<strong data-streak>0</strong></div>
    <div>Score<strong data-replay-score>0</strong></div>
    <div>Best<strong data-replay-best>0</strong></div>
  </div>
  <div class="replay-stage">
    <div class="replay-scene">
      <span class="replay-unknown" aria-hidden="true">?</span>
      <div class="replay-chart" tabindex="0" role="slider" aria-valuemin="1"></div>
    </div>
    <div id="replay-guide" hidden>
      <strong>How to play</strong>
      <p>Trace 21 days of XTZ prices. Was the price higher or lower three days later?</p>
      <p>Earn 100 points per hit. Each hit in a streak adds 25, up to 200. A miss resets the streak. Use 2× once to double a round.</p>
      <small>↑ Higher &nbsp; ↓ Lower &nbsp; ← → Explore chart</small>
    </div>
    <div class="replay-finish" hidden></div>
  </div>
  <div class="replay-command">
    <div class="replay-question" role="status" aria-live="polite" aria-atomic="true"></div>
    <div class="replay-actions"></div>
  </div>
  <div class="replay-note"><span>CoinGecko · Daily · <span data-year></span></span><span data-storage>Local score · No stakes</span></div>`;
}

function endScreen(history, run, record, score) {
  const hits = history.filter(h => h.correct).length;
  const title = hits === run.length ? 'Perfect run!' : record && score > 0 ? 'New personal best!' : 'Run complete';
  return `<div class="replay-trophy">${icon('crown')}</div><h4>${title}</h4>
    <strong>${points(score)} pts</strong>
    <span>${hits} of ${run.length} correct · Best streak ${Math.max(...history.map(h => h.streak))}</span>
    <div class="replay-breakdown">${history.map((h, i) => `<button type="button" data-review="${i}" class="${h.correct ? 'hit' : 'miss'}" aria-label="Review round ${i + 1}, picked ${h.pick}, ${h.gain} points" title="${date.format(run[i].shown.at(-1).time)} · Picked ${h.pick} · ${move(run[i].changePct)}">
      ${icon(h.pick)}<b>${h.gain ? '+' + h.gain : '×'}</b></button>`).join('')}</div>`;
}

function personalBest() {
  const value = Number(stored(BEST));
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function play(game, source) {
  game.innerHTML = gameShell();
  const find = selector => game.querySelector(selector);
  const question = find('.replay-question');
  const actions = find('.replay-actions');
  const chart = makeChart(find('.replay-chart'));
  const finish = find('.replay-finish');
  const guide = find('#replay-guide');
  const sound = find('[data-sound]');
  const synth = instrument();
  let soundOn = stored(SOUND) === 'on';
  let best = personalBest();
  let history, run, score, streak, boost, spent;
  const chime = (notes, soft) => { if (soundOn) synth(notes, soft); };
  const stake = () => Math.min(200, 100 + 25 * streak) * (boost ? 2 : 1);
  const focus = selector => find(selector)?.focus({ preventScroll: true });
  function paintSound() {
    sound.innerHTML = icon(soundOn ? 'sound' : 'muted');
    sound.setAttribute('aria-pressed', soundOn);
  }
  function showGuide(open) {
    guide.hidden = !open;
    find('[data-help]').setAttribute('aria-expanded', open);
    find('.replay-scene').inert = open;
    finish.inert = open;
  }
  function scoreboard(i) {
    game.dataset.round = i + 1;
    const review = game.dataset.phase === 'review';
    find('[data-round-title]').textContent = `${review ? 'Review' : 'Round'} ${i + 1} / ${run.length}`;
    find('[data-rounds]').innerHTML = run.map((_, j) =>
      `<i class="${history[j] ? history[j].correct ? 'hit' : 'miss' : i === j ? 'now' : ''}"></i>`).join('');
    find('[data-replay-score]').textContent = points(score);
    find('[data-replay-best]').textContent = points(best);
    find('[data-streak]').textContent = review ? history[i].streak : streak;
    const firstYear = new Date(run[i].shown[0].time).getUTCFullYear();
    const lastYear = new Date(run[i].hidden.at(-1).time).getUTCFullYear();
    find('[data-year]').textContent = firstYear === lastYear ? firstYear : firstYear + '–' + lastYear;
  }
  function prompt() {
    question.innerHTML = `<span>Where was XTZ <b>3 days later</b>?</span><strong>+${stake()} pts</strong>`;
    find('[data-replay-boost]').setAttribute('aria-pressed', boost);
  }
  function round(first = false) {
    const i = history.length;
    boost = false;
    game.dataset.phase = 'pick';
    game.dataset.sky = i % 3;
    delete game.dataset.outcome;
    scoreboard(i);
    chart(run[i], false);
    actions.innerHTML = `
      <button type="button" data-replay-pick="higher" aria-keyshortcuts="ArrowUp">${icon('higher')}Higher<kbd>↑</kbd></button>
      <button type="button" data-replay-pick="lower" aria-keyshortcuts="ArrowDown">${icon('lower')}Lower<kbd>↓</kbd></button>
      <button type="button" data-replay-boost ${spent ? 'disabled' : ''} title="Double the points for one round" aria-label="Double points for this round, once per game">${icon('bolt')}<span>${spent ? 'Used' : '2×'}</span></button>`;
    prompt();
    if (!first) focus('[data-replay-pick]');
  }
  function start(first) {
    const seed = Math.random().toString(36);
    run = createRun(source, { seed });
    score = streak = 0;
    spent = false;
    history = [];
    finish.hidden = true;
    find('.replay-scene').hidden = false;
    round(first);
  }
  function reveal(pick) {
    const i = history.length;
    const item = run[i];
    const correct = pick === item.direction;
    const gain = correct ? stake() : 0;
    score += gain;
    streak = correct ? streak + 1 : 0;
    spent ||= boost;
    history.push({ pick, correct, gain, streak, boosted: boost });
    game.dataset.phase = 'reveal';
    scoreboard(i);
    showMove(i, false);
    chime(correct ? boost ? [523, 659, 784, 1047] : [523, 659, 784] : [370, 294], !correct);
  }
  function showMove(i, review) {
    const { pick, correct, gain, boosted } = history[i];
    const item = run[i];
    game.dataset.outcome = correct ? 'hit' : 'miss';
    chart(item, true);
    question.innerHTML = `<span><b>${correct ? 'Correct!' : 'Missed it'}</b> XTZ went ${item.direction} (${move(item.changePct)})</span><strong>+${gain} pts</strong>`;
    actions.innerHTML = `<div class="replay-receipt"><span>You picked ${pick}${boosted ? ' · 2×' : ''}</span><b>${price(item.shown.at(-1).price)} → ${price(item.hidden.at(-1).price)}</b></div>
      <button type="button" data-replay-next>${review ? 'Back to results' : history.length === run.length ? 'See results' : 'Next round'} ${icon('next')}</button>`;
    // Avoid skipping the reveal on a double tap or a held Enter key.
    const next = find('[data-replay-next]');
    if (!review && !reduced()) {
      next.setAttribute('aria-disabled', 'true');
      setTimeout(() => next.removeAttribute('aria-disabled'), 470);
    }
    focus('[data-replay-next]');
  }
  function reviewRound(i) {
    game.dataset.phase = 'review';
    game.dataset.sky = i % 3;
    scoreboard(i);
    finish.hidden = true;
    find('.replay-scene').hidden = false;
    showMove(i, true);
  }
  function results() {
    game.dataset.phase = 'complete';
    game.dataset.sky = 0;
    delete game.dataset.outcome;
    scoreboard(run.length - 1);
    find('.replay-scene').hidden = true;
    finish.hidden = false;
    question.textContent = 'Select a round above to review your pick.';
    actions.innerHTML = `<button type="button" data-copy-score>${icon('copy')}Copy score</button>
      <button type="button" data-replay-again>${icon('redo')}Play again</button>`;
  }
  function complete() {
    best = Math.max(best, personalBest());
    finish.innerHTML = endScreen(history, run, score > best, score);
    best = Math.max(score, best);
    if (!remember(BEST, best)) find('[data-storage]').textContent = 'Session only';
    results();
    chime([392, 523, 659, 784, 1047]);
    focus('[data-replay-again]');
  }
  async function copy(button) {
    const grid = history.map(pick => pick.correct ? '🟩' : '🟪').join('');
    const text = `XTZ · Higher or Lower?\n${grid}  ${score} pts\nhttps://tezos.systems/#price`;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied!';
    } catch { button.textContent = 'Copy failed'; }
  }
  game.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    if (button === sound) {
      soundOn = !soundOn;
      remember(SOUND, soundOn ? 'on' : 'off');
      paintSound();
      chime([523, 784]);
      return;
    }
    if (button.hasAttribute('data-help')) return showGuide(guide.hidden);
    showGuide(false);
    if (button.hasAttribute('data-replay-boost') && !spent) {
      boost = !boost;
      prompt();
      if (boost) chime([659, 988]);
    } else if (button.dataset.replayPick && game.dataset.phase === 'pick') reveal(button.dataset.replayPick);
    else if (button.hasAttribute('data-replay-next') && game.dataset.phase === 'reveal') {
      if (history.length === run.length) complete();
      else round();
    } else if (button.hasAttribute('data-review')) reviewRound(Number(button.dataset.review));
    else if (button.hasAttribute('data-replay-next') && game.dataset.phase === 'review') {
      const i = Number(game.dataset.round) - 1;
      results();
      focus(`[data-review="${i}"]`);
    } else if (button.hasAttribute('data-replay-again')) start(false);
    else if (button.hasAttribute('data-copy-score')) void copy(button);
  };
  game.onkeydown = event => {
    if (event.key === 'Escape' && !guide.hidden) return showGuide(false);
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !guide.hidden) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!event.repeat && game.dataset.phase === 'pick') reveal(event.key === 'ArrowUp' ? 'higher' : 'lower');
    } else if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  };
  paintSound();
  start(true);
}

// A run is a frozen set of historical observations. Live quotes never enter
// the puzzle or change its answer while a player is deciding.
export async function mountPriceReplay(game) {
  if (!game.isConnected) return;
  if (document.visibilityState !== 'visible') {
    document.addEventListener('visibilitychange', () => mountPriceReplay(game), { once: true });
    return;
  }
  game.dataset.phase = 'loading';
  const retry = game.querySelector('button');
  if (retry) retry.disabled = true;
  let source;
  try {
    const response = await fetch('/data/capital-entry-summary.json', { cache: 'no-cache', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('History unavailable');
    source = await response.json();
  } catch { /* Keep the live panel usable even when the archive is offline. */ }
  function ready() {
    if (!game.isConnected) return;
    if (document.visibilityState !== 'visible') {
      document.addEventListener('visibilitychange', ready, { once: true });
      return;
    }
    try {
      if (source) return play(game, source);
    } catch (error) {
      if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
    }
    game.dataset.phase = 'unavailable';
    game.innerHTML = `<div class="replay-retry"><h3 id="replay-title">Higher or Lower?</h3><p>Daily XTZ history is unavailable. Your live cycle call is separate.</p><button type="button">Try again</button></div>`;
    game.querySelector('button').onclick = () => mountPriceReplay(game);
  }
  ready();
}
