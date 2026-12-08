// Runs the page's script against a tiny fake DOM so its deck logic can be tested without a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

// Objects made inside the vm have their own prototypes; compare plain copies.
const plain = (x) => JSON.parse(JSON.stringify(x));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadPage({ storage = {} } = {}) {
  let src = fs.readFileSync(path.join(root, "public/js/app.js"), "utf8");
  const hook = "globalThis.__T={get S(){return null},parseList,rowsToCards,parsePasted,collAddMany,owned,COLL,preconsFor,preconText,get PRE(){return PRE},parseLoose,get CMDS(){return CMDS},setSample:(f)=>{sample=f;},clearCollection,collSet,deleteLocation,moveLocation,decksList,ownedWhere,uniqueCards,commanderCandidates,deckCommanders,deckColors,deckSig,setMeta,describeDeck,suggestDeck,renameDeck,get DECKMETA(){return DECKMETA},cardRoles,deckHealth,upgradeCandidates,set SNAPV(v){SNAP=v;},deckPdf,deckPrintGroups,copyText,collText,loadMetaRemote,set CDB(v){cdb=v;cuid=v?'u1':null;},splitChanges,applyAskChanges,applySwaps,get SWAPOFF(){return SWAPOFF},deckBracket,typeGroup,askDeck,preconMatches,preconDiff,deckPrecon,get PREDATA(){return PRE},colorGroup,setLive:(v)=>{LIVE=v;},putCard:(d)=>{CARDDB[key(d.name)]=d;},get DECKERR(){return DECKERR},upOpts,applyDeckChanges,renderDeckDetail,renderDecks,set OPENDECKV(v){OPENDECK=v;},deckPlan,planPromptText,altsFor,swapOne,cardBlock,cardLink,linkNames,adParse,addDeckFromText,buildToList,candidatesNow,openCard,renderCardPop,get ALTOPEN(){return ALTOPEN}};\n";
  src = src.replace("// ================= boot =================", hook + "// ================= boot =================");
  const data = {
    cmdData: fs.readFileSync(path.join(root, "public/data/commanders.json"), "utf8"),
    preconData: fs.readFileSync(path.join(root, "public/data/precons.json"), "utf8"),
  };
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    id, value: id === "ptN" ? "500" : "", innerHTML: "", textContent: data[id] || "", hidden: false, disabled: false,
    checked: id !== "ownedOnly", style: {}, dataset: {}, className: "", classList: { add() {}, remove() {} },
    firstElementChild: { style: {} }, lastElementChild: {}, parentNode: { firstChild: {} }, nextElementSibling: null,
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, querySelectorAll() { return []; }, querySelector() { return null; },
    insertAdjacentHTML() {}, focus() {}, scrollIntoView() {},
  });
  const store = { ...storage };
  const ctx = {
    document: { getElementById: el, querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, head: { appendChild() {} }, createElement: () => el("x" + Math.random()) },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
    sessionStorage: { getItem: () => null, setItem() {} },
    location: { hash: "", protocol: "file:" },
    window: { addEventListener() {}, scrollTo() {} }, navigator: {},
    fetch: () => Promise.reject(new Error("offline")),
    requestAnimationFrame: (f) => f(), setTimeout: () => 0, clearTimeout: () => {},
    console, Math, Date, JSON, Promise, URL, TextDecoder, TextEncoder, Blob: class {}, AbortController, performance,
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { T: ctx.__T, els, store };
}
test("imports Moxfield and Archidekt lists", () => {
  const { T } = loadPage();
  const rows = T.parseList("Commander\n1 Yennett, Cryptic Sovereign\n\nDeck\n1 Sol Ring (C21) 263\n1 Fire // Ice (MH2) 290 *F*\n1x Arcane Signet (cmr) 297 [Ramp] ^Have,#37d67a^\n8 Island\nSIDEBOARD:\n1 Counterspell");
  assert.deepEqual(plain(rows.map((r) => [r.q, r.n, r.sec])), [[1, "Yennett, Cryptic Sovereign", "commander"], [1, "Sol Ring", "deck"], [1, "Fire // Ice", "deck"], [1, "Arcane Signet", "deck"], [8, "Island", "deck"], [1, "Counterspell", "sideboard"]]);
  assert.deepEqual(plain(rows[3].cats), ["Ramp"]);
});

test("reads collection spreadsheets from common apps", () => {
  const { T } = loadPage();
  const mox = T.rowsToCards([["Count", "Tradelist Count", "Name", "Edition"], ["2", "0", "Sol Ring", "C21"], ["1", "0", "Rhystic Study (PCA) 23", ""]]);
  assert.deepEqual(plain(mox.cards), [{ n: "Sol Ring", q: 2 }, { n: "Rhystic Study", q: 1 }]);
  const manabox = T.rowsToCards([["Name", "Set code", "Quantity"], ["Smothering Tithe", "RNA", "3"]]);
  assert.deepEqual(plain(manabox.cards), [{ n: "Smothering Tithe", q: 3 }]);
  assert.deepEqual(plain(T.rowsToCards([["4", "Brainstorm"], ["1", "Ponder"]]).cards), [{ n: "Brainstorm", q: 4 }, { n: "Ponder", q: 1 }]);
  assert.deepEqual(plain(T.parsePasted("2x Opt\nCounterspell\n10 Island")), [{ n: "Opt", q: 2 }, { n: "Counterspell", q: 1 }, { n: "Island", q: 10 }]);
});

test("precons and commander search data load", () => {
  const { T } = loadPage();
  assert.ok(T.PRE.d.length >= 200);
  const i = T.preconsFor(["Giada, Font of Hope"])[0];
  assert.ok(i >= 0);
  const rows = T.parseList(T.preconText(i));
  assert.equal(rows.reduce((a, r) => a + r.q, 0), 100);
  assert.ok(T.CMDS.length > 3000);
});

