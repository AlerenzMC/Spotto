/* Spotto — riconoscimento auto, garage e collezione. Tutto gira nel telefono:
   i dati restano in IndexedDB, l'analisi delle foto usa l'API gratuita di Google Gemini
   con la chiave personale dell'utente. */
'use strict';

/* ---------- Costanti ---------- */
const RARITIES = {
  comune:      { label: 'Comune',      color: 'var(--r-common)',   hex: '#9aa3ad', xp: 10,  rank: 1 },
  non_comune:  { label: 'Non comune',  color: 'var(--r-uncommon)', hex: '#4cc38a', xp: 25,  rank: 2 },
  raro:        { label: 'Raro',        color: 'var(--r-rare)',     hex: '#3b9cff', xp: 60,  rank: 3 },
  epico:       { label: 'Epico',       color: 'var(--r-epic)',     hex: '#b26bff', xp: 150, rank: 4 },
  leggendario: { label: 'Leggendario', color: 'var(--r-legend)',   hex: '#ffb627', xp: 400, rank: 5 },
};
const RARITY_KEYS = Object.keys(RARITIES);

const DEX_BRANDS = [
  ['Abarth','🇮🇹'],['Alfa Romeo','🇮🇹'],['Aston Martin','🇬🇧'],['Audi','🇩🇪'],['Bentley','🇬🇧'],['BMW','🇩🇪'],
  ['Bugatti','🇫🇷'],['BYD','🇨🇳'],['Cadillac','🇺🇸'],['Chevrolet','🇺🇸'],['Citroën','🇫🇷'],['Cupra','🇪🇸'],
  ['Dacia','🇷🇴'],['Dodge','🇺🇸'],['DS','🇫🇷'],['Ferrari','🇮🇹'],['Fiat','🇮🇹'],['Ford','🇺🇸'],
  ['Genesis','🇰🇷'],['Honda','🇯🇵'],['Hyundai','🇰🇷'],['Jaguar','🇬🇧'],['Jeep','🇺🇸'],['Kia','🇰🇷'],
  ['Koenigsegg','🇸🇪'],['Lamborghini','🇮🇹'],['Lancia','🇮🇹'],['Land Rover','🇬🇧'],['Lexus','🇯🇵'],['Lotus','🇬🇧'],
  ['Maserati','🇮🇹'],['Mazda','🇯🇵'],['McLaren','🇬🇧'],['Mercedes-Benz','🇩🇪'],['MG','🇬🇧'],['Mini','🇬🇧'],
  ['Mitsubishi','🇯🇵'],['Nissan','🇯🇵'],['Opel','🇩🇪'],['Pagani','🇮🇹'],['Peugeot','🇫🇷'],['Polestar','🇸🇪'],
  ['Porsche','🇩🇪'],['Renault','🇫🇷'],['Rolls-Royce','🇬🇧'],['Seat','🇪🇸'],['Škoda','🇨🇿'],['Smart','🇩🇪'],
  ['Subaru','🇯🇵'],['Suzuki','🇯🇵'],['Tesla','🇺🇸'],['Toyota','🇯🇵'],['Volkswagen','🇩🇪'],['Volvo','🇸🇪'],
  ['Alpine','🇫🇷'],['Rimac','🇭🇷'],['Lucid','🇺🇸'],['Ram','🇺🇸'],['Infiniti','🇯🇵'],['Chrysler','🇺🇸'],
];

const MODEL_FALLBACKS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-lite-latest'];

const ACHIEVEMENTS = [
  { id: 'first',  name: 'Primo avvistamento', desc: 'Scansiona la tua prima auto', test: s => s.count >= 1 },
  { id: 's10',    name: 'Occhio allenato',    desc: '10 auto nel garage',          test: s => s.count >= 10 },
  { id: 's50',    name: 'Cacciatore',         desc: '50 auto nel garage',          test: s => s.count >= 50 },
  { id: 's100',   name: 'Collezionista',      desc: '100 auto nel garage',         test: s => s.count >= 100 },
  { id: 'rare',   name: 'Colpo di fortuna',   desc: 'Trova un\'auto Rara',         test: s => s.maxRank >= 3 },
  { id: 'epic',   name: 'Pezzo da museo',     desc: 'Trova un\'auto Epica',        test: s => s.maxRank >= 4 },
  { id: 'legend', name: 'Unicorno',           desc: 'Trova un\'auto Leggendaria',  test: s => s.maxRank >= 5 },
  { id: 'b5',     name: 'Esploratore',        desc: '5 marchi diversi',            test: s => s.brands >= 5 },
  { id: 'b15',    name: 'Enciclopedia',       desc: '15 marchi diversi',           test: s => s.brands >= 15 },
  { id: 'b30',    name: 'Il Dex umano',       desc: '30 marchi diversi',           test: s => s.brands >= 30 },
  { id: 'c3',     name: 'Giro del mondo',     desc: 'Auto di 3 nazioni diverse',   test: s => s.countries >= 3 },
  { id: 'c6',     name: 'Passaporto pieno',   desc: 'Auto di 6 nazioni diverse',   test: s => s.countries >= 6 },
  { id: 'v100k',  name: 'Garage di lusso',    desc: 'Valore garage ≥ 100.000 €',   test: s => s.value >= 1e5 },
  { id: 'v1m',    name: 'Milionario',         desc: 'Valore garage ≥ 1 milione €', test: s => s.value >= 1e6 },
  { id: 'v10m',   name: 'Asta di Monterey',   desc: 'Valore garage ≥ 10 milioni €',test: s => s.value >= 1e7 },
  { id: 'hp500',  name: 'Cavalleria',         desc: 'Un\'auto con almeno 500 CV',  test: s => s.maxHp >= 500 },
  { id: 'hp1000', name: 'Hypercar',           desc: 'Un\'auto con almeno 1000 CV', test: s => s.maxHp >= 1000 },
  { id: 'classic',name: 'Ritorno al passato', desc: 'Un\'auto costruita prima del 1980', test: s => s.minYear && s.minYear < 1980 },
  { id: 'ev',     name: 'Silenzioso',         desc: 'Un\'auto elettrica',          test: s => s.hasEv },
];
const ACH_XP = 50;

/* ---------- Utilità ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eurCompact = n => {
  if (!n && n !== 0) return '—';
  if (n >= 1e6) return (n / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' M€';
  if (n >= 1e4) return Math.round(n / 1e3).toLocaleString('it-IT') + 'k €';
  return eur.format(n);
};
const num = (n, unit = '') => (n || n === 0) && isFinite(n) ? Number(n).toLocaleString('it-IT') + unit : '—';
const fmtDate = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const modelKey = d => norm(d.make) + '|' + norm(d.model);

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- Impostazioni ---------- */
const SETTINGS_DEFAULTS = {
  provider: 'gemini',            // 'gemini' | 'openrouter'
  apiKey: '', model: 'gemini-flash-latest',
  orKey: '', orModel: 'auto',
  saveLocation: false, demo: false, onboarded: false,
};
const Settings = {
  get() {
    try { return Object.assign({}, SETTINGS_DEFAULTS, JSON.parse(localStorage.getItem('spotto.settings') || '{}')); }
    catch { return { ...SETTINGS_DEFAULTS }; }
  },
  set(patch) { localStorage.setItem('spotto.settings', JSON.stringify(Object.assign(this.get(), patch))); },
};
const activeKey = st => st.provider === 'openrouter' ? st.orKey : st.apiKey;
const providerName = st => st.provider === 'openrouter' ? 'OpenRouter' : 'Google Gemini';

/* ---------- Database (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('spotto', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('spots', { keyPath: 'id' });
        db.createObjectStore('images', { keyPath: 'id' });
      };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(store, mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  all(store) { return this.tx(store, 'readonly', s => s.getAll()); },
  get(store, id) { return this.tx(store, 'readonly', s => s.get(id)); },
  put(store, v) { return this.tx(store, 'readwrite', s => s.put(v)); },
  del(store, id) { return this.tx(store, 'readwrite', s => s.delete(id)); },
  clear(store) { return this.tx(store, 'readwrite', s => s.clear()); },
};

let spots = [];
async function loadSpots() {
  spots = (await DB.all('spots')).sort((a, b) => b.createdAt - a.createdAt);
}

/* ---------- Statistiche ---------- */
function computeStats() {
  const brands = new Set(), countries = new Set(), models = new Set();
  let value = 0, maxRank = 0, maxHp = 0, minYear = null, hasEv = false, xp = 0;
  const byRarity = Object.fromEntries(RARITY_KEYS.map(k => [k, 0]));
  for (const s of spots) {
    const d = s.data;
    brands.add(norm(d.make));
    if (d.origin_country) countries.add(norm(d.origin_country));
    models.add(modelKey(d));
    value += d.value_eur_estimate || 0;
    const r = RARITIES[d.rarity] || RARITIES.comune;
    maxRank = Math.max(maxRank, r.rank);
    byRarity[d.rarity] = (byRarity[d.rarity] || 0) + 1;
    maxHp = Math.max(maxHp, d.horsepower || 0);
    if (d.year_from && (!minYear || d.year_from < minYear)) minYear = d.year_from;
    if (/elettr|electric|ev\b/i.test(d.fuel || '')) hasEv = true;
    xp += s.xp || 0;
  }
  const base = { count: spots.length, brands: brands.size, countries: countries.size, models: models.size, value, maxRank, maxHp, minYear, hasEv, byRarity };
  const unlocked = ACHIEVEMENTS.filter(a => a.test(base)).map(a => a.id);
  xp += unlocked.length * ACH_XP;
  const level = Math.floor(Math.sqrt(xp / 40)) + 1;
  const curLvlXp = 40 * (level - 1) ** 2, nextLvlXp = 40 * level ** 2;
  return { ...base, unlocked, xp, level, levelProgress: (xp - curLvlXp) / (nextLvlXp - curLvlXp), nextLvlXp };
}

