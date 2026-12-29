'use strict';
{
/* ---------- Attrezzi ---------- */
const $ = s => document.querySelector(s);
const app = $('#app'), foglio = $('#foglio'), avvisoEl = $('#avviso');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mischia = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const quanti = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
const minuti = ms => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`;
// Toglie dalle anteprime le parentesi con pronunce e nomi in altri alfabeti
const senzaPronunce = s => s.replace(/\s*\([^()]*(?:AFI|\?|[^\u0000-\u024f\u2010-\u2044])[^()]*\)/g, '');
const taglia = (s, n) => { s = senzaPronunce(String(s || '').replace(/\s+/g, ' ')).replace(/ ([,.;])/g, '$1').trim(); if (s.length <= n) return s; const t = s.slice(0, n); return t.slice(0, t.lastIndexOf(' ')) + '…'; };
const linkWiki = t => 'https://it.wikipedia.org/wiki/' + encodeURIComponent(t.replace(/ /g, '_'));
let avvisoT;
function avvisa(t) { avvisoEl.textContent = t; clearTimeout(avvisoT); avvisoT = setTimeout(() => avvisoEl.textContent = '', 4000); }

/* ---------- Memoria ---------- */
const CHIAVE = 'filo';
const S = Object.assign({ v: 1, nome: '', limite: 3, diff: 'facile', diario: [], partita: null, sfida: null, conto: { giorno: '', n: 0 } }, (() => {
  try { return JSON.parse(localStorage.getItem(CHIAVE)) || {}; } catch { return {}; }
})());
let avvisatoMemoria = false;
function salva() {
  try { localStorage.setItem(CHIAVE, JSON.stringify(S)); }
  catch { if (!avvisatoMemoria) { avvisatoMemoria = true; avvisa('Il browser non salva i dati: il diario andrà perso.'); } }
}
const giocateOggi = () => S.conto.giorno === oggi() ? S.conto.n : 0;
const restano = () => Math.max(0, S.limite - giocateOggi());

/* ---------- Wikipedia ---------- */
async function api(par) {
  const u = 'https://it.wikipedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...par });
  for (let giro = 0; ; giro++) {
    let r;
    try { r = await fetch(u, { signal: AbortSignal.timeout(20000) }); }
    catch { throw new Error('Wikipedia non risponde. Controlla la connessione e riprova.'); }
    if (r.ok) {
      const j = await r.json();
      if (j.error) throw new Error('Questa voce non si apre. Provane un\'altra.');
      return j;
    }
    if (giro === 2 || (r.status !== 429 && r.status < 500)) throw new Error('Wikipedia è occupata. Riprova tra un momento.');
    await new Promise(f => setTimeout(f, 3000 * (giro + 1)));
  }
}

const BUTTA = '.navbox,.metadata,.ambox,.reference,.references,.mw-references-wrap,.mw-editsection,.toc,.mw-empty-elt,.CdA,.nota-disambigua,.noviewer,.noprint:not(.vedi-anche),.mw-kartographer-container,.mwe-math-mathml-inline,.mwe-math-mathml-display,style,script,link,meta,audio,video,iframe,object,embed,form,input,button,svg,math,noscript';
const SEZIONI_VIA = /^(note|bibliografia|altri progetti|collegamenti esterni|riferimenti|annotazioni|fonti|esplicative|bibliografiche)$/i;
const TIENI = new Set('P B I EM STRONG UL OL LI DL DT DD H2 H3 H4 H5 H6 SPAN DIV BLOCKQUOTE FIGURE FIGCAPTION TABLE CAPTION THEAD TBODY TFOOT TR TH TD SUP SUB SMALL BR HR Q CITE CODE PRE ABBR S U DEL INS TIME VAR'.split(' '));

// Ricostruisce la voce da zero con i soli elementi ammessi: nulla dell'HTML originale arriva in pagina così com'è.
function pulisci(nodo, dentro) {
  for (const c of nodo.childNodes) {
    if (c.nodeType === 3) { dentro.append(c.data); continue; }
    if (c.nodeType !== 1) continue;
    if (c.tagName === 'A') {
      const t = titoloDi(c);
      if (!t) { pulisci(c, dentro); continue; }
      const a = document.createElement('a');
      a.dataset.t = t; a.href = '#'; pulisci(c, a);
      if (a.textContent.trim() || a.querySelector('img')) dentro.append(a);
      continue;
    }
    if (c.tagName === 'IMG') {
      let u; try { u = new URL(c.getAttribute('src'), 'https://it.wikipedia.org'); } catch { continue; }
      if (u.protocol !== 'https:' || !/(^|\.)wikimedia\.org$/.test(u.hostname)) continue;
      const m = document.createElement('img');
      m.alt = c.getAttribute('alt') || ''; m.loading = 'lazy'; m.decoding = 'async';
      if (/mwe-math/.test(c.className)) { m.className = 'formula'; m.style.width = c.style.width; m.style.height = c.style.height; m.style.verticalAlign = c.style.verticalAlign; }
      else { const w = +c.getAttribute('width'), h = +c.getAttribute('height'); if (w && h) { m.width = w; m.height = h; } }
      m.src = u.href; dentro.append(m); continue;
    }
    if (c.tagName === 'SUP' && c.textContent.trim() === '?') continue;
    if (!TIENI.has(c.tagName)) { pulisci(c, dentro); continue; }
    const e = document.createElement(c.tagName);
    for (const k of ['colspan', 'rowspan']) { const v = parseInt(c.getAttribute(k)); if (v > 1 && v < 50) e.setAttribute(k, v); }
    pulisci(c, e);
    if (c.tagName === 'TABLE' && !dentro.closest?.('table')) { const d = document.createElement('div'); d.className = 'tab'; d.append(e); dentro.append(d); }
    else dentro.append(e);
  }
}
function titoloDi(a) {
  const h = a.getAttribute('href') || '';
  if (!h.startsWith('/wiki/') || a.classList.contains('new')) return '';
  let t; try { t = decodeURIComponent(h.slice(6).split(/[?#]/)[0]).replace(/_/g, ' '); } catch { return ''; }
  return !t || /^[^:]+:\S/.test(t) && /^(file|immagine|aiuto|wikipedia|wp|categoria|portale|progetto|template|speciale|discussione[^:]*|utente|modulo|mediawiki|bozza|discussioni [^:]*|special|help|category|user|t|p|mw|media)$/i.test(t.split(':')[0]) ? '' : t;
}

async function apri(chi) {
  const { parse: p } = await api({ action: 'parse', ...(typeof chi === 'number' ? { pageid: chi } : { page: chi }), prop: 'text', redirects: 1, disableeditsection: 1, disabletoc: 1, mobileformat: 1 });
  const doc = new DOMParser().parseFromString(p.text, 'text/html');
  const radice = doc.querySelector('.mw-parser-output') || doc.body;
  // Via le sezioni di servizio, dal loro titolo al successivo
  let via = false;
  for (const e of [...radice.children]) {
    const h = e.matches('h2') ? e : e.matches('.mw-heading2') ? e.querySelector('h2') : null;
    if (h) via = SEZIONI_VIA.test(h.textContent.trim());
    if (via) e.remove();
  }
  radice.querySelectorAll(BUTTA).forEach(e => e.remove());
  const scheda = radice.querySelector('table.sinottico, table.infobox');
  let foto = null, det = null;
  if (scheda) {
    scheda.remove();
    foto = [...scheda.querySelectorAll('img')].find(i => +i.getAttribute('width') > 120);
    det = document.createElement('details');
    det.innerHTML = '<summary>Scheda riassuntiva</summary>';
    const involto = doc.createElement('div'); involto.append(scheda); pulisci(involto, det);
  }
  const art = document.createElement('div');
  pulisci(radice, art);
  const intro = [];
  for (const e of art.children) { if (e.tagName === 'H2' || e.querySelector('h2')) break; if (e.tagName === 'P' && e.textContent.trim().length > 40) intro.push(e); }
  const primo = intro[0] || art.querySelector('p');
  if (foto) { const c = doc.createElement('div'); c.append(foto.cloneNode()); const d = document.createElement('div'); pulisci(c, d); const m = d.querySelector('img'); if (m) { m.className = 'apre'; m.loading = 'eager'; m.style.setProperty('--r', (m.width / m.height) || 1); art.prepend(m); } }
  if (det) primo ? primo.after(det) : art.append(det);
  const link = new Set([...art.querySelectorAll('a[data-t]')].map(a => a.dataset.t));
  return { id: p.pageid, t: p.title, corpo: art, link: link.size, x: taglia(intro.map(e => e.textContent).join(' ') || primo?.textContent, 320), domande: creaDomande(p.title, intro, art) };
}

/* ---------- Domande ricavate dal testo ---------- */
function frasi(testo) {
  const out = []; let da = 0;
  const re = /[.!?](?=\s+[A-ZÀ-Ý«"])/g; let m;
  while ((m = re.exec(testo))) {
    const parola = testo.slice(da, m.index).split(/[\s(]/).pop();
    if (testo[m.index] === '.' && (parola.length < 4 && !/^\d+$/.test(parola) || parola.includes('.'))) continue;
    out.push([da, m.index + 1]); da = m.index + 1;
  }
  out.push([da, testo.length]);
  return out;
}
function creaDomande(titolo, intro, art) {
  const parole = titolo.toLowerCase().split(/[^\p{L}\d]+/u).filter(w => w.length > 3);
  // La parola che precede un link dice che genere di cosa è: «in», «dalla», «con» introducono risposte simili tra loro
  const prima = a => { const t = a.previousSibling?.textContent || ''; return (/([\p{L}]+)['’]?\s*$/u.exec(t) || ['', ''])[1].toLowerCase(); };
  const contesti = new Map();
  for (const a of art.querySelectorAll('p a[data-t]')) { const t = a.textContent.trim(); if (t.length > 2 && t.length < 36 && !/\d/.test(t)) contesti.has(t) ? contesti.get(t).add(prima(a)) : contesti.set(t, new Set([prima(a)])); }
  const altri = [...contesti.keys()];
  const maiusc = s => /^\p{Lu}/u.test(s);
  const legate = [], anni = [];
  for (const p of intro.slice(0, 4)) {
    const testo = p.textContent, fr = frasi(testo);
    const trova = i => { const f = fr.find(([a, b]) => i >= a && i < b); if (!f) return null; const s = testo.slice(...f); const m = s.length - s.trimStart().length; return { s: s.trim(), da: f[0] + m }; };
    const crea = (pos, giusta, sbagliate, dove) => {
      const f = trova(pos); if (!f || f.s.length < 45 || f.s.length > 340) return;
      const i = pos - f.da;
      if (i < 0 || f.s.toLowerCase().split(giusta.toLowerCase()).length !== 2) return;
      const sb = sbagliate(f.s); if (sb.length < 3) return;
      dove.push({ da: titolo, prima: f.s.slice(0, i), giusta, dopo: f.s.slice(i + giusta.length), opzioni: mischia([giusta, ...sb.slice(0, 3)]) });
    };
    for (const a of p.querySelectorAll('a[data-t]')) {
      const g = a.textContent;
      if (g !== g.trim() || g.length < 4 || g.length > 36 || /\d/.test(g) || parole.some(w => g.toLowerCase().includes(w))) continue;
      const r = document.createRange(); r.setStart(p, 0); r.setEndBefore(a);
      const pre = prima(a), voto = t => (pre && contesti.get(t).has(pre) ? 0 : 5) + (t.at(-1) === g.at(-1) ? 0 : 4) + Math.abs(t.length - g.length) / 3 + Math.abs(t.split(' ').length - g.split(' ').length) * 2;
      let media = 99;
      const quante = legate.length;
      crea(r.toString().length, g, frase => { const sb = altri.filter(t => maiusc(t) === maiusc(g) && !frase.toLowerCase().includes(t.toLowerCase()) && !parole.some(w => t.toLowerCase().includes(w))).sort((x, y) => voto(x) - voto(y)).slice(0, 3); media = sb.reduce((n, t) => n + voto(t), 0); return sb; }, legate);
      if (legate.length > quante) legate.at(-1).voto = media;
    }
    for (const m of testo.matchAll(/(?<![\d.,–-])(1\d{3}|20[0-2]\d)(?![\d.,–-]\d|\d)/g)) {
      const y = +m[0];
      crea(m.index, m[0], frase => mischia([-37, -24, -16, -11, -7, 6, 9, 14, 22, 33]).map(d => y + d).filter(v => v <= new Date().getFullYear() && !frase.includes(String(v))).map(String), anni);
    }
  }
  // Tiene le frasi con le alternative più credibili
  const migliori = legate.sort((a, b) => a.voto - b.voto).slice(0, 6).map(({ voto, ...d }) => d);
  return [...mischia(migliori).slice(0, 3), ...mischia(anni).slice(0, 1)];
}
function scegliDomande(p) {
  const perVoce = [...new Set(p.passi.map(x => x.id))].filter(id => id !== p.meta.id).map(id => mischia(p.banca[id] || [])).filter(a => a.length);
  const out = [], viste = new Set();
  for (let giro = 0; out.length < 3 && giro < 4; giro++) for (const a of mischia(perVoce)) {
    const d = a[giro]; if (!d || out.length === 3) continue;
    const k = d.prima + d.giusta + d.dopo; if (viste.has(k)) continue;
    viste.add(k); out.push(d);
  }
  return out;
}

/* ---------- Preparare una partita ---------- */
function scegliMeta(diff) {
  const terzo = Math.ceil(METE.length / 3), i = { facile: 0, media: 1, difficile: 2 }[diff] ?? 0;
  const recenti = new Set(S.diario.slice(0, 60).map(d => d.meta.id));
  const gruppo = METE.slice(i * terzo, (i + 1) * terzo), nuove = gruppo.filter(m => !recenti.has(m[0]));
  return mischia(nuove.length ? nuove : gruppo)[0];
}
async function scegliPartenza(metaId) {
  for (let giro = 0; giro < 5; giro++) {
    const j = await api({ action: 'query', generator: 'random', grnnamespace: 0, grnlimit: 40, prop: 'info|pageprops', ppprop: 'disambiguation' });
    // Fuori stagioni sportive, asteroidi, elenchi e abbozzi: poco da leggere e pochi link
    const buone = (j.query?.pages || []).filter(p => p.pageid !== metaId && p.length > 7000 && !p.pageprops && !/\d|^(Lista|Elenco|Campionat|Stagion|Episodi|Discografia|Statistiche|Nazionale|Torneo|Coppa)/i.test(p.title));
    for (const c of buone.slice(0, 3)) { const v = await apri(c.pageid); if (v.link >= 25 && v.x.length > 120) return v; }
  }
  throw new Error('Non trovo una buona partenza. Riprova.');
}
async function descrivi(id) {
  const j = await api({ action: 'query', pageids: id, prop: 'extracts', exintro: 1, explaintext: 1 }), p = j.query.pages[0];
  if (p.missing) throw new Error('Questa voce non esiste più.');
  return { id: p.pageid, t: p.title, x: taglia(p.extract, 320) };
}
async function prepara(sfida, cambiata) {
  return conAttesa(async () => {
    let da, meta;
    if (sfida) { da = await apri(sfida.a); meta = await descrivi(sfida.b); }
    else {
      const m = scegliMeta(S.diff);
      da = await scegliPartenza(m[0]);
      meta = { ...await descrivi(m[0]), t: m[1] };
    }
    S.partita = { fase: 'presenta', diff: sfida ? 'sfida' : S.diff, meta, passi: [{ id: da.id, t: da.t, x: da.x, ms: 0 }], banca: { [da.id]: da.domande }, aiuti: 0, errori: 0, cambiata: !!cambiata, sfida: sfida || null };
    if (sfida) S.sfida = null;
    salva(); corrente = da; mostra();
  });
}

/* ---------- Partita ---------- */
let corrente = null, occupato = false, vista = 'casa';
async function conAttesa(f) {
  if (occupato) return;
  occupato = true;
  const b = document.createElement('div'); b.className = 'carica'; document.body.append(b);
  app.setAttribute('aria-busy', 'true'); $('article')?.classList.add('attesa');
  document.querySelectorAll('#app .pri,#app .sec').forEach(e => e.disabled = true);
  try { return await f(); }
  catch (e) { console.error(e); avvisa(e.message || 'Qualcosa è andato storto. Riprova.'); }
  finally {
    occupato = false; b.remove(); app.removeAttribute('aria-busy'); $('article')?.classList.remove('attesa');
    document.querySelectorAll('#app .pri,#app .sec').forEach(e => e.disabled = false);
  }
}
const nPassi = p => p.passi.length - 1;
const punti = p => nPassi(p) + 2 * p.aiuti + p.errori;

function vaiA(chi, indietro) {
  return conAttesa(async () => {
    const p = S.partita, v = await apri(chi);
    if (v.id === p.passi.at(-1).id) { avvisa('Sei già in questa voce.'); return; }
    p.passi.push({ id: v.id, t: v.t, x: v.x, ms: 0, ...(indietro ? { indietro: 1 } : {}) });
    p.banca[v.id] ||= v.domande;
    corrente = v;
    if (v.id === p.meta.id) {
      p.meta.x = v.x; p.domande = scegliDomande(p); p.risposte = [];
      p.fase = p.domande.length ? 'arrivo' : 'fine';
      if (p.fase === 'fine') archivia();
    }
    salva(); mostra();
  });
}
function archivia(resa) {
  const p = S.partita;
  p.fase = 'fine'; p.resa = !!resa; p.quando = Date.now(); p.giorno = oggi();
  const { banca, cambiata, domande, risposte, fase, ...voce } = p;
  voce.punti = punti(p); voce.risposte = risposte?.length || 0;
  S.diario.unshift(JSON.parse(JSON.stringify(voce)));
  if (S.diario.length > 400) S.diario.length = 400;
  p.banca = {}; salva();
}

/* Tempo di lettura: conta solo mentre la voce è davvero sullo schermo */
let battito = Date.now();
setInterval(() => {
  const ora = Date.now(), d = Math.min(ora - battito, 2000); battito = ora;
  const p = S.partita;
  if (document.visibilityState === 'visible' && vista === 'gioco' && p?.fase === 'gioco') p.passi.at(-1).ms += d;
}, 1000);
document.addEventListener('visibilitychange', () => { battito = Date.now(); if (document.visibilityState === 'hidden') { if (S.partita?.fase === 'gioco') salva(); } else if (vista === 'casa') casa(); });

/* ---------- Schermate ---------- */
function mostra() {
  const f = S.partita?.fase;
  foglio.open && foglio.close();
  ({ presenta, gioco, arrivo, quiz, fine }[f] || casa)();
}
function schermo(nome, html) { vista = nome; document.body.className = nome === 'casa' ? 'casa' : ''; app.innerHTML = html; scrollTo(0, 0); }

const tratta = (passi, meta, breve) => `<ol class="tratta ${breve ? 'fitta' : ''}">${passi.map((x, i) => `<li class="${meta && i === passi.length - 1 ? 'meta' : ''}"><b>${esc(x.t)}</b>${x.indietro ? '<small>tornando indietro</small>' : ''}${breve || x.indietro ? '' : `<p>${esc(taglia(x.x, 260))}</p>`}</li>`).join('')}</ol>`;

function disegnaGomitolo() {
  // Fili del gomitolo: tre matasse di archi con inclinazioni diverse, dentro lo stesso cerchio
  const archi = (ang, n, col, w) => Array.from({ length: n }, (_, i) => { const k = -1 + 2 * (i + .5) / n; return `<path d="M${-104 * Math.sqrt(1 - k * k * .9)} ${k * 92}Q0 ${k * 92 + 46 * (1 - Math.abs(k) * .4)} ${104 * Math.sqrt(1 - k * k * .9)} ${k * 92}" transform="rotate(${ang})" stroke="${col}" stroke-width="${w}"/>`; }).join('');
  return `<svg viewBox="0 0 375 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true" fill="none" stroke-linecap="round">
<defs><clipPath id="c"><circle r="98"/></clipPath><clipPath id="c2"><path d="M-110 -110H-6C44 -60 46 34 -18 110H-110Z"/></clipPath></defs>
<ellipse cx="262" cy="276" rx="118" ry="13" fill="#14226f" opacity=".55"/>
<path d="M-40 92C20 20 86 28 84 74S26 122 30 82 104 30 142 98 108 226 62 214 60 150 112 176 150 262 240 262" stroke="#14226f" stroke-width="7" opacity=".4" transform="translate(4 9)"/>
<path d="M-40 92C20 20 86 28 84 74S26 122 30 82 104 30 142 98 108 226 62 214 60 150 112 176 150 262 240 262" stroke="#ff7d66" stroke-width="7"/>
<g transform="translate(262 172)"><circle r="100" fill="#e85e4b"/><g clip-path="url(#c)">${archi(-28, 13, '#ff7d66', 9)}<g clip-path="url(#c2)">${archi(62, 13, '#f06a55', 11)}${archi(62, 13, '#ff917c', 7)}</g>${archi(118, 4, '#ffa28f', 8)}<path d="M98 -40C96 60 40 104 -44 92C30 130 130 100 98 -40Z" fill="#8f2440" opacity=".38"/></g></g></svg>`;
}

function casa() {
  const r = restano(), corso = S.partita && S.partita.fase !== 'fine' ? S.partita : null;
  const oggiFatte = S.diario.filter(d => d.giorno === oggi());
  const scoperte = new Set(oggiFatte.flatMap(d => d.passi.map(x => x.id))).size;
  let sotto;
  if (corso) sotto = `<p class="basta">Hai lasciato il filo a «${esc(corso.passi.at(-1).t)}».</p><button class="pri" data-f="riprendi">Riprendi la partita</button>`;
  else if (!r) sotto = `<p class="basta">Per oggi basta così.</p><p>${scoperte ? `Hai attraversato ${quanti(scoperte, 'voce', 'voci')}. ` : ''}Metti giù il telefono: domani ci sono nuove partite.</p>${S.sfida ? '<p>La sfida che hai ricevuto ti aspetta qui.</p>' : ''}<button class="sec" data-f="diario">Rileggi il diario</button>`;
  else sotto = `${S.sfida ? `<button class="pri" data-f="accetta">Gioca la sfida${S.sfida.n ? ' di ' + esc(S.sfida.n) : ''}</button>` : ''}
<fieldset><legend>Quanto è difficile la meta</legend><div class="scelta">${[['facile', 'Facile'], ['media', 'Media'], ['difficile', 'Difficile']].map(([v, t]) => `<label><input type="radio" name="diff" id="diff-${v}" value="${v}" ${S.diff === v ? 'checked' : ''}>${t}</label>`).join('')}</div></fieldset>
<button class="${S.sfida ? 'sec' : 'pri'}" data-f="nuova">Nuova partita</button>`;
  schermo('casa', `<div class="home pad"><header><h1>Filo</h1><p>Due voci di Wikipedia. Trova la strada dall'una all'altra, leggendo.</p></header>
<div class="gomitolo">${disegnaGomitolo()}</div>
<div class="sotto">${sotto}<div class="riga"><span>${r ? `Oggi ${r === 1 ? 'resta' : 'restano'} ${quanti(r, 'partita', 'partite')}` : ''}</span><span><button class="lk" data-f="regole">Regole</button>${r || corso ? '<button class="lk" data-f="diario">Diario</button>' : ''}</span></div></div></div>`);
}

function presenta() {
  const p = S.partita, da = p.passi[0], s = p.sfida;
  schermo('presenta', `<div class="pag pad"><div class="riga"><button class="lk" data-f="casa">Torna alla home</button></div>
<h1>${s ? `La sfida${s.n ? ' di ' + esc(s.n) : ''}` : 'La tua partita'}</h1>
${s ? `<p class="sub">${s.r ? 'Non ha raggiunto la meta: ti basta arrivarci per vincere.' : `Da battere: ${quanti(s.p, 'punto', 'punti')}.`} Il suo percorso lo vedi alla fine.</p>` : ''}
<ol class="tratta"><li><small>Parti da</small><b>${esc(da.t)}</b><p>${esc(taglia(da.x, 280))}</p></li><li class="meta"><small>Devi arrivare a</small><b>${esc(p.meta.t)}</b><p>${esc(taglia(p.meta.x, 280))}</p></li></ol>
<p class="sub">Muoviti solo con i link nel testo. Leggi le introduzioni: alla fine le domande vengono da lì.</p>
<div class="azioni"><button class="pri" data-f="parti">Parti</button>${!s && !p.cambiata ? '<button class="sec" data-f="cambia">Cambia coppia (una volta sola)</button>' : ''}</div></div>`);
}

const ICO = { indietro: 'M15 5l-7 7 7 7', indice: 'M5 6h14M5 12h14M5 18h9', percorso: 'M6 5a2 2 0 100 .1M18 19a2 2 0 100 .1M8 5h6a4 4 0 010 7h-4a4 4 0 000 7h6', aiuto: 'M9 9a3 3 0 115 2.2c-1.2.9-2 1.500-2 2.800M12 18v.1' };
async function gioco() {
  const p = S.partita, qui = p.passi.at(-1);
  if (corrente?.id !== qui.id) {
    schermo('attesa', `<div class="pag pad"><h1>${esc(qui.t)}</h1><p class="sub">Riapro la voce…</p><div class="azioni" id="riprova" hidden><button class="pri" data-f="riprendi">Riprova</button><button class="sec" data-f="casa">Torna alla home</button></div></div>`);
    await conAttesa(async () => { corrente = await apri(qui.id); });
    if (corrente?.id !== qui.id) { const z = $('#riprova'); if (z) z.hidden = false; return; }
  }
  const visti = new Set(p.passi.map(x => x.t));
  schermo('gioco', `<div class="barra"><button data-f="meta"><span>Devi arrivare a</span><b>${esc(p.meta.t)}</b></button><div><b>${nPassi(p)}</b><span>${nPassi(p) === 1 ? 'passo' : 'passi'}</span></div><i class="nodi"></i></div>
<article><h1 tabindex="-1">${esc(corrente.t)}</h1><footer>Testo e immagini da <a href="${esc(linkWiki(corrente.t))}" target="_blank" rel="noopener">Wikipedia</a>, licenza <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.it" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Voce ridotta per il gioco.</footer></article>
<nav class="piede">${[['indietro', 'Indietro'], ['indice', 'Indice'], ['percorso', 'Percorso'], ['aiuto', 'Aiuto']].map(([f, t]) => `<button data-f="${f}" ${f === 'indietro' && p.passi.length < 2 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[f]}"/></svg>${t}</button>`).join('')}</nav>`);
  corrente.corpo.querySelectorAll('a[data-t]').forEach(a => a.classList.toggle('visto', visti.has(a.dataset.t)));
  $('article h1').after(corrente.corpo);
  $('article h1').focus({ preventScroll: true });
}

function arrivo() {
  const p = S.partita;
  schermo('arrivo', `<div class="pag pad"><h1>Hai raggiunto «${esc(p.meta.t)}»</h1>
<p>In ${quanti(nPassi(p), 'passo', 'passi')} da «${esc(p.passi[0].t)}».</p><p class="frase">${esc(p.meta.x)}</p>
<p class="sub">Ora ${p.domande.length === 1 ? 'una domanda' : p.domande.length + ' domande'} sulle voci che hai attraversato. Ogni errore vale un punto in più, e vince chi ne ha meno.</p>
<button class="pri" data-f="quiz">${p.domande.length === 1 ? 'Vai alla domanda' : 'Vai alle domande'}</button></div>`);
}

function quiz() {
  const p = S.partita, i = p.mostrata ?? p.risposte.length, d = p.domande[i], data = p.risposte[i];
  if (!d) { archivia(); return fine(); }
  const fatta = data !== undefined;
  schermo('quiz', `<div class="pag pad"><p class="sub">Domanda ${i + 1} di ${p.domande.length}, dalla voce «${esc(d.da)}»</p>
<h1 style="font-size:28px">Completa la frase</h1>
<p class="frase">${esc(d.prima)}<mark>${fatta ? esc(d.giusta) : '&nbsp;'.repeat(12)}</mark>${esc(d.dopo)}</p>
<div class="opz">${d.opzioni.map((o, k) => `<button data-o="${k}" ${fatta ? 'disabled' : ''} class="${fatta ? (o === d.giusta ? 'si' : o === data ? 'no' : '') : ''}">${esc(o)}${fatta && o === d.giusta ? '<span>Giusta</span>' : fatta && o === data ? '<span>La tua</span>' : ''}</button>`).join('')}</div>
${fatta ? `<button class="pri" data-f="avanti">${i + 1 < p.domande.length ? 'Prossima domanda' : 'Vedi il risultato'}</button>` : ''}</div>`);
}

function verdetto(mio, suo) {
  const chi = suo.n || 'L\'altra persona';
  if (mio.resa && suo.r) return 'Nessuno dei due è arrivato.';
  if (mio.resa) return `${chi} ha raggiunto la meta, tu no.`;
  if (suo.r) return 'Hai vinto: l\'altro percorso si è fermato prima.';
  return mio.punti < suo.p ? `Hai vinto, ${mio.punti} a ${suo.p}.` : mio.punti > suo.p ? `Vince ${suo.n || 'chi ti ha sfidato'}, ${suo.p} a ${mio.punti}.` : `Pari, ${suo.p} a ${suo.p}.`;
}
function risultato(d, suo, titolo) {
  const n = d.passi.length - 1, giuste = d.risposte - d.errori;
  return `<h1>${titolo}</h1>
${d.resa ? '' : `<div class="conto"><b>${d.punti}</b><dl><div><dt>Passi</dt><dd>${n}</dd></div><div><dt>Aiuti (${d.aiuti})</dt><dd>+${d.aiuti * 2}</dd></div><div><dt>Errori${d.risposte ? ` (${giuste} su ${d.risposte} giuste)` : ''}</dt><dd>+${d.errori}</dd></div></dl></div>`}
${suo ? `<div class="duello"><div><h2>Tu</h2>${tratta(d.passi, !d.resa, true)}</div><div><h2>${esc(suo.n || 'Sfidante')}</h2><div id="suo" class="sub">Carico il percorso…</div></div></div>`
  : `<h2>Il tuo filo</h2>${tratta(d.passi, !d.resa)}`}`;
}
async function fine() {
  const d = S.diario[0], r = restano();
  const titolo = d.sfida ? esc(verdetto(d, d.sfida)) : d.resa ? 'Il filo si è spezzato' : d.punti <= 4 ? 'Filo cortissimo' : d.punti <= 9 ? 'Bella strada' : 'Una lunga esplorazione';
  schermo('fine', `<div class="pag pad">${risultato(d, d.sfida, titolo)}
${d.resa ? `<div><h2>${esc(d.meta.t)}</h2><p class="sub" id="porte">Cerco da dove si poteva passare…</p></div>` : ''}
<div class="azioni"><button class="pri" data-f="sfida">${d.sfida ? 'Manda il tuo risultato' : 'Sfida qualcuno su questo percorso'}</button><button class="sec" data-f="chiudi">${r ? 'Torna alla home' : 'Chiudi per oggi'}</button></div></div>`);
  if (d.sfida) mostraSuo(d.sfida);
  if (d.resa) { const z = $('#porte'); try { const v = await porte(d.meta); z.textContent = v.length ? `Ci si arrivava, per esempio, da: ${v.join(', ')}.` : 'Nessun passaggio famoso porta qui.'; } catch { z.textContent = 'Non riesco a caricare i passaggi.'; } }
}
async function mostraSuo(s) {
  const z = $('#suo');
  try {
    const nomi = {};
    const j = await api({ action: 'query', pageids: [...new Set(s.v)].slice(0, 50).join('|') });
    j.query.pages.forEach(p => nomi[p.pageid] = p.title || 'Voce rimossa');
    z.className = ''; z.innerHTML = tratta(s.v.map(id => ({ t: nomi[id] || '…' })), !s.r, true);
  } catch { z.textContent = 'Percorso non disponibile senza connessione.'; }
}
async function porte(meta) {
  const v = await apriTitolo(meta.id);
  const j = await api({ action: 'query', list: 'search', srsearch: `linksto:"${v}"`, srnamespace: 0, srlimit: 30, srsort: 'incoming_links_desc', srprop: '', srinfo: '' });
  // Le voci più citate, saltando anni e date
  return j.query.search.map(x => x.title).filter(t => !/\d/.test(t) && t !== v).slice(0, 6);
}
async function apriTitolo(id) { return (await api({ action: 'query', pageids: id })).query.pages[0].title; }

function diario() {
  const D = S.diario, voci = new Set(D.flatMap(d => d.passi.map(x => x.id))).size;
  const letti = D.flatMap(d => d.passi).filter(x => x.ms > 3000), tot = letti.reduce((a, x) => a + x.ms, 0);
  const data = d => new Date(d.quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  schermo('diario', `<div class="pag pad"><div class="riga"><button class="lk" data-f="casa">Torna alla home</button></div><h1>Diario</h1>
${D.length ? `<div class="numeri"><div><b>${voci}</b><span>voci attraversate</span></div><div><b>${minuti(tot)}</b><span>di lettura</span></div><div><b>${letti.length ? minuti(tot / letti.length) : '–'}</b><span>in media per voce</span></div></div>
<div>${D.map((d, i) => `<details class="voce" data-i="${i}"><summary><div><b>${esc(d.passi[0].t)} → ${esc(d.meta.t)}</b><br><small class="sub">${data(d)}${d.sfida ? ', sfida' : ''}</small></div><span>${d.resa ? 'Resa' : quanti(d.punti, 'punto', 'punti')}</span></summary></details>`).join('')}</div>`
  : '<p class="frase">Qui restano i percorsi che fai e le voci che scopri. Il primo arriva con la prima partita.</p>'}</div>`);
}

/* ---------- Fogli ---------- */
function foglioApri(titolo, html) {
  foglio.innerHTML = `<div><h2 id="foglio-t" style="margin:0">${titolo}</h2>${html}<button class="sec" data-f="chiudi-foglio">Chiudi</button></div>`;
  if (!foglio.open) foglio.showModal();
  foglio.scrollTop = 0;
}
foglio.addEventListener('click', e => { if (e.target === foglio) foglio.close(); });

function base64(o) { return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function leggiSfida(h) {
  const m = /^#sfida=([\w-]+)$/.exec(h); if (!m) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    const num = x => Number.isInteger(x) && x >= 0 && x < 1e9;
    if (!num(o.a) || !num(o.b) || !num(o.p) || !Array.isArray(o.v) || !o.v.every(num)) return null;
    return { a: o.a, b: o.b, p: o.p, r: o.r ? 1 : 0, v: o.v.slice(0, 200), n: String(o.n || '').slice(0, 24) };
  } catch { return null; }
}
let daCondividere = null;
function condividi() {
  const d = daCondividere, link = location.origin + location.pathname + '#sfida=' + base64({ a: d.passi[0].id, b: d.meta.id, p: d.punti, r: d.resa ? 1 : 0, v: d.passi.map(x => x.id), n: S.nome });
  const testo = `Da «${d.passi[0].t}» a «${d.meta.t}» su Wikipedia: ${d.resa ? 'io non ho raggiunto la meta' : 'ce l\'ho fatta con ' + quanti(d.punti, 'punto', 'punti')}. Tu?`;
  const manuale = () => foglioApri('Copia la sfida', `<p>Tieni premuto sul testo per copiarlo.</p><textarea id="testo-sfida" rows="6" readonly>${esc(testo + '\n' + link)}</textarea>`);
  if (navigator.share) navigator.share({ text: testo, url: link }).catch(e => { if (e.name !== 'AbortError') manuale(); });
  else if (navigator.clipboard) navigator.clipboard.writeText(testo + '\n' + link).then(() => { foglio.close(); avvisa('Sfida copiata: incollala in un messaggio.'); }, manuale);
  else manuale();
}

/* ---------- Comandi ---------- */
const FAI = {
  casa, diario, quiz() { S.partita.fase = 'quiz'; salva(); quiz(); },
  riprendi: () => mostra(),
  nuova: () => restano() && prepara(),
  cambia: () => prepara(null, true),
  accetta: () => restano() && prepara(S.sfida),
  parti() {
    if (!restano()) { avvisa('Per oggi hai finito le partite. La ritrovi domani.'); return; }
    S.conto = { giorno: oggi(), n: giocateOggi() + 1 }; S.partita.fase = 'gioco'; salva(); gioco();
  },
  indietro() { const p = S.partita; if (p.passi.length > 1) { let k = p.passi.length - 1; // risale il percorso, saltando i ritorni già fatti
      const pila = []; for (const x of p.passi) x.indietro ? pila.pop() : pila.push(x.id);
      pila.pop(); const dove = pila.at(-1) ?? p.passi[k - 1].id; vaiA(dove, true); } },
  meta: () => foglioApri(esc(S.partita.meta.t), `<p class="t">${esc(S.partita.meta.x)}</p>`),
  indice() {
    const h = [...document.querySelectorAll('article h2')];
    foglioApri('In questa voce', `<ul class="voci"><li><button data-h="-1">Introduzione</button></li>${h.map((e, i) => `<li><button data-h="${i}">${esc(e.textContent)}</button></li>`).join('')}</ul>`);
  },
  percorso: () => foglioApri('Il tuo filo', `${tratta(S.partita.passi, false, true)}<button class="lk" data-f="arrenditi">Mi arrendo</button>`),
  arrenditi: () => foglioApri('Vuoi arrenderti?', '<p>La partita finisce qui e conta tra quelle di oggi. Il percorso resta nel diario.</p><button class="pri" data-f="resa">Mi arrendo</button>'),
  resa() { S.partita.risposte = []; archivia(true); foglio.close(); fine(); },
  aiuto() {
    const g = S.partita.porte;
    foglioApri('Aiuto', g ? elencoPorte(g) : '<p>Ti mostro sei voci che hanno un link diretto alla meta. Costa 2 punti.</p><button class="pri" data-f="aiutami">Mostrami le voci</button>');
  },
  async aiutami() {
    const b = foglio.querySelector('.pri'); b.disabled = true; b.textContent = 'Cerco…';
    try {
      const p = S.partita, v = await porte(p.meta);
      if (!v.length) { foglioApri('Aiuto', '<p>Non trovo voci utili per questa meta. Nessun punto aggiunto.</p>'); return; }
      p.porte = v; p.aiuti++; salva(); foglioApri('Aiuto', elencoPorte(v));
    } catch (e) { b.disabled = false; b.textContent = 'Mostrami le voci'; b.insertAdjacentHTML('beforebegin', `<p role="alert">${esc(e.message)}</p>`); }
  },
  avanti() { const p = S.partita; p.mostrata = p.risposte.length; if (p.mostrata >= p.domande.length) { archivia(); fine(); } else { salva(); quiz(); } },
  chiudi() { S.partita = null; corrente = null; salva(); casa(); },
  sfida() {
    daCondividere = S.diario[0];
    foglioApri('Manda la sfida', `<p>Chi apre il link gioca con la stessa partenza e la stessa meta, e alla fine confronta i percorsi.</p><label for="nome">Il tuo nome, se vuoi firmarla</label><input type="text" id="nome" maxlength="24" autocomplete="given-name" value="${esc(S.nome)}"><button class="pri" data-f="manda">Manda</button>`);
  },
  manda() { S.nome = $('#nome').value.trim(); salva(); condividi(); },
  regole: () => foglioApri('Regole', `<p class="t">Parti da una voce a caso e raggiungi la meta usando solo i link nel testo. Vince chi ha meno punti:</p>
<ul class="voci"><li>1 punto per ogni passo, anche tornando indietro</li><li>2 punti per l'aiuto</li><li>1 punto per ogni risposta sbagliata alla fine</li></ul>
<p class="t">Non c'è cronometro: leggere conviene.</p>
<fieldset><legend>Partite al giorno</legend><div class="scelta" style="background:var(--campo)">${[1, 2, 3].map(n => `<label><input type="radio" name="limite" id="limite-${n}" value="${n}" ${S.limite === n ? 'checked' : ''}>${n}</label>`).join('')}</div></fieldset>`),
  'chiudi-foglio': () => foglio.close()
};
const elencoPorte = v => `<p>Da queste voci la meta è a un passo:</p><ul class="voci">${v.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;

document.addEventListener('click', e => {
  const a = e.target.closest('article a[data-t]');
  if (a) { e.preventDefault(); if (vista === 'gioco') vaiA(a.dataset.t); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.f) { if (!occupato || b.closest('dialog')) FAI[b.dataset.f]?.(); return; }
  if (b.dataset.h) { foglio.close(); const i = +b.dataset.h; i < 0 ? scrollTo(0, 0) : document.querySelectorAll('article h2')[i].scrollIntoView(); return; }
  if (b.dataset.o) {
    const p = S.partita, i = p.risposte.length, d = p.domande[i], o = d.opzioni[+b.dataset.o];
    p.mostrata = i; p.risposte.push(o); if (o !== d.giusta) p.errori++;
    salva(); quiz(); $('[data-f=avanti]').focus({ preventScroll: true });
  }
});
document.addEventListener('change', e => {
  if (e.target.name === 'diff') { S.diff = e.target.value; salva(); }
  if (e.target.name === 'limite') { S.limite = +e.target.value; salva(); if (vista === 'casa') casa(); }
});
document.addEventListener('toggle', e => {
  const d = e.target; if (!d.matches?.('.voce') || !d.open || d.querySelector('.tratta')) return;
  const v = S.diario[+d.dataset.i];
  d.insertAdjacentHTML('beforeend', tratta(v.passi, !v.resa));
  d.querySelectorAll('.tratta li').forEach((li, i) => li.insertAdjacentHTML('beforeend', `<a href="${esc(linkWiki(v.passi[i].t))}" target="_blank" rel="noopener" style="color:var(--link);font-size:14px">Leggi su Wikipedia</a>`));
}, true);

function arrivaSfida() {
  const s = leggiSfida(location.hash);
  if (!s) { if (location.hash.startsWith('#sfida')) avvisa('Il link della sfida è incompleto. Fattelo rimandare.'); return false; }
  history.replaceState(null, '', location.pathname + location.search);
  const gia = S.diario.find(d => d.passi[0].id === s.a && d.meta.id === s.b);
  if (gia) {
    schermo('confronto', `<div class="pag pad">${risultato(gia, s, esc(verdetto(gia, s)))}<button class="sec" data-f="casa">Torna alla home</button></div>`);
    mostraSuo(s); return true;
  }
  S.sfida = s; salva();
  if (S.partita && S.partita.fase !== 'fine') avvisa('Sfida salvata: la trovi qui quando finisci la partita in corso.');
  return false;
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#sfida') && !arrivaSfida()) casa(); });

if (S.partita?.fase === 'fine') { S.partita = null; salva(); }
if (!arrivaSfida()) casa();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
}