test("tolerant JSON parsing of AI answers", () => {
  const { T } = loadPage();
  assert.deepEqual(plain(T.parseLoose('```json\n{"a":1}\n```')), { a: 1 });
  assert.deepEqual(plain(T.parseLoose('Here you go: {"a":2} hope that helps')), { a: 2 });
  assert.throws(() => T.parseLoose("nope"));
});

test("replace and delete-all actually change the saved collection, and undo restores it", () => {
  const { T, store } = loadPage();
  T.collAddMany([{ n: "Sol Ring", q: 2 }, { n: "Island", q: 10 }], "add");
  assert.equal(T.COLL.size, 2);
  const undo = T.collAddMany([{ n: "Opt", q: 1 }], "replace");
  assert.equal(T.COLL.size, 1);
  assert.deepEqual(plain(JSON.parse(store["cforge.collection"]).map((r) => r[0])), ["Opt"]);
  undo();
  assert.equal(T.COLL.size, 2);
  T.clearCollection();
  assert.equal(T.COLL.size, 0);
  assert.equal(JSON.parse(store["cforge.collection"]).length, 0);
});

test("cards can live in named decks; owned counts every place", () => {
  const { T, store } = loadPage();
  T.collAddMany([{ n: "Sol Ring", q: 1 }, { n: "Island", q: 10 }], "add", "");
  T.collAddMany([{ n: "Sol Ring", q: 1 }, { n: "Brainstorm", q: 1 }], "add", "Vivi Storm");
  assert.equal(T.owned("Sol Ring").q, 2);
  assert.equal(T.ownedWhere(T.owned("Sol Ring")), "also in Vivi Storm");
  assert.equal(T.ownedWhere(T.owned("Brainstorm")), "in Vivi Storm");
  assert.equal(T.uniqueCards(), 3);
  assert.deepEqual(plain(T.decksList()), [{ name: "Vivi Storm", cards: 2, copies: 2 }]);
  // replacing a deck leaves the general collection alone
  T.collAddMany([{ n: "Opt", q: 1 }], "replace", "Vivi Storm");
  assert.equal(T.owned("Island").q, 10);
  assert.equal(T.owned("Brainstorm"), null);
  T.moveLocation("Vivi Storm", "");
  assert.equal(T.decksList().length, 0);
  assert.ok(T.owned("Opt"));
  const saved = JSON.parse(store["cforge.collection"]);
  assert.ok(saved.every((r) => r.length === 4));
  T.collAddMany([{ n: "Ponder", q: 1 }], "add", "Niv");
  T.deleteLocation("Niv");
  assert.equal(T.owned("Ponder"), null);
});

test("decks in the collection: commander pick, colors, write-ups that know when they're stale", async () => {
  const { T, store } = loadPage();
  T.collAddMany([{ n: "Vivi Ornitier", q: 1 }, { n: "Niv-Mizzet, Parun", q: 1 }, { n: "Brainstorm", q: 1 }, { n: "Island", q: 10 }], "add", "Izzet");
  assert.deepEqual(plain(T.commanderCandidates("Izzet")), ["Niv-Mizzet, Parun", "Vivi Ornitier"]);
  assert.deepEqual(plain(T.deckCommanders("Izzet")), []);            // two candidates: player must pick
  T.setMeta("Izzet", { commanders: ["Vivi Ornitier"] });
  assert.deepEqual(plain(T.deckCommanders("Izzet")), ["Vivi Ornitier"]);
  assert.deepEqual(plain(T.deckColors("Izzet")), ["U", "R"]);
  await new Promise((r) => setImmediate(r));   // let the page finish starting up before plugging in a fake AI
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (prompt) => prompt.includes("Suggest card swaps")
    ? { howToPlay: ["Sculpt with cantrips"], mulligan: "Keep 2 lands + cantrip", swaps: [{ add: "Ponder", cut: "Brainstorm", why: "x" }] }
    : [{ style: "Izzet spells", summary: "Casts spells and wins with Vivi.", phases: ["Early game: dig"], winCons: ["Vivi pings"] }];
  T.setSample(fake);
  await T.describeDeck("Izzet");
  const m = T.DECKMETA.Izzet;
  assert.equal(m.desc.summary, "Casts spells and wins with Vivi.");
  assert.equal(m.descSig, T.deckSig("Izzet"));
  assert.ok(JSON.parse(store["cforge.deckmeta"]).Izzet.desc);
  T.collAddMany([{ n: "Opt", q: 1 }], "add", "Izzet");
  assert.notEqual(m.descSig, T.deckSig("Izzet"), "adding a card marks the write-up out of date");
  await T.suggestDeck("Izzet");
  assert.ok(T.DECKMETA.Izzet.sugg, JSON.stringify(T.DECKERR));
  assert.equal(T.DECKMETA.Izzet.sugg.swaps[0].add, "Ponder");
  T.renameDeck("Izzet", "Vivi Storm");
  assert.ok(T.DECKMETA["Vivi Storm"].desc && !T.DECKMETA.Izzet);
  assert.equal(T.decksList()[0].name, "Vivi Storm");
});

test("sort by color groups cards by color identity", () => {
  const { T } = loadPage();
  T.putCard({ name: "Opt", ci: ["U"], type: "Instant", legal: "legal", mv: 1 });
  T.putCard({ name: "Lightning Helix", ci: ["R", "W"], type: "Instant", legal: "legal", mv: 2 });
  T.putCard({ name: "Sol Ring", ci: [], type: "Artifact", legal: "legal", mv: 1 });
  T.putCard({ name: "Command Tower", ci: [], type: "Land", legal: "legal", mv: 0 });
  assert.equal(T.colorGroup("Opt"), 1);
  assert.equal(T.colorGroup("Lightning Helix"), 5);
  assert.equal(T.colorGroup("Sol Ring"), 6);
  assert.equal(T.colorGroup("Command Tower"), 7);
  assert.equal(T.colorGroup("Island"), 7);
  assert.equal(T.colorGroup("Vivi Ornitier"), 5, "commanders get colors from the built-in list");
  assert.equal(T.colorGroup("Some Unknown Card"), 8);
});