/* ---------- Immagini ---------- */
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => rej(new Error('Immagine non leggibile'));
    img.src = url;
  });
}
function resize(img, max, quality) {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

/* ---------- Analisi AI ---------- */
const PROMPT = `Sei un esperto mondiale di automobili, perito di auto d'epoca e collezionista.
Analizza la foto e identifica il veicolo principale con la massima precisione (marca, modello, generazione/serie, eventuale versione o allestimento riconoscibile da dettagli come paraurti, cerchi, scarichi, badge, fari).
Rispondi SOLO con un oggetto JSON valido, in italiano, con esattamente questi campi:
{
 "is_vehicle": boolean,              // false se nella foto non c'è un'auto/veicolo a motore riconoscibile
 "not_vehicle_reason": string,       // se is_vehicle è false: cosa vedi invece
 "make": string,                     // marca ufficiale, es. "Alfa Romeo"
 "model": string,                    // modello, es. "Giulia Quadrifoglio"
 "generation": string,               // serie/generazione/codice telaio, es. "Tipo 952 (2016–oggi)"
 "trim": string|null,
 "year_from": number, "year_to": number|null,   // anni di produzione di questa generazione
 "year_estimate": string,            // stima dell'anno dell'esemplare in foto, es. "2019–2021"
 "body_style": string,               // es. "Berlina", "Coupé", "SUV", "Spider", "Station wagon"
 "category": string,                 // es. "Utilitaria", "Sportiva", "Supercar", "Hypercar", "Classica", "Fuoristrada", "Lusso", "Elettrica", "Commerciale"
 "origin_country": string,           // nazione del marchio, es. "Italia"
 "origin_flag": string,              // emoji bandiera
 "color": string,
 "engine": string,                   // es. "2.9 V6 biturbo"
 "fuel": string,                     // "Benzina" | "Diesel" | "Ibrida" | "Elettrica" | "GPL" | ...
 "horsepower": number,               // CV della versione più probabile
 "torque_nm": number|null,
 "acceleration_0_100": number|null,  // secondi
 "top_speed_kmh": number|null,
 "drivetrain": string,               // "Trazione anteriore" | "posteriore" | "integrale"
 "transmission": string,
 "weight_kg": number|null,
 "production_units": string,         // esemplari prodotti, es. "circa 1.311" o "oltre 2 milioni"
 "new_price_eur": number|null,       // prezzo di listino da nuova (attualizzato, euro)
 "value_eur_min": number, "value_eur_max": number, "value_eur_estimate": number, // valore di mercato ATTUALE in Europa dell'esemplare in foto (usato/collezione)
 "rarity": "comune" | "non_comune" | "raro" | "epico" | "leggendario",
 "rarity_score": number,             // 1-100
 "rarity_reason": string,            // 1 frase
 "description": string,              // 2-3 frasi sull'auto
 "fun_facts": [string, string, string],
 "collector_notes": string,          // cosa cercherebbe un collezionista, quotazioni, tendenze
 "confidence": number,               // 0-100, quanto sei sicuro dell'identificazione
 "alternatives": [{"make": string, "model": string, "confidence": number}]  // 0-3 ipotesi alternative
}
Criteri per la rarità (quanto è difficile avvistarla per strada in Europa, considerando esemplari prodotti e valore):
- comune: auto di massa che si vedono ogni giorno (es. Fiat Panda, VW Golf, Toyota Yaris)
- non_comune: modelli meno diffusi, premium, sportive accessibili, versioni particolari (es. BMW M240i, Alfa Giulia, Mazda MX-5)
- raro: sportive serie, auto di lusso, classiche ben tenute, tirature limitate (es. Porsche 911 Carrera, Maserati, Lancia Delta Integrale)
- epico: supercar e classiche importanti (es. Lamborghini Huracán, Ferrari 812, Porsche 911 GT3 RS, Mercedes 190SL)
- leggendario: hypercar, auto in pochissimi esemplari o icone da asta (es. Ferrari F40, Pagani, Bugatti, McLaren F1, Ferrari 250)
Usa numeri, non stringhe, per i campi numerici. Se un dato non è noto metti null. Non inventare dettagli che non si possono dedurre.`;

function buildPrompt(count, hint) {
  let p = PROMPT;
  if (count > 1) p += `\n\nTi vengono fornite ${count} foto dello STESSO veicolo da angolazioni o distanze diverse: combina gli indizi di tutte le foto (fari, fanali, badge, cerchi, interni, scritte) per un'unica identificazione più precisa. "confidence" deve riflettere le informazioni di tutte le foto.`;
  if (hint) p += `\n\nNOTA DELL'UTENTE: secondo l'utente il veicolo è "${hint}". Verifica e, se plausibile, usa questa identificazione.`;
  return p;
}

async function callGemini({ apiKey, model, images, hint }) {
  const body = {
    contents: [{
      parts: [
        { text: buildPrompt(images.length, hint) },
        ...images.map(base64 => ({ inline_data: { mime_type: 'image/jpeg', data: base64 } })),
      ],
    }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j.error?.message || `Errore ${r.status}`);
    err.status = r.status;
    throw err;
  }
  const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!text) throw new Error('Risposta vuota dal modello (foto bloccata o non valida).');
  return parseJson(text);
}

function parseJson(text) {
  const clean = text.replace(/```json|```/g, '').trim();
  try { return JSON.parse(clean); }
  catch {
    const m = clean.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Risposta del modello non interpretabile.');
  }
}

/* --- OpenRouter (alternativa gratuita: modelli ":free" che leggono immagini) --- */
const OR_PREFERRED = ['google/gemma-4-31b-it:free', 'meta/muse-ember-1.1:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free'];
let orModelsCache = null;
async function openRouterModels() {
  if (orModelsCache) return orModelsCache;
  let live = [];
  try {
    const j = await (await fetch('https://openrouter.ai/api/v1/models')).json();
    live = j.data
      .filter(m => m.id.endsWith(':free'))
      .filter(m => (m.architecture?.input_modalities || []).includes('image') && (m.architecture?.output_modalities || ['text']).includes('text'))
      .map(m => m.id);
  } catch { /* senza elenco aggiornato usa quelli noti */ }
  // Prima i preferiti ancora disponibili, poi qualsiasi altro modello gratuito con visione
  const ordered = live.length ? [...OR_PREFERRED.filter(m => live.includes(m)), ...live.filter(m => !OR_PREFERRED.includes(m))] : OR_PREFERRED;
  orModelsCache = ordered;
  return ordered;
}

