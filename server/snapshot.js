// Data snapshot: gathers everything the upgrade advice needs, on a schedule, so the page (and the Claude
// version, through the backup file) has a complete, consistent picture without live lookups.
//   - EDHREC: each commander's page (synergy / inclusion per card) plus its top theme pages
//   - Scryfall: the daily "Oracle Cards" bulk file (Scryfall asks heavy users to use bulk data),
//     trimmed to the cards that matter (collection + every EDHREC card + combo pieces)
//   - Commander Spellbook: combos each deck has, and combos it is one card away from
import { proxyFetch } from "./proxy.js";

const UA = "CommanderForge/1.0 (self-hosted deckbuilder)";
const EDH_DELAY_MS = 1200;          // be gentle with EDHREC's free data feed
const THEMES_PER_COMMANDER = 3;
const BULK_MAX_AGE_MS = 20 * 3600e3;

export const slugify = (n) => String(n).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(" // ")[0].replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-");
const key = (n) => String(n || "").toLowerCase().replace(/\s+/g, " ").trim();
const BASICS = /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Same shape as the page's digestEdh(), so both use one format.
export function digestEdh(j) {
  const jd = (j && j.container && j.container.json_dict) || {};
  const seen = {}; const pool = [];
  (jd.cardlists || []).forEach((l) => (l.cardviews || []).forEach((v) => {
    const k = key(v.name); if (!v.name || seen[k]) return; seen[k] = 1;
    pool.push({ n: v.name, syn: Math.round((v.synergy || 0) * 100), inc: v.potential_decks ? Math.round((v.num_decks / v.potential_decks) * 100) : null, decks: v.num_decks || 0, list: l.tag });
  }));
  return { numDecks: (jd.card && jd.card.num_decks) || null, themes: (j.tag_counts || []).slice(0, 10).map((t) => ({ slug: t.slug, name: t.value, count: t.count })), pool, avg: { land: j.land, basic: j.basic, creature: j.creature }, brackets: j.bracket_counts || null };
}

// Same record the page builds from a Scryfall card (rememberCard), minus the image.
export function cardRec(d) {
  const prices = d.prices || {};
  const usd = prices.usd != null ? Number(prices.usd) : prices.usd_foil != null ? Number(prices.usd_foil) : prices.usd_etched != null ? Number(prices.usd_etched) : null;
  const front = (d.card_faces && d.card_faces[0]) || {};
  return {
    name: d.name, mv: Number(d.cmc) || 0, usd, gc: !!d.game_changer, ci: d.color_identity || [], legal: (d.legalities || {}).commander,
    type: d.type_line || front.type_line || "", mana: d.mana_cost || (d.card_faces || []).map((f) => f.mana_cost).filter(Boolean).join(" // "),
    text: d.oracle_text || (d.card_faces || []).map((f) => f.name + ": " + (f.oracle_text || "")).join("\n"),
    rank: d.edhrec_rank, uri: d.scryfall_uri, prod: d.produced_mana || [], img: (d.image_uris || front.image_uris || {}).normal || "",
  };
}

// Splits a JSON array of objects arriving in text chunks into one object string at a time (no full parse in memory).
export function makeArraySplitter(onObject) {
  let depth = 0, inStr = false, esc = false, buf = "";
  return (chunk) => {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (depth > 0) buf += c;
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === "{") { if (depth === 0) buf = "{"; depth++; }
      else if (c === "}") { depth--; if (depth === 0) { onObject(buf); buf = ""; } }
    }
  };
}

// What to snapshot: commander sets (by EDHREC slug) and decks, from the collection, deck extras and saved builds.
export function gatherTargets(db) {
  const meta = db.kvGet("deck_meta", {}) || {};
  const decks = {};
  for (const [n, q, , loc] of db.collectionAll()) if (loc) (decks[loc] = decks[loc] || []).push([n, q]);
  const sets = new Map();     // slug -> commander names
  const deckSlugs = {};
  const addSet = (names) => { names = (names || []).filter(Boolean); if (!names.length) return null; const slug = names.map(slugify).sort().join("-"); if (!sets.has(slug)) sets.set(slug, names); return slug; };
  for (const loc of Object.keys(decks)) { const s = addSet((meta[loc] || {}).commanders); if (s) deckSlugs[loc] = s; }
  for (const b of db.buildsList()) { const st = db.buildGet(b.name); if (st && Array.isArray(st.commanders)) addSet(st.commanders.map((c) => c && c.name)); }
  return { decks, deckSlugs, sets, meta };
}