test("ask about a deck: finds its precon and lists exactly what was cut and added", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const P = T.PREDATA; const i = 0; const d = P.d[i];
  const cmd = P.n[d[3][0]];
  const main = d[4].map((x) => (Array.isArray(x) ? [P.n[x[0]], x[1]] : [P.n[x], 1]));
  const nonBasic = main.filter(([n]) => !/^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(n));
  const cut = nonBasic.slice(0, 3).map(([n]) => n);
  const list = [{ n: cmd, q: 1 }].concat(main.filter(([n]) => !cut.includes(n)).map(([n, q]) => ({ n, q })), [{ n: "Brand New Card", q: 1 }, { n: "Another Add", q: 1 }]);
  T.collAddMany(list, "add", "My Precon");
  T.setMeta("My Precon", { commanders: [cmd] });
  assert.equal(T.deckPrecon("My Precon"), i);
  const df = T.preconDiff("My Precon", i);
  assert.deepEqual(plain(df.cut), cut.slice().sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(plain(df.added), ["Another Add", "Brand New Card"]);
  let prompt = "";
  const fake = (input, opts) => { prompt = input; const text = "You cut:\n- " + cut.join("\n- "); opts.onText({ text, delta: text }); return Promise.resolve({ text }); };
  fake.json = async () => ({});
  T.setSample(fake);
  await T.askDeck("My Precon", "What cards from the precon did we cut?");
  assert.ok(prompt.includes("CUT FROM THE PRECON") && cut.every((n) => prompt.includes(n)) && prompt.includes(d[0]));
  const asks = T.DECKMETA["My Precon"].asks;
  assert.equal(asks.length, 1);
  assert.match(asks[0].a, new RegExp(cut[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // a deck that matches no precon says so
  T.collAddMany([{ n: "Sol Ring", q: 1 }, { n: "Arcane Signet", q: 1 }], "add", "Scratch Deck");
  assert.equal(T.deckPrecon("Scratch Deck"), null);
});

test("card type view groups cards like Archidekt", async () => {
  const { T } = loadPage();
  const put = (name, type) => T.putCard({ name, type, ci: [], legal: "legal", mv: 2 });
  put("Kitchen Finks", "Creature — Ouphe"); put("Solemn Simulacrum", "Artifact Creature — Golem"); put("Fire // Ice", "Instant // Instant");
  put("Emeria's Call // Emeria, Shattered Skyclave", "Sorcery // Land"); put("Command Tower", "Land"); put("Sol Ring", "Artifact");
  put("Rhystic Study", "Enchantment"); put("Teferi, Time Raveler", "Legendary Planeswalker — Teferi"); put("Invasion of Ikoria", "Battle — Siege");
  const g = (n, c) => ["Commander", "Planeswalkers", "Battles", "Creatures", "Instants", "Sorceries", "Artifacts", "Enchantments", "Lands", "Other", "Type not known yet"][T.typeGroup(n, c)];
  assert.equal(g("Kitchen Finks", new Set(["kitchen finks"])), "Commander");
  assert.equal(g("Solemn Simulacrum"), "Creatures");
  assert.equal(g("Fire // Ice"), "Instants");
  assert.equal(g("Emeria's Call // Emeria, Shattered Skyclave"), "Sorceries");
  assert.equal(g("Command Tower"), "Lands");
  assert.equal(g("Island"), "Lands");
  assert.equal(g("Sol Ring"), "Artifacts");
  assert.equal(g("Rhystic Study"), "Enchantments");
  assert.equal(g("Teferi, Time Raveler"), "Planeswalkers");
  assert.equal(g("Invasion of Ikoria"), "Battles");
  assert.equal(g("Never Looked Up"), "Type not known yet");
});

test("deck bracket follows the official rules", async () => {
  const { T } = loadPage();
  const fill = (loc, extra) => T.collAddMany([{ n: "Island", q: 30 }].concat(extra.map((n) => ({ n, q: 1 }))), "add", loc);
  fill("Casual", ["Opt", "Counterspell"]);
  let b = T.deckBracket("Casual"); assert.equal(b.floor, 1); assert.equal(b.level, 2);
  fill("Two GC", ["Rhystic Study", "Smothering Tithe", "Opt"]);
  b = T.deckBracket("Two GC"); assert.equal(b.level, 3); assert.equal(b.gc.length, 2);
  fill("Four GC", ["Rhystic Study", "Smothering Tithe", "Cyclonic Rift", "Demonic Tutor"]);
  assert.equal(T.deckBracket("Four GC").level, 4);
  fill("Stax", ["Armageddon"]);
  assert.equal(T.deckBracket("Stax").level, 4);
  T.putCard({ name: "Time Warp", type: "Sorcery", ci: ["U"], legal: "legal", mv: 5, text: "Target player takes an extra turn after this one." });
  fill("Turns", ["Time Warp"]);
  b = T.deckBracket("Turns"); assert.equal(b.level, 2); assert.equal(b.xt.length, 1);
  T.setMeta("Casual", { combos: { sig: T.deckSig("Casual"), list: ["Opt + Counterspell"] } });
  assert.equal(T.deckBracket("Casual").level, 3);
  T.setMeta("Two GC", { desc: { bracket: 4, summary: "x" }, descSig: T.deckSig("Two GC") });
  assert.equal(T.deckBracket("Two GC").level, 4, "AI estimate can raise it");
});

test("make suggested changes right in a collection deck", async () => {
  const { T } = loadPage();
  T.collAddMany([{ n: "Opt", q: 1 }, { n: "Ponder", q: 1 }, { n: "Divination", q: 1 }, { n: "Island", q: 30 }], "add", "Spells");
  T.collAddMany([{ n: "Brainstorm", q: 2 }], "add", "");
  T.collAddMany([{ n: "Counterspell", q: 1 }], "add", "Other Deck");
  T.setMeta("Spells", { sugg: { howToPlay: [], mulligan: "", styleShift: "", swaps: [
    { add: "Brainstorm", cut: "Opt", why: "" }, { add: "Counterspell", cut: "Ponder", why: "" }, { add: "Mystic Remora", cut: "Divination", why: "" } ] }, suggSig: T.deckSig("Spells") });
  T.SWAPOFF["Spells"] = new Set([2]);
  T.applySwaps("Spells");
  const place = (loc) => Object.fromEntries([...T.COLL.values()].filter((v) => (v.loc || "") === loc).map((v) => [v.n, v.q]));
  const deck = place("Spells"), gen = place("");
  assert.equal(deck["Brainstorm"], 1); assert.equal(deck["Counterspell"], 1);
  assert.equal(deck["Opt"], undefined); assert.equal(deck["Ponder"], undefined);
  assert.equal(deck["Divination"], 1, "unticked change is skipped"); assert.equal(deck["Mystic Remora"], undefined);
  assert.equal(gen["Brainstorm"], 1, "one copy moved out of the general collection");
  assert.equal(gen["Opt"], 1); assert.equal(gen["Ponder"], 1);
  assert.equal(place("Other Deck")["Counterspell"], 1, "a card in another deck stays there (proxy)");
  const sw = T.DECKMETA["Spells"].sugg.swaps; assert.ok(sw[0].done && sw[1].done && !sw[2].done);
  assert.equal(T.DECKMETA["Spells"].suggSig, T.deckSig("Spells"), "no 'deck changed' note after making the changes");
});

test("answers that suggest changes can be made right from Ask about this deck", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const deck = ["Heliod, Sun-Crowned", "Walking Ballista", "Aluren", "Shrieking Drake", "Whitemane Lion", "Smothering Tithe", "Sol Ring"];
  T.collAddMany(deck.map((n) => ({ n, q: 1 })).concat([{ n: "Forest", q: 30 }]), "add", "Counters");
  T.collAddMany([{ n: "Armorcraft Judge", q: 1 }], "add", "");
  // the answer from the screenshot: no CHANGES line, plain lists
  const plainAnswer = `To bring your deck into a strong, fair Bracket 3 power level, cut the combos.
Cards to remove:
- Heliod, Sun-Crowned
- Walking Ballista
- Aluren
- Shrieking Drake
- Whitemane Lion
- Smothering Tithe
Cards to add (from your owned collection and precon cuts):
- Armorcraft Judge
- Arasta of the Endless Web
- Rites of Flourishing
- Octomancer
- Jolly Gerbils
- Communal Brewing
Cutting the Heliod and Walking Ballista win condition removes the two-card infinite wins.`;
  let r = T.splitChanges(plainAnswer, "Counters");
  assert.deepEqual(plain(r.changes.cut), deck.slice(0, 6));
  assert.equal(r.changes.add.length, 6);
  assert.equal(r.changes.add[0], "Armorcraft Judge");
  // tagged form wins and is hidden from the text
  r = T.splitChanges('Cut Aluren for Rites.\n- Aluren\nCHANGES: {"cut":["aluren","Not In Deck"],"add":["Rites of Flourishing","Sol Ring"]}', "Counters");
  assert.ok(!r.text.includes("CHANGES"));
  assert.deepEqual(plain(r.changes), { cut: ["Aluren"], add: ["Rites of Flourishing"] }, "unknown cuts and cards already in the deck are dropped");
  // make them, with one add unticked
  const fake = (input, opts) => { opts.onText({ text: plainAnswer, delta: plainAnswer }); return Promise.resolve({ text: plainAnswer }); };
  fake.json = async () => ({}); T.setSample(fake);
  await T.askDeck("Counters", "bring this back down to a strong B3");
  const ask = T.DECKMETA["Counters"].asks[0];
  assert.equal(ask.changes.cut.length, 6);
  T.applyAskChanges("Counters", ask.at);
  const place = (loc) => Object.fromEntries([...T.COLL.values()].filter((v) => (v.loc || "") === loc).map((v) => [v.n, v.q]));
  const d = place("Counters");
  assert.equal(d["Aluren"], undefined); assert.equal(d["Heliod, Sun-Crowned"], undefined);
  assert.equal(d["Armorcraft Judge"], 1); assert.equal(d["Octomancer"], 1); assert.equal(d["Sol Ring"], 1);
  assert.equal(place("")["Armorcraft Judge"], undefined, "owned copy moved out of the general collection");
  assert.equal(place("")["Aluren"], 1, "cut cards go back to the general collection");
  assert.ok(T.DECKMETA["Counters"].asks[0].changes.done);
  // an answer saved before this feature still gets its changes picked out
  T.setMeta("Counters", { asks: [{ q: "old", a: "Cards to remove:\n- Sol Ring\nCards to add:\n- Arcane Signet", at: 1 }] });
  T.applyAskChanges("Counters", 1);
  assert.equal(place("Counters")["Arcane Signet"], 1); assert.equal(place("Counters")["Sol Ring"], undefined);
});

test("deck prompts carry the app's own Game Changer count", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.collAddMany([{ n: "Yennett, Cryptic Sovereign", q: 1 }, { n: "Rhystic Study", q: 1 }, { n: "Vampiric Tutor", q: 1 }, { n: "Consecrated Sphinx", q: 1 }, { n: "Mystical Tutor", q: 1 }, { n: "Void Winnower", q: 1 }, { n: "Sol Ring", q: 1 }, { n: "Island", q: 30 }], "add", "Yennett");
  let prompt = "";
  const fake = (input, opts) => { prompt = input; opts.onText({ text: "ok", delta: "ok" }); return Promise.resolve({ text: "ok" }); };
  fake.json = async () => ({}); T.setSample(fake);
  await T.askDeck("Yennett", "list each game changer");
  assert.match(prompt, /Game Changers in this deck[^\n]*Consecrated Sphinx, Mystical Tutor, Rhystic Study, Vampiric Tutor \(4 total\)/);
  assert.match(prompt, /Rhystic Study \| .*GAME CHANGER|1 Rhystic Study \| GAME CHANGER/);
  assert.ok(!/Sol Ring[^\n]*GAME CHANGER/.test(prompt) && !/Void Winnower[^\n]*GAME CHANGER/.test(prompt));
  assert.match(prompt, /at least 4/);
});

test("decks loaded from Claude's storage can still be changed (it returns frozen objects)", async () => {
  const { T } = loadPage();
  const deep = (o) => { Object.values(o).forEach((v) => v && typeof v === "object" && deep(v)); return Object.freeze(o); };
  const stored = deep({ decks: { Yennett: { commanders: ["Yennett, Cryptic Sovereign"], asks: [{ q: "a", a: "b", at: 1 }] } } });
  T.CDB = { doc: () => ({ get: async () => ({ exists: true, data: () => stored }), set: async () => {} }), collection: () => ({ get: async () => ({ docs: [] }) }) };
  await T.loadMetaRemote();
  T.setMeta("Yennett", { asks: [{ q: "new", a: "c", at: 2 }].concat(T.DECKMETA.Yennett.asks) });
  T.setMeta("Other", { commanders: [] });
  assert.equal(T.DECKMETA.Yennett.asks.length, 2);
  T.DECKMETA.Yennett.asks[1].changes = null;
  T.CDB = null;
});

test("decklist PDF is grouped like the card type view", async () => {
  const { T } = loadPage();
  const put = (name, type, mana, mv) => T.putCard({ name, type, mana, mv, ci: [], legal: "legal" });
  put("Yennett, Cryptic Sovereign", "Legendary Creature — Sphinx", "{2}{W}{U}{B}", 5); put("Consecrated Sphinx", "Creature — Sphinx", "{4}{U}{U}", 6);
  put("Enigma Sphinx", "Artifact Creature — Sphinx", "{4}{W}{U}{B}", 7); put("Rhystic Study", "Enchantment", "{2}{U}", 3);
  put("Sol Ring", "Artifact", "{1}", 1); put("Brainstorm", "Instant", "{U}", 1); put("Lim-Dûl's Vault", "Instant", "{U}{B}", 2);
  put("Approach of the Second Sun", "Sorcery", "{6}{W}", 7); put("Command Tower", "Land", "", 0);
  T.collAddMany(["Yennett, Cryptic Sovereign","Consecrated Sphinx","Enigma Sphinx","Rhystic Study","Sol Ring","Brainstorm","Lim-Dûl's Vault","Approach of the Second Sun","Command Tower"].map((n) => ({ n, q: 1 })).concat([{ n: "Island", q: 12 }]), "add", "Yennett");
  T.setMeta("Yennett", { commanders: ["Yennett, Cryptic Sovereign"] });
  T.collAddMany([{ n: "Rhystic Study", q: 3 }], "add", ""); T.collAddMany([{ n: "Rhystic Study", q: 1 }], "add", "Vivi Storm");
  const g = T.deckPrintGroups("Yennett").map((x) => x.name + ":" + x.cards.map((v) => v.n).join("|"));
  assert.deepEqual(plain(g), ["Commander:Yennett, Cryptic Sovereign", "Creatures:Consecrated Sphinx|Enigma Sphinx", "Instants:Brainstorm|Lim-Dûl's Vault", "Sorceries:Approach of the Second Sun", "Artifacts:Sol Ring", "Enchantments:Rhystic Study", "Lands:Command Tower|Island"]);
  const pdf = T.deckPdf("Yennett");
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF"));
  assert.ok(/^[\x00-\x7f]*$/.test(pdf), "plain ASCII so it saves the same everywhere");
  assert.ok(pdf.includes("(Creatures \\(2\\))"));
  assert.ok(pdf.includes("(Own \\327") && pdf.includes("Binder \\3273, Vivi Storm)"), "copies owned and where they are");
  assert.match(pdf, /Lim-D\\373l's Vault/, "accented letters are encoded for the PDF font");
  require_fs().writeFileSync(process.env.PDF_OUT || "/dev/null", pdf);
  // a full deck with long names flows across columns and pages without losing cards
  const types = ["Creature — Sphinx", "Instant", "Sorcery", "Artifact", "Enchantment", "Land"];
  const big = Array.from({ length: 99 }, (_, i) => { const n = `Very Long Example Card Name Number ${i}`; put(n, types[i % 6], "{" + (i % 7) + "}{U}{U}", i % 7); return { n, q: 1 }; });
  T.collAddMany(big, "add", "Big Deck");
  const pdf2 = T.deckPdf("Big Deck");
  big.forEach((c) => assert.ok(pdf2.includes(c.n.slice(0, 20)), c.n));
  require_fs().writeFileSync((process.env.PDF_OUT || "/dev/null").replace(/\.pdf$/, "-big.pdf"), pdf2);
});
function require_fs() { return fs; }

test("upgrade engine: roles, health, data-picked candidates and checked AI picks", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, type, text, extra = {}) => T.putCard({ name, type, text, mv: 2, ci: ["U"], legal: "legal", mana: "{1}{U}", usd: 1, ...extra });
  put("Yennett, Cryptic Sovereign", "Legendary Creature — Sphinx", "Flying, menace, vigilance. Whenever Yennett attacks, reveal the top card of your library.", { ci: ["W", "U", "B"] });
  put("Arcane Signet", "Artifact", "{T}: Add one mana of any color in your commander's color identity.", { ci: [] });
  put("Counterspell", "Instant", "Counter target spell.");
  put("Brainstorm", "Instant", "Draw three cards, then put two cards from your hand on top of your library in any order.");
  put("Damnation", "Sorcery", "Destroy all creatures. They can't be regenerated.", { ci: ["B"] });
  put("Pet Card", "Creature — Bird", "Flying");
  put("Dud Card", "Creature — Bird", "Flying");
  put("Command Tower", "Land", "{T}: Add one mana of any color in your commander's color identity.", { ci: [], prod: ["W", "U", "B"] });
  put("Swords to Plowshares", "Instant", "Exile target creature. Its controller gains life equal to its power.", { ci: ["W"] });
  put("Rhystic Study", "Enchantment", "Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.", { gc: true });
  put("Smothering Tithe", "Enchantment", "Whenever an opponent draws a card, you may create a Treasure token unless that player pays {2}.", { ci: ["W"], gc: true });
  put("Expensive Card", "Artifact", "{T}: Add two mana.", { ci: [], usd: 80 });
  put("Red Card", "Instant", "Deal 3 damage to any target.", { ci: ["R"] });
  put("Armageddon", "Sorcery", "Destroy all lands.", { ci: ["W"] });
  T.collAddMany(["Yennett, Cryptic Sovereign", "Arcane Signet", "Counterspell", "Brainstorm", "Damnation", "Pet Card", "Dud Card", "Command Tower"].map((n) => ({ n, q: 1 })).concat([{ n: "Island", q: 20 }]), "add", "Yennett");
  T.collAddMany([{ n: "Swords to Plowshares", q: 1 }], "add", "");
  T.setMeta("Yennett", { commanders: ["Yennett, Cryptic Sovereign"], locked: ["Pet Card"], upOpts: { maxPrice: 10, bracket: 3 } });
  // roles from rules text
  assert.deepEqual(plain([...T.cardRoles("Arcane Signet")]), ["ramp"]);
  assert.ok(T.cardRoles("Counterspell").has("removal"));
  assert.ok(T.cardRoles("Brainstorm").has("draw"));
  assert.ok(T.cardRoles("Damnation").has("wipe"));
  assert.ok(T.cardRoles("Smothering Tithe").has("ramp"));
  assert.deepEqual(plain([...T.cardRoles("Island")]), ["land"]);
  // health
  const h = T.deckHealth("Yennett");
  assert.equal(h.counts.land, 21); assert.equal(h.counts.ramp, 1);
  assert.ok(h.notes.some((n) => n.role === "land" && n.need) && h.notes.some((n) => n.role === "ramp" && n.need));
  // snapshot data for the commander
  const pool = [["Swords to Plowshares", 40, 70], ["Rhystic Study", 30, 60], ["Smothering Tithe", 20, 50], ["Expensive Card", 50, 40], ["Red Card", 60, 90], ["Armageddon", 10, 20], ["Counterspell", 20, 55], ["Dud Card", -10, 1]];
  T.SNAPV = { at: Date.now(), edh: { "yennett-cryptic-sovereign": { numDecks: 1000, pool: pool.map(([n, syn, inc]) => ({ n, syn, inc, decks: inc * 10 })) } }, combos: {} };
  const C = T.upgradeCandidates("Yennett", T.SNAPV_ || { pool: pool.map(([n, syn, inc]) => ({ n, syn, inc })) });
  const adds = C.adds.map((c) => c.n);
  assert.ok(!adds.includes("Counterspell"), "already in the deck");
  assert.ok(!adds.includes("Red Card"), "outside the colors");
  assert.ok(!adds.includes("Expensive Card"), "over the price cap");
  assert.ok(!adds.includes("Armageddon"), "land denial isn't allowed in bracket 3");
  assert.equal(adds.filter((n) => ["Rhystic Study", "Smothering Tithe"].includes(n)).length, 2, "bracket 3 leaves room for up to 3 Game Changers");
  assert.equal(adds[0], "Swords to Plowshares", "the owned spare copy ranks first");
  const cuts = C.cuts.map((c) => c.n);
  assert.equal(cuts[0], "Dud Card"); assert.ok(!cuts.includes("Pet Card"), "locked"); assert.ok(!cuts.includes("Yennett, Cryptic Sovereign"));
  // the AI's picks are checked against the lists
  let prompt = "";
  const fake = (i, o) => Promise.resolve({ text: "" }); fake.json = async (input) => { prompt = input;
    return { summary: "Needs ramp and lands.", howToPlay: ["Attack with Yennett"], swaps: [
      { add: "Swords to Plowshares", cut: "Dud Card", role: "removal", why: "x" }, { add: "Red Card", cut: "Damnation", why: "off-color" },
      { add: "Made Up Card", cut: "Brainstorm" }, { add: "Smothering Tithe", cut: "Pet Card", why: "locked cut" }, { add: "Rhystic Study", cut: "Dud Card", why: "same cut twice" } ] }; };
  T.setSample(fake);
  await T.suggestDeck("Yennett");
  assert.match(prompt, /ADD CANDIDATES/); assert.match(prompt, /"better"/, "asks why it plays better"); assert.match(prompt, /Counter target spell/, "rules text is in the prompt");
  assert.match(prompt, /Ramp 1 \(typical 9–12\)/);
  const sg = T.DECKMETA.Yennett.sugg;
  assert.equal(sg.swaps[0].add, "Swords to Plowshares"); assert.equal(sg.swaps[0].ai.owned, "binder"); assert.equal(sg.swaps[0].ci.inc, 1);
  assert.ok(!sg.swaps.some((x) => x.add === "Red Card" || x.add === "Made Up Card"));
  assert.ok(sg.dropped.includes("Red Card") && sg.dropped.includes("Made Up Card"));
  assert.ok(!sg.swaps.some((x) => x.cut === "Pet Card"), "a locked card is never cut");
  assert.equal(sg.swaps.filter((x) => x.cut === "Dud Card").length, 1);
  assert.equal(sg.data, "snapshot");
  T.SNAPV = null;
});