async function callOpenRouter({ apiKey, model, dataUrls, hint }) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`, 'HTTP-Referer': location.origin, 'X-Title': 'Spotto' },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: buildPrompt(dataUrls.length, hint) },
          ...dataUrls.map(url => ({ type: 'image_url', image_url: { url } })),
        ],
      }],
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const err = new Error(j.error?.message || `Errore ${r.status}`);
    err.status = j.error?.code || r.status;
    throw err;
  }
  const msg = j.choices?.[0]?.message?.content;
  const text = Array.isArray(msg) ? msg.map(p => p.text || '').join('') : msg;
  if (!text) throw Object.assign(new Error('Risposta vuota dal modello.'), { status: 502 });
  return parseJson(text);
}

async function analyzeOpenRouter(st, dataUrls, hint) {
  const models = st.orModel && st.orModel !== 'auto' ? [st.orModel, ...(await openRouterModels()).filter(m => m !== st.orModel)] : await openRouterModels();
  let lastErr;
  for (const model of models.slice(0, 5)) {
    try {
      return await callOpenRouter({ apiKey: st.orKey, model, dataUrls, hint });
    } catch (e) {
      lastErr = e;
      if (e.status === 401) throw new Error('Chiave OpenRouter non valida: controllala nel Profilo.');
      if (e.status === 429 && /day|daily|free-models-per-day/i.test(e.message)) break; // limite giornaliero: inutile provare altri modelli
      continue; // modello sovraccarico, non disponibile o risposta illeggibile: prova il prossimo
    }
  }
  if (lastErr?.status === 429) throw new Error('Limite gratuito di OpenRouter raggiunto: riprova più tardi o domani.');
  throw new Error('I modelli gratuiti sono occupati in questo momento, riprova tra poco. (' + (lastErr?.message || 'errore') + ')');
}

async function analyze(dataUrls, hint) {
  const st = Settings.get();
  if (st.demo || !activeKey(st)) return demoResult(hint);
  if (st.provider === 'openrouter') return analyzeOpenRouter(st, dataUrls, hint);
  const images = dataUrls.map(u => u.split(',')[1]);
  const tried = [st.model, ...MODEL_FALLBACKS.filter(m => m !== st.model)];
  let lastErr;
  for (const model of tried) {
    try {
      return await callGemini({ apiKey: st.apiKey, model, images, hint });
    } catch (e) {
      lastErr = e;
      // Modello inesistente/dismesso o sovraccarico: prova il successivo
      if (e.status === 404 || e.status === 503 || (e.status === 400 && /model/i.test(e.message))) continue;
      break;
    }
  }
  if (lastErr?.status === 429) throw new Error('Limite gratuito raggiunto per ora: riprova tra qualche minuto (o domani).');
  if (lastErr?.status === 400 && /api key/i.test(lastErr.message)) throw new Error('Chiave API non valida: controllala nel Profilo.');
  if (lastErr?.status === 403) throw new Error('Chiave API non autorizzata: controllala nel Profilo.');
  throw lastErr || new Error('Analisi non riuscita.');
}

function normalizeResult(d) {
  d = d || {};
  const nums = ['year_from', 'year_to', 'horsepower', 'torque_nm', 'acceleration_0_100', 'top_speed_kmh', 'weight_kg',
    'new_price_eur', 'value_eur_min', 'value_eur_max', 'value_eur_estimate', 'rarity_score', 'confidence'];
  for (const k of nums) {
    if (typeof d[k] === 'string') d[k] = parseFloat(d[k].replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    if (!isFinite(d[k])) d[k] = null;
  }
  const r = norm(d.rarity);
  const map = { comune: 'comune', common: 'comune', noncomune: 'non_comune', uncommon: 'non_comune', raro: 'raro', rare: 'raro',
    epico: 'epico', epic: 'epico', leggendario: 'leggendario', legendary: 'leggendario', mitico: 'leggendario' };
  d.rarity = map[r] || 'comune';
  if (!d.value_eur_estimate && d.value_eur_min && d.value_eur_max) d.value_eur_estimate = Math.round((d.value_eur_min + d.value_eur_max) / 2);
  d.rarity_score = Math.max(1, Math.min(100, Math.round(d.rarity_score || RARITIES[d.rarity].rank * 18)));
  d.fun_facts = Array.isArray(d.fun_facts) ? d.fun_facts.filter(Boolean).slice(0, 5) : [];
  d.alternatives = Array.isArray(d.alternatives) ? d.alternatives.filter(a => a && a.model).slice(0, 3) : [];
  d.make = String(d.make || 'Sconosciuta').trim();
  d.model = String(d.model || 'Modello sconosciuto').trim();
  return d;
}

function getLocation() {
  if (!Settings.get().saveLocation || !navigator.geolocation) return Promise.resolve(null);
  return new Promise(res => {
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }),
      () => res(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  });
}

/* ---------- Icone ---------- */
const IC = {
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gallery: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  layers: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/><path d="M13.5 10.5v6M10.5 13.5h6"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><path d="M4 12h16"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8M9 17h6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  light: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
  nocar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
  garage: '<svg viewBox="0 0 24 24"><path d="M3 10l9-6 9 6v10H3z"/><path d="M7 20v-6h10v6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};
const CAR_OUTLINE = `<svg class="car-outline" viewBox="0 0 120 46">
  <path d="M18 37H9a3 3 0 01-3-3v-5c0-2 1-3.5 3-4l12-3 13-9c3-2 6-3 10-3h24c5 0 9 1.5 13 5l9 7 10 2c3 .6 5 3 5 6v4a3 3 0 01-3 3h-6"/>
  <path d="M36 37h48"/>
  <circle cx="27" cy="37" r="7.5"/><circle cx="27" cy="37" r="3"/>
  <circle cx="93" cy="37" r="7.5"/><circle cx="93" cy="37" r="3"/>
  <path d="M38 21l9-7c2-1.4 4-2 6-2h6v9zM64 12h6c4 0 7 1 10 3.5l6.5 5.5H64z"/>
  <path d="M100 26h6M8 28h5"/>