export function createSnapshotter({ db, fetchImpl = fetch, log = console.log, delayMs = EDH_DELAY_MS }) {
  const status = { running: false, step: "", done: 0, total: 0, startedAt: 0, error: "" };
  const say = (step, done, total) => { status.step = step; if (done != null) status.done = done; if (total != null) status.total = total; };

  async function edhPage(path, fresh) {
    const r = await proxyFetch(db, `https://json.edhrec.com/pages/commanders/${path}.json`, { fetchImpl, fresh });
    if (r.status !== 200) return null;
    try { const j = JSON.parse(r.body); return j && j.container ? j : null; } catch { return null; }
  }

  async function bulkCards(needed) {
    const last = db.kvGet("snap_bulk", null);
    if (last && Date.now() - last.at < BULK_MAX_AGE_MS) { const had = new Set(last.keys); if (needed.every((k) => had.has(k))) return { kept: 0, reused: true }; }
    // Scryfall's bulk type is "oracle_cards"; if that ever changes, find it in the full list.
    let uri;
    const meta = await proxyFetch(db, "https://api.scryfall.com/bulk-data/oracle_cards", { fetchImpl });
    try { uri = JSON.parse(meta.body).download_uri; } catch {}
    if (!uri) {
      const all = await proxyFetch(db, "https://api.scryfall.com/bulk-data", { fetchImpl });
      try { const d = (JSON.parse(all.body).data || []).find((x) => x.type === "oracle_cards"); uri = d && d.download_uri; } catch {}
    }
    if (!uri || !/^https:\/\/data\.scryfall\.io\//.test(uri)) throw new Error("Scryfall didn't give a bulk data link.");
    const res = await fetchImpl(uri, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10 * 60e3) });
    if (!res.ok || !res.body) throw new Error(`Scryfall bulk download failed (${res.status}).`);
    const want = new Set(needed); const out = []; let seen = 0;
    const split = makeArraySplitter((s) => {
      seen++;
      // cheap name check before parsing the whole object
      const m = s.match(/"name":"((?:[^"\\]|\\.)*)"/); if (!m) return;
      let name; try { name = JSON.parse('"' + m[1] + '"'); } catch { return; }
      const k = key(name), front = k.split(" // ")[0];
      if (!want.has(k) && !want.has(front) && !(k.includes(" // ") && k.split(" // ").some((f) => want.has(f)))) return;
      let d; try { d = JSON.parse(s); } catch { return; }
      const rec = cardRec(d); rec.at = Date.now();
      out.push([k, rec]); if (front !== k) out.push([front, rec]);
      (d.card_faces || []).forEach((f) => { const fk = key(f.name); if (fk !== k && fk !== front) out.push([fk, rec]); });
      if (seen % 5000 === 0) say(`Reading Scryfall's card list… ${seen.toLocaleString()} cards`);
    });
    const dec = new TextDecoder();
    for await (const chunk of res.body) split(dec.decode(chunk, { stream: true }));
    for (let i = 0; i < out.length; i += 500) db.cardsPut(out.slice(i, i + 500).map(([k, r]) => [k, r, r.at]));
    db.kvSet("snap_bulk", { at: Date.now(), keys: needed });
    return { kept: out.length, reused: false, scanned: seen };
  }

  async function combosFor(cards, commanders) {
    const body = JSON.stringify({ commanders: commanders.map((c) => ({ card: c, quantity: 1 })), main: cards.filter(([n]) => !commanders.includes(n)).map(([n, q]) => ({ card: n, quantity: q })) });
    const res = await fetchImpl("https://backend.commanderspellbook.com/find-my-combos", { method: "POST", headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(60e3) });
    if (!res.ok) throw new Error(`Commander Spellbook answered ${res.status}.`);
    const j = await res.json(); const r = j.results || j;
    const pick = (list, limit) => (Array.isArray(list) ? list : []).slice(0, limit).map((v) => ({
      cards: (v.uses || []).map((u) => u.card && u.card.name).filter(Boolean),
      makes: (v.produces || []).map((p) => (p.feature && p.feature.name) || p.name).filter(Boolean).slice(0, 4),
      bracket: v.bracketTag || v.bracket_tag || "",
    })).filter((v) => v.cards.length);
    const have = new Set(cards.map(([n]) => key(n)));
    const almost = pick(r.almostIncluded || r.almost_included, 60).map((v) => ({ ...v, missing: v.cards.filter((n) => !have.has(key(n))) })).filter((v) => v.missing.length === 1);
    return { included: pick(r.included, 40), almost };
  }

  async function run({ fresh = false } = {}) {
    if (status.running) return status;
    Object.assign(status, { running: true, step: "Starting…", done: 0, total: 0, startedAt: Date.now(), error: "" });
    const errors = []; const started = Date.now();
    try {
      const { decks, deckSlugs, sets } = gatherTargets(db);
      const slugs = [...sets.keys()];
      // 1. EDHREC
      const edh = {}; let i = 0;
      say("Getting EDHREC data…", 0, slugs.length);
      for (const slug of slugs) {
        say(`EDHREC: ${sets.get(slug).join(" + ")}`, i, slugs.length);
        const j = await edhPage(slug, fresh); await sleep(delayMs);
        if (!j) { errors.push(`EDHREC has no page for ${sets.get(slug).join(" + ")}.`); i++; continue; }
        const d = digestEdh(j); d.names = sets.get(slug); d.at = Date.now(); d.themeLists = {};
        for (const t of d.themes.slice(0, THEMES_PER_COMMANDER)) {
          const tj = await edhPage(`${slug}/${t.slug}`, fresh); await sleep(delayMs);
          if (tj) d.themeLists[t.slug] = digestEdh(tj).pool.map((p) => [p.n, p.syn, p.inc]);
        }
        edh[slug] = d; db.kvSet("snap_edh:" + slug, d); i++;
      }
      // 2. Commander Spellbook, per deck
      const combos = {}; const locs = Object.keys(decks).filter((l) => deckSlugs[l]); let n = 0;
      for (const loc of locs) {
        say(`Combos: ${loc}`, n, locs.length);
        try { combos[loc] = await combosFor(decks[loc], (sets.get(deckSlugs[loc]) || [])); } catch (e) { errors.push(`Combos for ${loc}: ${e.message}`); }
        n++; await sleep(500);
      }
      // 3. Scryfall bulk, trimmed to what matters
      say("Getting card details and prices from Scryfall…", 0, 0);
      const needed = new Set();
      for (const list of Object.values(decks)) for (const [n] of list) needed.add(key(n));
      for (const [n] of db.collectionAll()) needed.add(key(n));
      for (const d of Object.values(edh)) { d.pool.forEach((p) => needed.add(key(p.n))); d.names.forEach((n) => needed.add(key(n))); Object.values(d.themeLists).forEach((l) => l.forEach(([n]) => needed.add(key(n)))); }
      for (const c of Object.values(combos)) [...c.included, ...c.almost].forEach((v) => v.cards.forEach((n) => needed.add(key(n))));
      [...needed].forEach((k) => { if (BASICS.test(k)) needed.delete(k); });
      let bulk = { kept: 0 };
      try { bulk = await bulkCards([...needed]); } catch (e) { errors.push("Scryfall: " + e.message); }
      const summary = {
        at: Date.now(), took: Date.now() - started,
        commanders: Object.fromEntries(Object.entries(edh).map(([s, d]) => [s, { names: d.names, numDecks: d.numDecks, cards: d.pool.length, themes: Object.keys(d.themeLists) }])),
        missing: slugs.filter((s) => !edh[s]).map((s) => sets.get(s).join(" + ")),
        decks: Object.fromEntries(Object.entries(deckSlugs).map(([l, s]) => [l, s])),
        combos, cards: bulk.kept, cardsReused: !!bulk.reused, errors,
      };
      db.kvSet("snapshot", summary);
      // drop EDHREC entries for commanders no longer used
      const keep = new Set(Object.keys(edh));
      for (const s of db.kvGet("snap_index", []) || []) if (!keep.has(s) && !sets.has(s)) db.kvDel("snap_edh:" + s);
      db.kvSet("snap_index", [...new Set([...keep, ...slugs.filter((s) => db.kvGet("snap_edh:" + s, null))])]);
      log(`[snapshot] done in ${Math.round(summary.took / 1000)}s: ${Object.keys(edh).length} commanders, ${bulk.kept} cards, ${Object.keys(combos).length} decks${errors.length ? ", " + errors.length + " problem(s)" : ""}`);
      say("Done", slugs.length, slugs.length);
    } catch (e) {
      status.error = e.message || String(e); log(`[snapshot] failed: ${status.error}`);
    } finally { status.running = false; }
    return status;
  }

  // Everything the page needs, in one object (also what goes into the backup file).
  function data() {
    const summary = db.kvGet("snapshot", null); if (!summary) return null;
    const edh = {};
    for (const s of db.kvGet("snap_index", []) || []) { const d = db.kvGet("snap_edh:" + s, null); if (d) edh[s] = d; }
    return { ...summary, edh };
  }

  let timer = null;
  function schedule(getDays) {
    clearInterval(timer);
    const tick = () => {
      const days = Number(getDays()) || 0; if (!days || status.running) return;
      const last = db.kvGet("snapshot", null);
      if (!last || Date.now() - last.at > days * 864e5) run().catch(() => {});
    };
    timer = setInterval(tick, 3600e3); if (timer.unref) timer.unref();
    setTimeout(tick, 60e3).unref?.();
  }

  return { run, status: () => ({ ...status }), data, schedule, stop: () => clearInterval(timer) };
}