// ---- the remake: bring a deck, pick bracket and budget, get better cards ----
function upgradeFixture(T) {
  const put = (name, type, text, extra = {}) => T.putCard({ name, type, text, mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", "Legendary Creature — Elf Noble", "Menace. Whenever Lathril deals combat damage to a player, create that many 1/1 green Elf Warrior creature tokens.", { ci: ["B", "G"], mv: 4 });
  put("Llanowar Elves", "Creature — Elf Druid", "{T}: Add {G}.", { mv: 1 });
  put("Weak Ramp", "Artifact", "{T}: Add {C}. Activate only if you control five or more lands.", { ci: [], mv: 3 });
  put("Elvish Mystic", "Creature — Elf Druid", "{T}: Add {G}.", { mv: 1, usd: 0.5 });
  put("Priest of Titania", "Creature — Elf Druid", "{T}: Add {G} for each Elf on the battlefield.", { mv: 2, usd: 2 });
  put("Gilded Lotus", "Artifact", "{T}: Add three mana of any one color.", { ci: [], mv: 5, usd: 40 });
  put("Beast Within", "Instant", "Destroy target permanent. Its controller creates a 3/3 green Beast creature token.", { usd: 1 });
  put("Elf Lord", "Creature — Elf", "Other Elves you control get +1/+1.", { usd: 3 });
  put("Combo Piece", "Creature — Elf", "Elf things.", { usd: 2 });
  put("Filler Bear", "Creature — Bear", "Just a bear.", { usd: 0.1 });
  const deck = ["Lathril, Blade of the Elves", "Llanowar Elves", "Weak Ramp", "Filler Bear"].map((n) => ({ n, q: 1 })).concat([{ n: "Forest", q: 20 }, { n: "Swamp", q: 15 }]);
  T.collAddMany(deck, "add", "Elves");
  T.collAddMany([{ n: "Elvish Mystic", q: 1 }], "add", "");
  T.setMeta("Elves", { commanders: ["Lathril, Blade of the Elves"] });
  const pool = [["Elvish Mystic", 20, 70], ["Priest of Titania", 50, 60], ["Gilded Lotus", 5, 20], ["Beast Within", 10, 50], ["Elf Lord", 40, 45], ["Combo Piece", 30, 55], ["Weak Ramp", -5, 2], ["Filler Bear", -20, 1], ["Llanowar Elves", 30, 80]];
  T.SNAPV = { at: Date.now(), edh: { "lathril-blade-of-the-elves": { numDecks: 5000, pool: pool.map(([n, syn, inc]) => ({ n, syn, inc, decks: inc * 10 })), themes: [{ slug: "tokens", name: "Tokens", count: 900 }], themeLists: { tokens: [["Elf Lord", 60, 70]] } } },
    combos: { Elves: { included: [], almost: [{ cards: ["Llanowar Elves", "Combo Piece"], missing: ["Combo Piece"], makes: ["Infinite mana"] }] } } };
}

test("gameplan, bracket and budget drive the suggestions; each swap says why and why it plays better", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  upgradeFixture(T);
  assert.equal(T.deckPlan("Elves").text, "", "no gameplan yet");
  T.setMeta("Elves", { plan: { text: "Go wide with elves, then swing with Lathril", theme: "tokens", themeName: "Tokens" }, upOpts: { maxPrice: 5, budget: 2, owned: "prefer" } });
  assert.match(T.planPromptText("Elves"), /Go wide with elves.*Tokens/);
  // bracket 2 blocks the card that would complete a two-card combo; the price cap blocks Gilded Lotus
  const lvl = T.deckBracket("Elves").level; assert.ok(lvl < 3);
  let C = T.upgradeCandidates("Elves", T.SNAPV_ || null);
  const edh = { pool: [["Elvish Mystic", 20, 70], ["Priest of Titania", 50, 60], ["Gilded Lotus", 5, 20], ["Combo Piece", 30, 55], ["Elf Lord", 40, 45]].map(([n, syn, inc]) => ({ n, syn, inc })) };
  C = T.upgradeCandidates("Elves", edh, { themeListData: [["Elf Lord", 60, 70]] });
  const adds = C.adds.map((a) => a.n);
  assert.ok(!adds.includes("Combo Piece"), "combo piece blocked below bracket 3");
  assert.ok(!adds.includes("Gilded Lotus"), "over the price per card");
  assert.ok(C.adds.find((a) => a.n === "Elf Lord").theme, "theme cards are marked");
  let prompt = "";
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => { prompt = p; return { summary: "Needs more mana dorks.", swaps: [
    { add: "Elvish Mystic", cut: "Weak Ramp", role: "ramp", why: "A one-mana dork.", better: "Elvish Mystic taps for mana on turn 2, Weak Ramp needs five lands." },
    { add: "Priest of Titania", cut: "Filler Bear", role: "ramp", why: "Scales with elves.", better: "Filler Bear does nothing for the plan." },
    { add: "Elf Lord", cut: "Llanowar Elves", role: "synergy", why: "Anthem.", better: "Pumps the team." } ] }; };
  T.setSample(fake);
  await T.suggestDeck("Elves");
  assert.match(prompt, /GAMEPLAN \(the player's own words\): Go wide with elves/);
  assert.match(prompt, /each added card at most \$5/); assert.match(prompt, /Total budget for all adds together: \$2/);
  assert.match(prompt, /No swap may push the deck above bracket 2/);
  const sg = T.DECKMETA.Elves.sugg;
  assert.ok(sg, JSON.stringify(T.DECKERR));
  assert.deepEqual(plain(sg.swaps.map((x) => x.add)), ["Elvish Mystic", "Priest of Titania"], "Elvish Mystic is owned ($0), Priest costs $2, Elf Lord would go over the $2 budget");
  assert.ok(sg.dropped.includes("Elf Lord"));
  assert.match(sg.swaps[0].better, /five lands/);
  T.OPENDECKV = "Elves"; T.renderDeckDetail();
  const html = els.deckDetail.innerHTML;
  assert.match(html, /Why it plays better:/);
  assert.match(html, /data-card="Elvish Mystic"/, "card names are clickable");
  assert.match(html, /\{T\}: Add \{C\}\. Activate only if you control five or more lands\./, "the replaced card's text shows without a click");
  assert.match(html, /Keep it at bracket/); assert.match(html, /Total to spend/);
  T.SNAPV = null;
});

test("better options for one card: same job, within the settings, swap in with undo", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  upgradeFixture(T);
  T.setMeta("Elves", { upOpts: { maxPrice: 10, owned: "prefer" } });
  const A = T.altsFor("Elves", "Weak Ramp");
  const names = A.list.map((a) => a.n);
  assert.ok(names.includes("Elvish Mystic") && names.includes("Priest of Titania"), names.join(","));
  assert.ok(!names.includes("Beast Within"), "removal doesn't replace ramp");
  assert.ok(!names.includes("Gilded Lotus"), "over $10");
  assert.ok(A.list.find((a) => a.n === "Elvish Mystic").why.includes("you have a spare copy"));
  assert.ok(A.list[0].why.some((w) => /same job: ramp/.test(w)));
  assert.ok(T.candidatesNow("Elves").cuts.some((c) => c.n === "Filler Bear"));
  T.OPENDECKV = "Elves"; T.ALTOPEN.Elves = "Weak Ramp"; T.renderDeckDetail();
  assert.match(els.deckDetail.innerHTML, /Better options for Weak Ramp/);
  assert.match(els.deckDetail.innerHTML, /weak spot/);
  const place = (loc) => Object.fromEntries([...T.COLL.values()].filter((v) => (v.loc || "") === loc).map((v) => [v.n, v.q]));
  T.swapOne("Elves", "Weak Ramp", "Elvish Mystic");
  assert.equal(place("Elves")["Elvish Mystic"], 1); assert.equal(place("Elves")["Weak Ramp"], undefined);
  assert.equal(place("")["Elvish Mystic"], undefined, "came out of the general collection");
  assert.equal(place("")["Weak Ramp"], 1, "cut card back in the general collection");
  T.SNAPV = null;
});

test("add a deck from a pasted list: commander found, owned copies not counted twice", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.collAddMany([{ n: "Sol Ring", q: 2 }], "add", "");
  for (const id of ["adName", "adNote", "adPreview", "adTake"]) els[id] = els[id] || { value: "", textContent: "", innerHTML: "", checked: true, focus() {} };
  els.adText.value = "Commander\n1 Yennett, Cryptic Sovereign\n\nDeck\n1 Sol Ring (C21) 263\n1 Arcane Signet\n30 Island\nSIDEBOARD:\n1 Counterspell";
  const p = T.adParse();
  assert.deepEqual(plain(p.cmds), ["Yennett, Cryptic Sovereign"]);
  assert.equal(p.list.reduce((a, v) => a + v.q, 0), 33, "sideboard left out");
  els.adName.value = "Yennett";
  els.adTake = els.adTake || { checked: true }; els.adTake.checked = true;
  T.addDeckFromText();
  assert.deepEqual(plain(T.deckCommanders("Yennett")), ["Yennett, Cryptic Sovereign"]);
  assert.equal(T.owned("Sol Ring").q, 2, "one copy moved into the deck, one still in the general collection");
  assert.equal(T.ownedWhere(T.owned("Sol Ring")), "also in Yennett");
  // no sections: a legal commander on the first line is the commander
  els.adText.value = "1 Vivi Ornitier\n1 Opt\n10 Island";
  assert.deepEqual(plain(T.adParse().cmds), ["Vivi Ornitier"]);
  // the same name twice is refused
  els.adText.value = "1 Opt"; els.adName.value = "Yennett"; T.addDeckFromText();
  assert.match(els.adNote.textContent, /already a deck/);
});

test("builds saved in the old deck builder turn into decks", () => {
  const { T } = loadPage();
  const st = { commanders: [{ name: "Yennett, Cryptic Sovereign" }], colors: ["W", "U", "B"], landTarget: 36, basics: null,
    cards: [{ n: "Sol Ring", sel: true, c: "ramp" }, { n: "Command Tower", sel: true, c: "land" }, { n: "Unpicked", sel: false, c: "draw" }] };
  const r = T.buildToList(st);
  const m = Object.fromEntries(r.list.map((v) => [v.n, v.q]));
  assert.equal(m["Yennett, Cryptic Sovereign"], 1); assert.equal(m["Sol Ring"], 1); assert.equal(m["Unpicked"], undefined);
  assert.equal((m.Plains || 0) + (m.Island || 0) + (m.Swamp || 0), 35, "basics fill to the land target");
  assert.deepEqual(plain(r.cmds), ["Yennett, Cryptic Sovereign"]);
  assert.equal(T.buildToList({ commanders: [], cards: [], basics: { Island: 5 } }).list[0].q, 5);
});

test("card names are clickable everywhere and show the card's text", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.putCard({ name: "Rhystic Study", type: "Enchantment", text: "Whenever an opponent casts a spell, you may draw a card\nunless that player pays {1}.", mv: 3, mana: "{2}{U}", ci: ["U"], legal: "legal", usd: 30 });
  T.collAddMany([{ n: "Rhystic Study", q: 1 }, { n: "Island", q: 30 }], "add", "Blue");
  const html = T.cardBlock("Rhystic Study");
  assert.match(html, /draw a card<br>unless/); assert.match(html, /Enchantment/); assert.match(html, /data-card="Rhystic Study"/); assert.match(html, /Own ×1 · in Blue/);
  assert.match(T.cardBlock("Unknown Card"), /No card text saved yet/);
  assert.match(T.linkNames("Rhystic Study draws you cards.", "Blue"), /<button type="button" class="cl" data-card="Rhystic Study">Rhystic Study<\/button> draws you cards\./);
  assert.equal(T.linkNames("<b>", "Blue"), "&lt;b&gt;", "other text is escaped");
  T.openCard("Rhystic Study");
  assert.match(els.cardPop.innerHTML, /Open on Scryfall/); assert.equal(els.cardPop.hidden, false);
});