</svg>`;

/* ---------- Flusso di scansione (anche con più foto) ---------- */
const SCAN_MSGS = ['Studio la carrozzeria…', 'Controllo fari e calandra…', 'Confronto con migliaia di modelli…', 'Stimo il valore di mercato…', 'Calcolo la rarità…'];
const MAX_PHOTOS = 4;
let draft = null; // { photos: [{ full, thumb }], replaceId?, hint? } — scansione in preparazione

function needKey() {
  const st = Settings.get();
  if (!activeKey(st) && !st.demo) { openKeySheet(); return true; }
  return false;
}

async function filesToPhotos(files) {
  const out = [];
  for (const f of files) {
    try {
      const img = await loadImage(f);
      out.push({ full: resize(img, 1280, 0.82), thumb: resize(img, 420, 0.72) });
    } catch (e) { toast(e.message); }
  }
  return out;
}

async function handleFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  if (!draft && needKey()) return;
  const room = MAX_PHOTOS - (draft ? draft.photos.length : 0);
  if (files.length > room) toast(`Puoi usare al massimo ${MAX_PHOTOS} foto per auto`);
  const photos = await filesToPhotos(files.slice(0, Math.max(0, room)));
  if (!photos.length) return;
  if (!draft) draft = { photos: [] };
  draft.photos.push(...photos);
  renderComposer();
}

function startMultiScan() {
  if (needKey()) return;
  draft = { photos: [] };
  renderComposer();
}

function closeComposer() { draft = null; $('#overlay').innerHTML = ''; }

function renderComposer() {
  const ov = $('#overlay');
  const n = draft.photos.length;
  const slots = draft.photos.map((p, i) => `
    <div class="slot ${i === 0 ? 'main-slot' : ''}">
      <img src="${p.thumb}" alt="Foto ${i + 1}">
      <button class="rm" data-rm="${i}" aria-label="Rimuovi foto">${IC.x}</button>
      <span class="tag">${i === 0 ? 'Principale' : 'Foto ' + (i + 1)}</span>
    </div>`).join('');
  const add = n < MAX_PHOTOS ? `
    <div class="slot add">
      <div class="add-btns">
        <button data-add="camera" aria-label="Scatta una foto">${IC.camera}</button>
        <button data-add="gallery" aria-label="Scegli dalla galleria">${IC.gallery}</button>
      </div>
      <small>${n ? 'Aggiungi un\'altra angolazione' : 'Scatta o scegli le foto'}</small>
    </div>` : '';
  const title = n === 0 ? 'Più foto, più precisione' : n === 1 ? 'Pronta da analizzare' : `Analisi con ${n} foto`;
  const text = n === 0
    ? `Se l'auto è lontana, coperta o poco riconoscibile, aggiungi fino a ${MAX_PHOTOS} foto della stessa auto: l'AI le combina per un risultato più preciso.`
    : n === 1
      ? 'Auto poco riconoscibile? Aggiungi altre foto della stessa auto da angolazioni diverse: l\'AI le userà tutte insieme.'
      : 'L\'AI combinerà tutte le foto per identificare l\'auto. La prima è quella che vedrai sulla carta.';
  ov.innerHTML = `
    <div class="composer">
      <div class="eyebrow">${draft.replaceId ? 'Rianalizza auto' : 'Nuova scansione'} · ${n}/${MAX_PHOTOS} foto</div>
      <h2 style="margin-top:6px">${title}</h2>
      <p>${text}</p>
      <div class="slots">${slots}${add}</div>
      ${n < MAX_PHOTOS ? '<div class="angle-hints"><span>Frontale</span><span>Posteriore</span><span>Fiancata</span><span>Logo e scritte</span><span>Cerchi</span></div>' : ''}
      <button class="btn primary block" id="cmpGo" ${n ? '' : 'disabled'}>${IC.scan} ${n > 1 ? `Analizza ${n} foto` : 'Analizza'}</button>
      <button class="btn ghost block" id="cmpCancel" style="margin-top:8px">Annulla</button>
    </div>`;
  ov.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    draft.photos.splice(+b.dataset.rm, 1);
    if (!draft.photos.length && !draft.replaceId) renderComposer(); else if (!draft.photos.length) closeComposer(); else renderComposer();
  });
  ov.querySelectorAll('[data-add]').forEach(b => b.onclick = () => $(b.dataset.add === 'camera' ? '#cameraInput' : '#galleryInput').click());
  $('#cmpCancel').onclick = closeComposer;
  $('#cmpGo').onclick = () => { const d = draft; draft = null; if (d.photos.length) runScan(d); };
}

function messageCard({ icon, title, text, primary, onPrimary, secondary, onSecondary }) {
  const ov = $('#overlay');
  ov.innerHTML = `
    <div class="msg-card">
      <div class="empty" style="padding-bottom:20px"><div class="ico">${icon}</div><h3>${title}</h3><p>${esc(text)}</p></div>
      <button class="btn primary block" id="msgA">${primary}</button>
      ${secondary ? `<button class="btn ghost block" id="msgB" style="margin-top:8px">${secondary}</button>` : ''}
    </div>`;
  $('#msgA').onclick = onPrimary;
  if (secondary) $('#msgB').onclick = onSecondary;
}

async function runScan({ photos, hint, replaceId }) {
  const ov = $('#overlay');
  const fulls = photos.map(p => p.full);
  const st = Settings.get();
  ov.innerHTML = `
    <div class="scanning">
      <div class="main"><img id="scanImg" src="${fulls[0]}" alt=""><div class="grid-ov"></div><div class="laser"></div>
        <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i></div>
      ${photos.length > 1 ? `<div class="scan-thumbs">${photos.map((p, i) => `<img src="${p.thumb}" class="${i === 0 ? 'on' : ''}" alt="">`).join('')}</div>` : ''}
    </div>
    <div class="scan-msg" id="scanMsg">${SCAN_MSGS[0]}</div>
    <div class="scan-sub">${st.demo ? 'Modalità demo: risultato di esempio' : 'Analisi con ' + providerName(st)}${photos.length > 1 ? ` · ${photos.length} foto` : ''}</div>
    <div class="dots-loader"><i></i><i></i><i></i></div>`;
  let i = 0;
  const timer = setInterval(() => {
    i++;
    const m = $('#scanMsg'); if (m) m.textContent = SCAN_MSGS[i % SCAN_MSGS.length];
    if (photos.length > 1) {
      const k = i % photos.length, img = $('#scanImg');
      if (img) img.src = fulls[k];
      ov.querySelectorAll('.scan-thumbs img').forEach((t, j) => t.classList.toggle('on', j === k));
    }
  }, 1700);
  const locP = getLocation();
  const retryWithMore = () => { draft = { photos, replaceId, hint }; renderComposer(); };
  try {
    const raw = await analyze(fulls, hint);
    const data = normalizeResult(raw);
    if (raw.is_vehicle === false) {
      clearInterval(timer);
      messageCard({ icon: IC.nocar, title: 'Nessuna auto trovata', text: raw.not_vehicle_reason || 'Inquadra meglio il veicolo e riprova.',
        primary: `${IC.layers} Aggiungi altre foto`, onPrimary: retryWithMore, secondary: 'Chiudi', onSecondary: () => { ov.innerHTML = ''; } });
      return;
    }
    const location = await locP;
    const old = replaceId ? spots.find(s => s.id === replaceId) : null;
    const isNew = !spots.some(s => s.id !== replaceId && modelKey(s.data) === modelKey(data));
    const xp = RARITIES[data.rarity].xp * (isNew ? 2 : 1);
    const id = replaceId || uid();
    const spot = { id, createdAt: old?.createdAt || Date.now(), thumb: photos[0].thumb, photoCount: fulls.length, data, location: location || old?.location || null, xp, isNew };
    const before = computeStats();
    await DB.put('images', { id, full: fulls[0], extras: fulls.slice(1) });
    await DB.put('spots', spot);
    await loadSpots();
    const after = computeStats();
    clearInterval(timer);
    showReveal(spot, before, after);
  } catch (e) {
    clearInterval(timer);
    messageCard({ icon: IC.warn, title: 'Analisi non riuscita', text: e.message,
      primary: 'Riprova', onPrimary: () => runScan({ photos, hint, replaceId }), secondary: 'Chiudi', onSecondary: () => { ov.innerHTML = ''; } });
  }
}

function showReveal(spot, before, after) {
  const d = spot.data, r = RARITIES[d.rarity];
  const newAch = after.unlocked.filter(a => !before.unlocked.includes(a)).map(a => ACHIEVEMENTS.find(x => x.id === a).name);
  const ov = $('#overlay');
  ov.innerHTML = `
    <div class="reveal" style="--rc:${r.color}">
      <div class="rays"></div>
      <div class="tier">${r.label}</div>
      ${gemsHTML(r.rank)}
      <div class="flip" style="position:relative">
        ${tileHTML(spot, { noLink: true })}
        ${spot.isNew ? '<span class="badge new">Nuova nel Dex</span>' : ''}
      </div>
      <div class="pills">
        <span class="pill xp">${IC.bolt} +${spot.xp} XP${spot.isNew ? ' · ×2' : ''}</span>
        ${after.level > before.level ? `<span class="pill">${IC.star} Livello ${after.level}!</span>` : ''}
        ${newAch.map(a => `<span class="pill">${IC.trophy} ${esc(a)}</span>`).join('')}
      </div>
      <button class="btn primary block" id="ovOpen">Vedi scheda completa</button>
    </div>`;
  if (navigator.vibrate) navigator.vibrate(r.rank >= 4 ? [60, 40, 120] : 40);
  $('#ovOpen').onclick = () => {
    ov.innerHTML = '';
    const target = '#/spot/' + spot.id;
    if (location.hash === target) route(); else location.hash = target; // stessa pagina (rianalisi): ridisegna
  };
}

/* ---------- Demo ---------- */
function demoResult(hint) {
  const samples = [
    { make: 'Fiat', model: 'Panda', generation: 'Terza serie (319), 2011–oggi', year_from: 2011, year_to: null, year_estimate: '2018–2020', body_style: 'Hatchback 5 porte', category: 'Utilitaria', origin_country: 'Italia', origin_flag: '🇮🇹', color: 'Bianco', engine: '1.2 Fire 4 cilindri', fuel: 'Benzina', horsepower: 69, torque_nm: 102, acceleration_0_100: 14.2, top_speed_kmh: 164, drivetrain: 'Trazione anteriore', transmission: 'Manuale 5 marce', weight_kg: 940, production_units: 'oltre 2,5 milioni', new_price_eur: 13900, value_eur_min: 6500, value_eur_max: 9500, value_eur_estimate: 8000, rarity: 'comune', rarity_score: 4, rarity_reason: 'Una delle auto più vendute in Italia da oltre un decennio.', description: 'La city car italiana per eccellenza: compatta, pratica ed economica.', fun_facts: ['La prima Panda risale al 1980, disegnata da Giugiaro.', 'È stata l\'auto più venduta in Italia per molti anni consecutivi.', 'La versione 4x4 è apprezzata in montagna.'], collector_notes: 'Nessun interesse collezionistico per questa serie; le 4x4 tengono meglio il valore.', confidence: 92, alternatives: [{ make: 'Fiat', model: 'Panda Cross', confidence: 6 }] },
    { make: 'Porsche', model: '911 GT3', generation: '992', year_from: 2021, year_to: null, year_estimate: '2022', body_style: 'Coupé', category: 'Sportiva', origin_country: 'Germania', origin_flag: '🇩🇪', color: 'Grigio Gesso', engine: '4.0 boxer 6 aspirato', fuel: 'Benzina', horsepower: 510, torque_nm: 470, acceleration_0_100: 3.4, top_speed_kmh: 318, drivetrain: 'Trazione posteriore', transmission: 'PDK 7 marce', weight_kg: 1435, production_units: 'alcune migliaia', new_price_eur: 190000, value_eur_min: 190000, value_eur_max: 240000, value_eur_estimate: 215000, rarity: 'epico', rarity_score: 82, rarity_reason: 'Versione da pista prodotta in numeri limitati e molto ricercata.', description: 'La 911 più pura: motore aspirato che gira a 9.000 giri e assetto derivato dalle corse.', fun_facts: ['Il motore deriva da quello della 911 GT3 Cup.', 'Ha la sospensione anteriore a doppio braccio oscillante, una prima per la 911.', 'Ha girato al Nürburgring in meno di 7 minuti.'], collector_notes: 'Le versioni con cambio manuale e pacchetto Touring hanno quotazioni superiori al listino.', confidence: 88, alternatives: [{ make: 'Porsche', model: '911 GT3 Touring', confidence: 10 }] },
    { make: 'Ferrari', model: 'F40', generation: 'F120, 1987–1992', year_from: 1987, year_to: 1992, year_estimate: '1990', body_style: 'Coupé', category: 'Supercar', origin_country: 'Italia', origin_flag: '🇮🇹', color: 'Rosso Corsa', engine: '2.9 V8 biturbo', fuel: 'Benzina', horsepower: 478, torque_nm: 577, acceleration_0_100: 4.1, top_speed_kmh: 324, drivetrain: 'Trazione posteriore', transmission: 'Manuale 5 marce', weight_kg: 1100, production_units: 'circa 1.311', new_price_eur: 450000, value_eur_min: 2300000, value_eur_max: 3200000, value_eur_estimate: 2700000, rarity: 'leggendario', rarity_score: 98, rarity_reason: 'Ultima Ferrari approvata da Enzo Ferrari, prodotta in circa 1.300 esemplari.', description: 'Icona assoluta degli anni \'80, celebrazione dei 40 anni di Ferrari.', fun_facts: ['Fu la prima auto di serie a superare i 320 km/h.', 'Non ha servosterzo, ABS né radio.', 'Le portiere hanno una semplice cordicella come maniglia interna.'], collector_notes: 'Gli esemplari senza catalizzatore e senza regolazione dell\'altezza sono i più ricercati.', confidence: 95, alternatives: [] },
    { make: 'Alfa Romeo', model: 'Giulia Quadrifoglio', generation: 'Tipo 952, 2016–oggi', year_from: 2016, year_to: null, year_estimate: '2020', body_style: 'Berlina', category: 'Sportiva', origin_country: 'Italia', origin_flag: '🇮🇹', color: 'Rosso Competizione', engine: '2.9 V6 biturbo', fuel: 'Benzina', horsepower: 510, torque_nm: 600, acceleration_0_100: 3.9, top_speed_kmh: 307, drivetrain: 'Trazione posteriore', transmission: 'Automatico 8 marce', weight_kg: 1580, production_units: 'circa 10.000', new_price_eur: 98000, value_eur_min: 55000, value_eur_max: 75000, value_eur_estimate: 65000, rarity: 'raro', rarity_score: 64, rarity_reason: 'Versione al vertice della gamma Giulia, poco diffusa su strada.', description: 'Berlina sportiva con un V6 di derivazione Ferrari.', fun_facts: ['Ha battuto il record al Nürburgring per berline nel 2016.', 'Il quadrifoglio è un simbolo Alfa dal 1923.', 'Il cofano e il tetto sono in fibra di carbonio.'], collector_notes: 'Versioni speciali come la GTA hanno quotazioni molto più alte.', confidence: 86, alternatives: [{ make: 'Alfa Romeo', model: 'Giulia Veloce', confidence: 10 }] },
  ];
  let pick = samples[Math.floor(Math.random() * samples.length)];
  if (hint) {
    const base = samples.find(s => hint.toLowerCase().startsWith(s.make.toLowerCase())) || pick;
    const make = hint.toLowerCase().startsWith(base.make.toLowerCase()) ? base.make : hint.split(' ')[0];
    pick = { ...base, make, model: hint.slice(make.length).trim() || base.model };
  }
  return new Promise(res => setTimeout(() => res({ is_vehicle: true, ...JSON.parse(JSON.stringify(pick)) }), 2200));
}

/* ---------- Componenti ---------- */
function gemsHTML(rank) {
  return `<span class="gems">${[1, 2, 3, 4, 5].map(i => `<i class="gem ${i <= rank ? '' : 'off'}"></i>`).join('')}</span>`;
}

function tileHTML(s, { count = 0, noLink = false } = {}) {
  const d = s.data, r = RARITIES[d.rarity];
  const tag = noLink ? 'div' : 'a';
  return `<${tag} class="tile ${r.rank >= 4 ? 'foil' : ''}" ${noLink ? '' : `href="#/spot/${s.id}"`} style="--rc:${r.color}">
    <img src="${s.thumb}" alt="" loading="lazy">
    <span class="badge">${r.label}</span>
    ${count > 1 ? `<span class="badge dark count">×${count}</span>` : ''}
    <div class="meta">
      <div class="mk">${esc(d.origin_flag || '')} ${esc(d.make)}</div>
      <div class="name">${esc(d.model)}</div>
      <div class="sub"><span>${eurCompact(d.value_eur_estimate)}</span><span>${num(d.horsepower, ' CV')}</span></div>
    </div>
  </${tag}>`;
}

function ringStyle(frac, color = 'var(--accent)') {
  return `background:conic-gradient(${color} ${Math.max(0, Math.min(1, frac)) * 360}deg, var(--surface-3) 0)`;
}

function setChrome({ title = '', back = false, tab, right = '', brand = false }) {
  $('#title').innerHTML = brand ? '<span class="wordmark">Spot<i>to</i></span>' : esc(title);
  $('#backBtn').hidden = !back;
  $('#topbarRight').innerHTML = right;
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  view.style.animation = 'none'; void view.offsetWidth; view.style.animation = '';
  window.scrollTo(0, 0);
}

/* ---------- Schermate ---------- */
function renderScan() {
  const st = computeStats();
  setChrome({ brand: true, tab: 'scan', right: `<a class="lv-pill" href="#/profile"><b>${st.level}</b>${num(st.xp)} XP</a>` });
  view.innerHTML = `
    <section class="hero">
      <div class="viewfinder">
        <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
        ${CAR_OUTLINE}
        <div class="sweep"></div>
        <div class="hud">AI · PRONTA</div>
      </div>
      <h2>Hai visto<br>un'<em>auto</em>?</h2>
      <p class="muted">Scatta una foto: scopri modello, valore e rarità e aggiungila al tuo garage.</p>
      <div class="actions">
        <button class="btn primary" id="shootBtn">${IC.camera} Scatta foto</button>
        <button class="btn" id="galleryBtn" aria-label="Scegli dalla galleria">${IC.gallery}</button>
        <button class="btn" id="multiBtn" aria-label="Scansione con più foto">${IC.layers}</button>
      </div>
      ${Settings.get().demo ? '<div class="demo-note">Modalità demo attiva: i risultati sono di esempio. Inserisci la chiave gratuita nel <a class="link" href="#/profile">Profilo</a>.</div>' : ''}
    </section>
    <a class="card level-strip" href="#/profile">
      <div class="ring" style="width:46px;height:46px;${ringStyle(st.levelProgress)}"><b style="font-size:19px">${st.level}</b></div>
      <div class="track">
        <div class="row" style="justify-content:space-between"><span class="eyebrow">Livello ${st.level}</span><span class="small muted">${num(st.xp)} / ${num(st.nextLvlXp)} XP</span></div>
        <div class="xpbar" style="margin-top:8px"><i style="width:${st.levelProgress * 100}%"></i></div>
      </div>
    </a>
    <div class="quick-stats">
      <div class="stat"><b>${st.count}</b><span>Auto</span></div>
      <div class="stat"><b>${eurCompact(st.value)}</b><span>Valore</span></div>
      <div class="stat"><b>${st.brands}</b><span>Marchi</span></div>
    </div>
    ${spots.length ? `
    <section class="section">
      <div class="section-head"><h2>Ultimi avvistamenti</h2><a href="#/garage">Tutti</a></div>
      <div class="hscroll">${spots.slice(0, 10).map(s => tileHTML(s)).join('')}</div>
    </section>` : ''}
    <section class="section">
      <div class="section-head"><h2>Foto perfette</h2></div>
      <div class="tips">
        <div class="tip">${IC.camera}<span>Inquadra l'auto intera di tre quarti, con frontale o posteriore ben visibili.</span></div>
        <div class="tip">${IC.layers}<span>Auto lontana o coperta? Usa il tasto con i due riquadri per analizzare fino a ${MAX_PHOTOS} foto insieme.</span></div>
        <div class="tip">${IC.light}<span>Evita controluce e riflessi forti: fari, calandra e scritte aiutano a riconoscere la versione.</span></div>
      </div>
    </section>`;
  $('#shootBtn').onclick = () => { if (!needKey()) $('#cameraInput').click(); };
  $('#galleryBtn').onclick = () => { if (!needKey()) $('#galleryInput').click(); };
  $('#multiBtn').onclick = startMultiScan;
}

const garageState = { rarity: 'all', sort: 'recent', q: '', mode: 'grid' };
function renderGarage() {
  setChrome({ title: 'Garage', tab: 'garage' });
  const st = computeStats();
  if (!spots.length) {
    view.innerHTML = `<div class="empty"><div class="ico">${IC.garage}</div>
      <h3>Il garage è vuoto</h3><p>Le auto che scansioni finiranno qui, pronte da collezionare.</p>
      <a class="btn primary" style="margin-top:18px" href="#/scan">${IC.camera} Scansiona la prima auto</a></div>`;
    return;
  }
  const bar = RARITY_KEYS.filter(k => st.byRarity[k]).map(k => `<i style="flex:${st.byRarity[k]};background:${RARITIES[k].color}"></i>`).join('');
  const legend = RARITY_KEYS.filter(k => st.byRarity[k]).map(k => `<span><i class="gem" style="--rc:${RARITIES[k].color}"></i>${RARITIES[k].label} ${st.byRarity[k]}</span>`).join('');
  view.innerHTML = `
    <div class="value-hero">
      <div class="eyebrow">Valore stimato del garage</div>
      <b>${eur.format(st.value)}</b>
      <div class="sub"><span>${st.count} auto</span><span>${st.models} modelli unici</span><span>${st.brands} marchi</span></div>
      <div class="rarity-bar">${bar}</div>
      <div class="legend">${legend}</div>
    </div>
    <div class="seg"><button data-mode="grid">Collezione</button><button data-mode="map">Mappa</button></div>
    <div id="garageBody"></div>`;
  view.querySelectorAll('.seg button').forEach(b => {
    b.classList.toggle('on', b.dataset.mode === garageState.mode);
    b.onclick = () => { garageState.mode = b.dataset.mode; renderGarage(); };
  });
  if (garageState.mode === 'map') return renderMap($('#garageBody'));

  const body = $('#garageBody');
  body.innerHTML = `
    <div class="chips">
      <button class="chip" data-r="all">Tutte ${st.count}</button>
      ${RARITY_KEYS.map(k => `<button class="chip" data-r="${k}"><i class="gem" style="--rc:${RARITIES[k].color}"></i>${RARITIES[k].label} ${st.byRarity[k] || 0}</button>`).join('')}
    </div>
    <div class="toolbar">
      <label class="search">${IC.search}<input class="input" type="search" placeholder="Cerca marca o modello" id="gSearch" value="${esc(garageState.q)}"></label>
      <select class="input" id="gSort" aria-label="Ordina">
        <option value="recent">Recenti</option><option value="value">Valore</option>
        <option value="rarity">Rarità</option><option value="hp">Potenza</option><option value="name">Nome</option>
      </select>
    </div>
    <div class="grid" id="gGrid"></div>`;
  const draw = () => {
    body.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.r === garageState.rarity));
    const q = norm(garageState.q);
    const list = spots.filter(s => (garageState.rarity === 'all' || s.data.rarity === garageState.rarity)
      && (!q || norm(s.data.make + s.data.model).includes(q)));
    const sorters = {
      recent: (a, b) => b.createdAt - a.createdAt,
      value: (a, b) => (b.data.value_eur_estimate || 0) - (a.data.value_eur_estimate || 0),
      rarity: (a, b) => (b.data.rarity_score || 0) - (a.data.rarity_score || 0),
      hp: (a, b) => (b.data.horsepower || 0) - (a.data.horsepower || 0),
      name: (a, b) => (a.data.make + a.data.model).localeCompare(b.data.make + b.data.model),
    };
    list.sort(sorters[garageState.sort]);
    $('#gGrid').innerHTML = list.length ? list.map(s => tileHTML(s)).join('') : '<p class="muted small">Nessuna auto con questi filtri.</p>';
  };
  body.querySelectorAll('.chip').forEach(c => c.onclick = () => { garageState.rarity = c.dataset.r; draw(); });
  $('#gSearch').oninput = e => { garageState.q = e.target.value; draw(); };
  $('#gSort').value = garageState.sort;
  $('#gSort').onchange = e => { garageState.sort = e.target.value; draw(); };
  draw();
}

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((res, rej) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload = res; s.onerror = () => rej(new Error('Mappa non disponibile offline'));
    document.head.appendChild(s);
  });
}
async function renderMap(el) {
  const withLoc = spots.filter(s => s.location);
  if (!withLoc.length) {
    el.innerHTML = `<div class="empty"><div class="ico">${IC.pin}</div>
      <h3>Nessuna posizione</h3><p>Attiva "Salva posizione degli avvistamenti" nel <a class="link" href="#/profile">Profilo</a> per vedere dove hai trovato ogni auto.</p></div>`;
    return;
  }
  el.innerHTML = '<div id="map"></div>';
  try { await loadLeaflet(); } catch (e) { el.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const map = L.map('map', { attributionControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const bounds = [];
  for (const s of withLoc) {
    const r = RARITIES[s.data.rarity];
    L.circleMarker([s.location.lat, s.location.lon], { radius: 9, color: '#0a0b0e', weight: 2, fillColor: r.hex, fillOpacity: 1 })
      .addTo(map).bindPopup(`<b>${esc(s.data.make)} ${esc(s.data.model)}</b><br>${r.label} · ${eurCompact(s.data.value_eur_estimate)}<br><a href="#/spot/${s.id}">Apri scheda</a>`);
    bounds.push([s.location.lat, s.location.lon]);
  }
  map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
}

function meterHTML(label, value, frac) {
  return `<div class="meter"><div class="lbl"><span>${label}</span><b>${value}</b></div>
    <div class="bar"><i style="width:${Math.max(3, Math.min(100, frac * 100))}%"></i></div></div>`;
}

async function renderSpot(id) {
  const s = spots.find(x => x.id === id);
  if (!s) { location.hash = '#/garage'; return; }
  const d = s.data, r = RARITIES[d.rarity];
  setChrome({ title: d.make, back: true, tab: 'garage',
    right: `<button class="icon-btn" id="shareBtn" aria-label="Condividi">${IC.share}</button>` });
  const img = await DB.get('images', id);
  const photos = img ? [img.full, ...(img.extras || [])] : [s.thumb];
  const info = [
    ['Generazione', d.generation], ['Anno stimato', d.year_estimate], ['Carrozzeria', d.body_style], ['Categoria', d.category],
    ['Origine', [d.origin_flag, d.origin_country].filter(Boolean).join(' ')], ['Motore', d.engine], ['Alimentazione', d.fuel],
    ['Trazione', d.drivetrain], ['Cambio', d.transmission], ['Coppia', d.torque_nm ? num(d.torque_nm, ' Nm') : null],
    ['Peso', d.weight_kg ? num(d.weight_kg, ' kg') : null], ['Esemplari prodotti', d.production_units],
    ['Prezzo da nuova', d.new_price_eur ? eur.format(d.new_price_eur) : null], ['Colore', d.color],
    ['Avvistata il', fmtDate(s.createdAt)],
  ].filter(([, v]) => v);
  const conf = d.confidence ?? null;
  view.innerHTML = `
    <div style="--rc:${r.color}">
      <div class="detail-hero">
        <div class="gallery" id="gal">${photos.map((p, i) => `<img src="${p}" alt="${esc(d.make + ' ' + d.model)} foto ${i + 1}">`).join('')}</div>
        <span class="badge">${r.label}</span>
        ${photos.length > 1 ? `<div class="dots">${photos.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>` : ''}
        <div class="detail-title">
          <div class="mk">${esc(d.origin_flag || '')} ${esc(d.make)}</div>
          <h2>${esc(d.model)}</h2>
          <div class="gen">${esc([d.trim, d.year_from ? `${d.year_from}–${d.year_to || 'oggi'}` : '', d.category].filter(Boolean).join(' · '))}</div>
        </div>
      </div>

      <div class="panel value-panel">
        <div><div class="eyebrow">Valore stimato</div><b>${d.value_eur_estimate ? eur.format(d.value_eur_estimate) : '—'}</b></div>
        <div class="range">${d.value_eur_min && d.value_eur_max ? `da ${eurCompact(d.value_eur_min)}<br>a ${eurCompact(d.value_eur_max)}` : ''}</div>
      </div>

      <div class="panel">
        <h3>Rarità</h3>
        <div class="rarity-panel">
          <div class="big">${d.rarity_score}<span class="muted" style="font-size:18px">/100</span></div>
          <div class="grow"><div style="font-family:var(--display);font-size:20px;font-weight:800;text-transform:uppercase;color:var(--rc)">${r.label}</div>${gemsHTML(r.rank)}</div>
          <span class="badge dark">+${s.xp} XP</span>
        </div>
        ${d.rarity_reason ? `<p class="prose" style="margin-top:10px;font-size:14px">${esc(d.rarity_reason)}</p>` : ''}
      </div>

      <div class="panel">
        <h3>Prestazioni</h3>
        ${meterHTML('Potenza', num(d.horsepower, ' CV'), (d.horsepower || 0) / 1000)}
        ${meterHTML('0–100 km/h', d.acceleration_0_100 ? num(d.acceleration_0_100, ' s') : '—', d.acceleration_0_100 ? (16 - d.acceleration_0_100) / 14 : 0)}
        ${meterHTML('Velocità massima', num(d.top_speed_kmh, ' km/h'), (d.top_speed_kmh || 0) / 420)}
      </div>

      ${d.description ? `<div class="panel"><h3>L'auto</h3><p class="prose">${esc(d.description)}</p></div>` : ''}
      <div class="panel"><h3>Scheda tecnica</h3><div class="infolist">${info.map(([k, v]) => `<div><span>${k}</span><span>${esc(v)}</span></div>`).join('')}</div></div>
      ${d.fun_facts.length ? `<div class="panel"><h3>Curiosità</h3><ol class="facts">${d.fun_facts.map(f => `<li>${esc(f)}</li>`).join('')}</ol></div>` : ''}
      ${d.collector_notes ? `<div class="panel"><h3>Note da collezionista</h3><p class="prose">${esc(d.collector_notes)}</p></div>` : ''}

      <div class="panel">
        <h3>Riconoscimento</h3>
        <div class="conf">
          <div class="ring" style="width:46px;height:46px;${ringStyle((conf || 0) / 100, conf >= 70 ? 'var(--ok)' : conf >= 40 ? 'var(--r-legend)' : 'var(--danger)')}"><span>${conf ?? '—'}%</span></div>
          <span>Affidabilità dell'identificazione, basata su ${photos.length} ${photos.length === 1 ? 'foto' : 'foto'}. Valori e dati sono stime dell'AI, non perizie.</span>
        </div>
        ${d.alternatives.length ? `<div class="small muted" style="margin-top:14px">Non è lei? Potrebbe essere:</div>
          <div class="alts">${d.alternatives.map((a, i) => `<button class="btn sm" data-alt="${i}">${esc(a.make)} ${esc(a.model)}</button>`).join('')}</div>` : ''}
        <div class="actions-col">
          ${photos.length < MAX_PHOTOS ? `<button class="btn block" id="addPhotosBtn">${IC.layers} Aggiungi foto e rianalizza</button>` : ''}
          <button class="btn block" id="fixBtn">${IC.edit} Correggi a mano</button>
        </div>
      </div>

      <div class="actions-col">
        ${s.location ? `<a class="btn block" target="_blank" rel="noopener" href="https://maps.apple.com/?ll=${s.location.lat},${s.location.lon}&q=${encodeURIComponent(d.make + ' ' + d.model)}">${IC.pin} Vedi dove l'hai trovata</a>` : ''}
        <button class="btn block" id="shareBtn2">${IC.share} Condividi la carta</button>
        <button class="btn ghost danger block" id="delBtn">${IC.trash} Elimina dal garage</button>
      </div>
    </div>`;

  const gal = $('#gal');
  if (photos.length > 1) gal.onscroll = () => {
    const k = Math.round(gal.scrollLeft / gal.clientWidth);
    view.querySelectorAll('.dots i').forEach((dot, j) => dot.classList.toggle('on', j === k));
  };
  const photoObjs = () => photos.map((p, i) => ({ full: p, thumb: i === 0 ? s.thumb : p }));
  const reanalyze = hint => { if (!needKey()) runScan({ photos: photoObjs(), hint, replaceId: s.id }); };
  view.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => { const a = d.alternatives[+b.dataset.alt]; reanalyze(`${a.make} ${a.model}`); });
  const addBtn = $('#addPhotosBtn');
  if (addBtn) addBtn.onclick = () => { if (needKey()) return; draft = { photos: photoObjs(), replaceId: s.id }; renderComposer(); };
  $('#fixBtn').onclick = () => {
    const v = prompt('Scrivi marca e modello corretti (es. "BMW M3 E46")');
    if (v && v.trim()) reanalyze(v.trim());
  };
  $('#delBtn').onclick = async () => {
    if (!confirm(`Eliminare ${d.make} ${d.model} dal garage?`)) return;
    await DB.del('spots', id); await DB.del('images', id); await loadSpots();
    toast('Auto eliminata'); location.hash = '#/garage';
  };
  $('#shareBtn').onclick = $('#shareBtn2').onclick = () => shareCard(s, photos[0]);
}

function renderDex() {
  setChrome({ title: 'Dex', tab: 'dex' });
  const found = new Map();
  for (const s of spots) {
    const k = norm(s.data.make);
    if (!found.has(k)) found.set(k, { name: s.data.make, flag: s.data.origin_flag, models: new Set() });
    found.get(k).models.add(s.data.model);
  }
  const known = new Set(DEX_BRANDS.map(([b]) => norm(b)));
  const extra = [...found.entries()].filter(([k]) => !known.has(k)).map(([, v]) => [v.name, v.flag || '🏁']);
  const all = [...DEX_BRANDS, ...extra];
  const foundCount = all.filter(([b]) => found.has(norm(b))).length;
  const models = new Set(spots.map(s => modelKey(s.data))).size;
  // marchi trovati in cima, poi quelli da scoprire
  const sorted = [...all].sort((a, b) => (found.has(norm(b[0])) - found.has(norm(a[0]))) || a[0].localeCompare(b[0]));
  view.innerHTML = `
    <div class="card dex-hero">
      <div class="ring" style="${ringStyle(foundCount / all.length)}"><div style="text-align:center"><b>${Math.round(foundCount / all.length * 100)}%</b></div></div>
      <div class="grow">
        <div class="eyebrow">Collezione marchi</div>
        <div style="font-family:var(--display);font-size:30px;font-weight:800;line-height:1.05;margin-top:2px">${foundCount} <span class="muted">/ ${all.length}</span></div>
        <div class="small muted" style="margin-top:2px">${models} modelli unici scoperti</div>
      </div>
    </div>
    <div class="brand-grid">
      ${sorted.map(([b, flag]) => {
        const f = found.get(norm(b));
        return f ? `<a class="brand found" href="#/brand/${encodeURIComponent(b)}"><span class="flag">${esc(flag)}</span><span class="bn">${esc(b)}</span><span class="bc">${f.models.size} ${f.models.size === 1 ? 'modello' : 'modelli'}</span></a>`
                 : `<div class="brand locked"><span class="lock">${IC.lock}</span><span class="flag">${esc(flag)}</span><span class="bn">${esc(b)}</span><span class="bc">Da scoprire</span></div>`;
      }).join('')}
    </div>`;
}

function renderBrand(name) {
  const list = spots.filter(s => norm(s.data.make) === norm(name));
  setChrome({ title: name, back: true, tab: 'dex' });
  const byModel = new Map();
  for (const s of list) { const k = norm(s.data.model); if (!byModel.has(k)) byModel.set(k, []); byModel.get(k).push(s); }
  view.innerHTML = `<p class="eyebrow" style="margin-bottom:14px">${byModel.size} ${byModel.size === 1 ? 'modello' : 'modelli'} · ${list.length} avvistamenti</p>
    <div class="grid">${[...byModel.values()].map(arr => {
      const best = arr.slice().sort((a, b) => (b.data.rarity_score || 0) - (a.data.rarity_score || 0))[0];
      return tileHTML(best, { count: arr.length });
    }).join('')}</div>`;
}

function renderProfile() {
  setChrome({ title: 'Profilo', tab: 'profile' });
  const st = computeStats(), set = Settings.get();
  view.innerHTML = `
    <div class="card profile-hero">
      <div class="ring" style="${ringStyle(st.levelProgress)}"><div><b>${st.level}</b><small>LIVELLO</small></div></div>
      <div class="grow">
        <div style="font-family:var(--display);font-size:28px;font-weight:800;text-transform:uppercase;line-height:1">Spotter</div>
        <div class="small muted" style="margin-top:4px">${num(st.xp)} XP · prossimo livello a ${num(st.nextLvlXp)}</div>
        <div class="xpbar" style="margin-top:10px"><i style="width:${st.levelProgress * 100}%"></i></div>
        <div class="small muted" style="margin-top:8px">${st.unlocked.length}/${ACHIEVEMENTS.length} traguardi · ${st.count} auto</div>
      </div>
    </div>

    <section class="section">
      <div class="section-head"><h2>Traguardi</h2><span class="small muted">+${ACH_XP} XP ciascuno</span></div>
      <div class="ach">${ACHIEVEMENTS.map(a => {
        const got = st.unlocked.includes(a.id);
        return `<div class="${got ? 'got' : ''}"><span class="ai">${got ? IC.trophy : IC.lock}</span><span><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></span></div>`;
      }).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Riconoscimento AI</h2></div>
      <div class="card">
        <div class="row" style="margin-bottom:14px">
          <span class="gem" style="--rc:${activeKey(set) ? 'var(--ok)' : set.demo ? 'var(--r-legend)' : 'var(--danger)'}"></span>
          <span class="small">${activeKey(set) ? `Servizio attivo: <b>${providerName(set)}</b>` : set.demo ? 'Stai usando la modalità demo.' : 'Nessuna chiave configurata.'}</span>
        </div>
        <button class="btn primary block" id="keyBtn">${activeKey(set) ? 'Cambia servizio o chiave' : 'Configura la chiave gratuita'}</button>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Impostazioni</h2></div>
      <div class="card settings-list">
        <label class="switch-row"><span>Salva posizione degli avvistamenti</span>
          <span class="switch"><input type="checkbox" id="locToggle" ${set.saveLocation ? 'checked' : ''}><i></i></span></label>
        <label class="switch-row"><span>Modalità demo (senza AI)</span>
          <span class="switch"><input type="checkbox" id="demoToggle" ${set.demo ? 'checked' : ''}><i></i></span></label>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Dati</h2></div>
      <div class="danger-zone">
        <div class="btn-row">
          <button class="btn" id="exportBtn">Esporta backup</button>
          <button class="btn" id="importBtn">Importa backup</button>
        </div>
        <button class="btn ghost danger block" id="wipeBtn">${IC.trash} Cancella tutto il garage</button>
      </div>
      <p class="small muted" style="margin-top:12px;line-height:1.5">Le auto e le foto restano solo su questo telefono. Fai un backup ogni tanto: se cancelli i dati di Safari o rimuovi l'app dalla Home, il garage va perso.</p>
    </section>
    <p class="small muted" style="text-align:center;margin-top:28px"><span class="wordmark" style="font-size:18px">Spot<i>to</i></span><br>gratuita · senza account · senza pubblicità</p>`;
  $('#keyBtn').onclick = openKeySheet;
  $('#locToggle').onchange = e => {
    Settings.set({ saveLocation: e.target.checked });
    if (e.target.checked) getLocation().then(p => { if (!p) toast('Posizione non disponibile: consenti l\'accesso nelle impostazioni'); });
  };
  $('#demoToggle').onchange = e => { Settings.set({ demo: e.target.checked }); toast(e.target.checked ? 'Modalità demo attiva' : 'Modalità demo disattivata'); };
  $('#exportBtn').onclick = exportBackup;
  $('#importBtn').onclick = () => $('#importInput').click();
  $('#wipeBtn').onclick = async () => {
    if (!confirm('Cancellare tutte le auto del garage? L\'operazione non si può annullare.')) return;
    await DB.clear('spots'); await DB.clear('images'); await loadSpots(); toast('Garage svuotato'); renderProfile();
  };
}

/* ---------- Chiave API ---------- */
function openKeySheet() {
  const set = Settings.get();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  let provider = activeKey(set) ? set.provider : 'openrouter';
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.onclick = e => { if (e.target === wrap) close(); };

  const draw = () => {
    const isOR = provider === 'openrouter';
    wrap.innerHTML = `
    <div class="sheet">
      <div class="grab"></div>
      <h2>Attiva il riconoscimento gratuito</h2>
      <p class="muted small" style="line-height:1.5;margin-bottom:12px">Scegli il servizio di intelligenza artificiale. Sono entrambi gratuiti: ti serve solo una chiave personale (2 minuti, nessuna carta di credito).</p>
      <div class="seg">
        <button data-p="openrouter" class="${isOR ? 'on' : ''}">OpenRouter</button>
        <button data-p="gemini" class="${!isOR ? 'on' : ''}">Google Gemini</button>
      </div>
      ${isOR ? `
      <ol class="steps">
        <li>Apri <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">openrouter.ai/settings/keys</a> e tocca <b>Sign in</b>: puoi entrare con Google, GitHub o un'email.</li>
        <li>Tocca <b>Create API Key</b> (o <b>Create Key</b>), dai un nome qualsiasi (es. "Spotto") e lascia vuoto il limite di credito.</li>
        <li>Copia la chiave (inizia con <b>sk-or-</b>): viene mostrata una volta sola.</li>
        <li>Incollala qui sotto e salva.</li>
      </ol>
      <label class="field"><span>Chiave API OpenRouter</span>
        <input class="input" id="keyInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-or-v1-…" value="${esc(set.orKey)}"></label>
      <label class="field"><span>Modello (avanzato, "auto" = sceglie da solo tra quelli gratuiti)</span>
        <input class="input" id="modelInput" autocapitalize="off" spellcheck="false" value="${esc(set.orModel)}"></label>
      ` : `
      <ol class="steps">
        <li>Apri <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> e accedi con il tuo account Google.</li>
        <li>Tocca <b>Create API key</b> (Crea chiave API) e copiala.</li>
        <li>Incollala qui sotto e salva.</li>
      </ol>
      <label class="field"><span>Chiave API Gemini</span>
        <input class="input" id="keyInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza…" value="${esc(set.apiKey)}"></label>
      <label class="field"><span>Modello (avanzato)</span>
        <input class="input" id="modelInput" autocapitalize="off" spellcheck="false" value="${esc(set.model)}"></label>
      `}
      <div style="display:grid;gap:8px">
        <button class="btn primary block" id="keySave">Salva e verifica</button>
        <button class="btn block" id="keyDemo">Prova prima in modalità demo</button>
        <button class="btn block" id="keyCancel">Annulla</button>
      </div>
      <p class="small muted" style="margin-top:12px;line-height:1.5">${isOR
        ? 'La chiave resta salvata solo su questo telefono e viene inviata solo a OpenRouter. I modelli gratuiti hanno un limite giornaliero di richieste e a volte sono occupati: in quel caso l\'app prova da sola un altro modello.'
        : 'La chiave resta salvata solo su questo telefono e viene inviata solo a Google. Con il piano gratuito Google può usare le foto inviate per migliorare i suoi servizi.'}</p>
    </div>`;
    wrap.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { provider = b.dataset.p; draw(); });
    $('#keyCancel', wrap).onclick = close;
    $('#keyDemo', wrap).onclick = () => { Settings.set({ demo: true, onboarded: true }); close(); toast('Modalità demo attiva'); route(); };
    $('#keySave', wrap).onclick = async () => {
      const key = $('#keyInput', wrap).value.trim();
      const model = $('#modelInput', wrap).value.trim() || (isOR ? 'auto' : 'gemini-flash-latest');
      if (!key) { toast('Incolla la chiave'); return; }
      const btn = $('#keySave', wrap);
      btn.disabled = true; btn.textContent = 'Verifico…';
      try {
        const r = isOR
          ? await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` } })
          : await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } });
        if (!r.ok) throw new Error();
        Settings.set(isOR
          ? { provider: 'openrouter', orKey: key, orModel: model, demo: false, onboarded: true }
          : { provider: 'gemini', apiKey: key, model, demo: false, onboarded: true });
        close(); toast('Chiave salvata: sei pronto a scansionare!'); route();
      } catch {
        btn.disabled = false; btn.textContent = 'Salva e verifica';
        toast('Chiave non valida o nessuna connessione');
      }
    };
  };
  draw();
}

/* ---------- Backup ---------- */
async function exportBackup() {
  const images = await DB.all('images');
  const blob = new Blob([JSON.stringify({ app: 'spotto', version: 1, exportedAt: Date.now(), spots, images })], { type: 'application/json' });
  const file = new File([blob], `spotto-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup Spotto' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'spotto' || !Array.isArray(j.spots)) throw new Error();
    for (const img of j.images || []) await DB.put('images', img);
    for (const s of j.spots) await DB.put('spots', s);
    await loadSpots();
    toast(`Importate ${j.spots.length} auto`); route();
  } catch { toast('File di backup non valido'); }
}

/* ---------- Condivisione card ---------- */
async function shareCard(s, photo) {
  const d = s.data, r = RARITIES[d.rarity];
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0e0f12'; g.fillRect(0, 0, W, H);
  g.fillStyle = r.hex; roundRect(g, 30, 30, W - 60, H - 60, 48); g.fill();
  g.fillStyle = '#17191e'; roundRect(g, 42, 42, W - 84, H - 84, 40); g.fill();
  const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = photo; });
  if (img) {
    const bw = W - 84, bh = 740, sc = Math.max(bw / img.width, bh / img.height);
    g.save(); roundRect(g, 42, 42, bw, bh, 40); g.clip();
    g.drawImage(img, 42 + (bw - img.width * sc) / 2, 42 + (bh - img.height * sc) / 2, img.width * sc, img.height * sc);
    g.restore();
  }
  g.fillStyle = r.hex;
  g.font = `800 34px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const tw = g.measureText(r.label.toUpperCase()).width;
  roundRect(g, 80, 80, tw + 48, 64, 14); g.fill();
  g.fillStyle = '#0b0c0e'; g.fillText(r.label.toUpperCase(), 104, 124);
  g.fillStyle = r.hex; g.font = `750 36px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.fillText(d.make.toUpperCase(), 90, 860);
  g.fillStyle = '#f2f3f5'; g.font = `850 78px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  fitText(g, d.model, 90, 945, W - 180, 78);
  g.fillStyle = '#8b919c'; g.font = `500 34px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.fillText(d.year_estimate || d.generation || '', 90, 1000);
  const stats = [['VALORE', eurCompact(d.value_eur_estimate)], ['POTENZA', num(d.horsepower, ' CV')], ['RARITÀ', d.rarity_score + '/100']];
  stats.forEach(([k, v], i) => {
    const x = 90 + i * 310;
    g.fillStyle = '#8b919c'; g.font = `700 26px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; g.fillText(k, x, 1100);
    g.fillStyle = '#f2f3f5'; g.font = `800 50px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; g.fillText(v, x, 1162);
  });
  g.fillStyle = '#ff6a1a'; g.font = `800 30px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.fillText('SPOTTO', 90, 1262);
  g.fillStyle = '#8b919c'; g.font = `500 28px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  g.fillText('Avvistata il ' + fmtDate(s.createdAt), 250, 1262);
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
  const file = new File([blob], `spotto-${norm(d.make)}-${norm(d.model)}.jpg`, { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `Ho avvistato una ${d.make} ${d.model} (${r.label})!` }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}
function roundRect(g, x, y, w, h, rad) {
  g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath();
}
function fitText(g, text, x, y, maxW, size) {
  while (size > 36 && g.measureText(text).width > maxW) { size -= 4; g.font = g.font.replace(/\d+px/, size + 'px'); }
  g.fillText(text, x, y);
}

/* ---------- Benvenuto ---------- */
function renderWelcome() {
  setChrome({ brand: true, tab: 'scan' });
  view.innerHTML = `
    <section class="hero">
      <div class="viewfinder">
        <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
        ${CAR_OUTLINE}
        <div class="sweep"></div>
        <div class="hud">BENVENUTO</div>
      </div>
      <h2>Ogni auto per strada è una <em>carta</em> da collezionare.</h2>
      <p class="muted">Fotografa un'auto: Spotto riconosce marca, modello e generazione, stima valore, potenza e rarità e la aggiunge al tuo garage. Completa il Dex, sali di livello, sblocca i traguardi.</p>
      <div style="display:grid;gap:10px;margin-top:20px;position:relative">
        <button class="btn primary block" id="wKey">Attiva il riconoscimento gratuito</button>
        <button class="btn block" id="wDemo">Esplora in modalità demo</button>
      </div>
    </section>
    <div class="quick-stats">
      <div class="stat"><b>Gratis</b><span>Niente abbonamenti</span></div>
      <div class="stat"><b>Privata</b><span>Dati sul telefono</span></div>
      <div class="stat"><b>5</b><span>Rarità</span></div>
    </div>`;
  $('#wKey').onclick = openKeySheet;
  $('#wDemo').onclick = () => { Settings.set({ demo: true, onboarded: true }); route(); };
}

/* ---------- Router ---------- */
function route() {
  draft = null;
  $('#overlay').innerHTML = '';
  const h = location.hash.replace(/^#\/?/, '');
  const [page, arg] = h.split('/');
  const st = Settings.get();
  if (!st.onboarded && !activeKey(st) && (!page || page === 'scan')) return renderWelcome();
  switch (page) {
    case 'garage': return renderGarage();
    case 'dex': return renderDex();
    case 'profile': return renderProfile();
    case 'spot': return renderSpot(arg);
    case 'brand': return renderBrand(decodeURIComponent(arg || ''));
    default: return renderScan();
  }
}

/* ---------- Avvio ---------- */
$('#backBtn').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/garage');
$('#shutterBtn').onclick = () => { if (!needKey()) $('#cameraInput').click(); };
$('#cameraInput').onchange = e => { handleFiles(e.target.files); e.target.value = ''; };
$('#galleryInput').onchange = e => { handleFiles(e.target.files); e.target.value = ''; };
$('#importInput').onchange = e => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; };
window.addEventListener('hashchange', route);

(async () => {
  try { await loadSpots(); } catch { toast('Archivio non disponibile in questa modalità del browser'); }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
