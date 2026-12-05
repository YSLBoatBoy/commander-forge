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
  const hook = "globalThis.__T={get S(){return S},parseList,rowsToCards,parsePasted,collAddMany,owned,COLL,spent,exportText,deckCount,mainSize,runPlaytest,get PT(){return PT},applyPlaytest,preconsFor,preconText,get PRE(){return PRE},acMatch,parseLoose,pipCount,blockReason,fitBudget,enforceBracket,get CMDS(){return CMDS},describePlans,readPlansAnswer,setSample:(f)=>{sample=f;},loadExample,saveDeck,discardDeck,clearCollection,collSet,deleteLocation,moveLocation,decksList,ownedWhere,uniqueCards,commanderCandidates,deckCommanders,deckColors,deckSig,setMeta,describeDeck,suggestDeck,renameDeck,get DECKMETA(){return DECKMETA},ownedCandidates,checkOwned,useOwned,spinDeck,refine,cardRoles,deckHealth,upgradeCandidates,suggestDeck,set SNAPV(v){SNAP=v;},deckPdf,deckPrintGroups,copyText,collText,loadMetaRemote,set CDB(v){cdb=v;cuid=v?'u1':null;},splitChanges,applyAskChanges,applySwaps,get SWAPOFF(){return SWAPOFF},openDeckInBuilder,deckBracket,typeGroup,askDeck,preconMatches,preconDiff,deckPrecon,get PREDATA(){return PRE},rulesBracket,ownedCommanders,ownedPoolFor,colorGroup,get SPIN(){return SPIN},setLive:(v)=>{LIVE=v;},putCard:(d)=>{CARDDB[key(d.name)]=d;},get DECKERR(){return DECKERR},save,buildsAll,get DIRTY(){return DIRTY},setWs,wsOf,swCompare,wsCheckup,wsFixArea,wsTrial,get SWAPOFF2(){return SWAPOFF},wsPts,wsWinTally,wsRange,wsManaCheck,wsManaFix,wsOppPower,wsStableOrder,setNoBudget,upOpts,wsTune,wsRestore,wsDraft,wsSaveGoal,wsLogGame,wsPlanCheck,wsOdds,wsDeal,wsRun,wsSimDeck,applyDeckChanges,wsPlayGame,wsReport,wsFocus,wsFix,wsPanel,wsOpps,wsOppInfo,wsAddPod,get WSOPEN(){return WSOPEN},get WSERR(){return WSERR},renderDeckDetail,set OPENDECKV(v){OPENDECK=v;}};\n";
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
    document: { getElementById: el, querySelectorAll: () => [], querySelector: () => null, head: { appendChild() {} }, createElement: () => el("x" + Math.random()) },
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

test("example deck is exactly 100 cards and exports for Archidekt", () => {
  const { T } = loadPage();
  T.loadExample();
  assert.equal(T.deckCount(), T.mainSize());
  const lines = T.exportText().split("\n");
  assert.equal(lines.reduce((a, l) => a + (parseInt(l) || 0), 0), 100);
  assert.match(lines[0], /^1x Yennett, Cryptic Sovereign \[Commander\{top\}\]$/);
});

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

test("owned cards are free toward the budget", () => {
  const { T } = loadPage();
  T.loadExample();
  const before = T.spent();
  T.collAddMany([{ n: "Rhystic Study", q: 1 }, { n: "Scroll Rack", q: 1 }], "add");
  assert.ok(T.owned("rhystic study"));
  assert.ok(T.spent() < before);
});

test("bracket 2 removes Game Changers", () => {
  const { T } = loadPage();
  T.loadExample();
  T.S.bracket = 2;
  const removed = T.enforceBracket();
  assert.ok(removed > 0);
  assert.equal(T.S.cards.filter((c) => c.sel && c.f.includes("gc")).length, 0);
});

test("playtest runs and keeps the deck at 99 after applying fixes", () => {
  const { T } = loadPage();
  T.loadExample();
  T.runPlaytest();
  assert.ok(T.PT.N > 0 && T.PT.mull >= 0 && T.PT.mull <= 1);
  T.S.landTarget = 31;
  T.runPlaytest();
  const fix = T.PT.diags.find((d) => d.id === "lands+");
  assert.ok(fix, "low land count should suggest adding lands");
  const sizeBefore = T.deckCount();
  T.applyPlaytest();
  assert.equal(T.deckCount(), sizeBefore);
});

test("precons and commander search data load", () => {
  const { T } = loadPage();
  assert.ok(T.PRE.d.length >= 200);
  const i = T.preconsFor(["Giada, Font of Hope"])[0];
  assert.ok(i >= 0);
  const rows = T.parseList(T.preconText(i));
  assert.equal(rows.reduce((a, r) => a + r.q, 0), 100);
  assert.ok(T.CMDS.length > 3000);
  assert.ok(T.acMatch("yen").some((c) => c.n === "Yennett, Cryptic Sovereign"));
});

test("tolerant JSON parsing of AI answers", () => {
  const { T } = loadPage();
  assert.deepEqual(plain(T.parseLoose('```json\n{"a":1}\n```')), { a: 1 });
  assert.deepEqual(plain(T.parseLoose('Here you go: {"a":2} hope that helps')), { a: 2 });
  assert.throws(() => T.parseLoose("nope"));
  assert.deepEqual(plain(T.pipCount("{2}{W}{U/B}{B}")), { W: 1, U: 0.5, B: 1.5, R: 0, G: 0 });
});

test("gameplan descriptions fill in whatever shape the AI answers with", async () => {
  const shapes = [
    { overview: "O", plans: [{ id: "elves", name: "Elves", pitch: "Go wide with elves." }, { id: "combo", name: "Combo", pitch: "Assemble a combo." }] },
    [{ name: "Elves", description: "Go wide with elves." }, { name: "Combo", description: "Assemble a combo." }],
    [{ overview: "O", gameplans: [{ theme: "elves", summary: "Go wide with elves." }, { theme: "combo", summary: "Assemble a combo." }] }],
    { themes: [{ id: "Tribal Elves", pitch: "Go wide with elves." }, { id: "Infinite combo", pitch: "Assemble a combo." }] },
  ];
  for (const ans of shapes) {
    const { T } = loadPage();
    T.S.commanders = [{ name: "Lathril, Blade of the Elves", text: "Menace" }];
    T.S.gameplans = [{ id: "elves", name: "Elves", decks: 494 }, { id: "combo", name: "Combo", decks: 338 }];
    const fake = () => Promise.resolve({ text: "" });
    fake.json = async () => ans;
    T.setSample(fake);
    await T.describePlans();
    assert.deepEqual(plain(T.S.gameplans.map((g) => g.pitch)), ["Go wide with elves.", "Assemble a combo."], JSON.stringify(ans));
  }
});

test("a useless AI answer is reported instead of failing silently", async () => {
  const { T } = loadPage();
  T.S.commanders = [{ name: "X", text: "" }];
  T.S.gameplans = [{ id: "elves", name: "Elves" }];
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async () => ({ hello: "world" });
  T.setSample(fake);
  await assert.rejects(T.describePlans(), (e) => e.code === "no_plans");
  assert.equal(T.S.plansFailed, true);
});

test("every visit starts with an empty deck; save keeps it, discard clears it", async () => {
  const first = loadPage({ storage: { "cforge.current": JSON.stringify({ cards: [{ n: "Old card" }], commanders: [{ name: "Old" }] }) } });
  assert.equal(first.T.S.cards.length, 0);
  assert.equal(first.T.S.commanders.length, 0);
  assert.equal(first.store["cforge.current"], undefined);
  assert.equal(first.T.deckCount(), 0);

  const { T, els, store } = loadPage();
  T.loadExample();
  T.S.example = false;
  T.save();
  assert.equal(T.DIRTY, true);
  els.deckName.value = "My Yennett";
  await T.saveDeck();
  assert.equal(T.DIRTY, false);
  assert.ok(JSON.parse(store["cforge.builds"])["My Yennett"].state.cards.length > 50);
  T.save();
  assert.equal(T.DIRTY, true);
  T.discardDeck();                       // first click only asks for confirmation
  assert.equal(T.S.cards.length > 0, true);
  els.discardDeck.dataset.confirm = "1";
  T.discardDeck();
  assert.equal(T.S.cards.length, 0);
  assert.equal(T.DIRTY, false);
  assert.ok(JSON.parse(store["cforge.builds"])["My Yennett"], "saved deck survives a discard");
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
  fake.json = async (prompt) => prompt.includes("coach")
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

test("cards you own: finds owned cards that fit, rates them, and swaps one in", async () => {
  const { T } = loadPage();
  T.loadExample(); T.S.example = false;
  await new Promise((r) => setImmediate(r));
  T.S.edh = { pool: [{ n: "Mystic Remora", inc: 40, syn: 25 }, { n: "Sol Ring", inc: 90, syn: 0 }], themes: [] };
  T.collAddMany([{ n: "Mystic Remora", q: 1 }, { n: "Sol Ring", q: 1 }, { n: "Grizzly Bears", q: 2 }], "add", "");
  const cand = T.ownedCandidates().map((x) => x.n);
  assert.ok(cand.includes("Mystic Remora"));
  assert.ok(!cand.includes("Sol Ring"), "cards already in the deck aren't suggested");
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async () => ({ cards: [{ n: "Mystic Remora", verdict: "use", why: "Cheap early draw.", replace: "Night's Whisper", c: "draw" }, { n: "Grizzly Bears", verdict: "skip", why: "Off plan." }] });
  T.setSample(fake);
  await T.checkOwned();
  const items = T.S.ownCheck.items;
  assert.equal(items.find((x) => x.n === "Mystic Remora").verdict, "use");
  assert.ok(!items.some((x) => x.n === "Grizzly Bears"), "cards the AI couldn't safely judge (no color data) aren't sent or kept");
  const before = T.deckCount();
  T.useOwned("Mystic Remora", "Night's Whisper");
  assert.ok(T.S.cards.find((c) => c.n === "Mystic Remora").sel);
  assert.ok(!T.S.cards.find((c) => c.n === "Night's Whisper").sel);
  assert.equal(T.deckCount(), before);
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

test("surprise me: spins one of your commanders and drafts only owned cards", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.setLive(true);
  T.putCard({ name: "Vivi Ornitier", ci: ["U", "R"], type: "Legendary Creature — Wizard", legal: "legal", mv: 2, mana: "{U}{R}", text: "Vivi text" });
  const owned = [{ n: "Vivi Ornitier", q: 1 }];
  for (let i = 0; i < 60; i++) { const n = "Spell " + i; owned.push({ n, q: 1 }); T.putCard({ name: n, ci: ["U"], type: "Instant", legal: "legal", mv: 2, usd: 1 }); }
  owned.push({ n: "Off Color", q: 1 }); T.putCard({ name: "Off Color", ci: ["G"], type: "Instant", legal: "legal", mv: 1 });
  owned.push({ n: "Spare Owned", q: 1 }); T.putCard({ name: "Spare Owned", ci: ["R"], type: "Sorcery", legal: "legal", mv: 3, usd: 2 });
  T.collAddMany(owned, "add", "");
  assert.deepEqual(plain(T.ownedCommanders()), ["Vivi Ornitier"]);
  assert.ok(!T.ownedPoolFor(["U", "R"], ["Vivi Ornitier"]).some((x) => x.n === "Off Color"));
  let prompt = "";
  const fake = (input, opts) => {
    prompt = input;
    const lines = ['{"t":"plan","name":"Blue Tide","summary":"S","steps":["Early game: a"],"lands":36,"weights":{"U":0.7,"R":0.3},"bracket":2,"bracketWhy":"No Game Changers."}'];
    for (let i = 0; i < 60; i++) lines.push(JSON.stringify({ t: "card", n: "Spell " + i, c: "engine", s: 6, w: "why" }));
    lines.push('{"t":"card","n":"Not Owned Card","c":"payoff","s":9,"w":"x"}', '{"t":"card","n":"Off Color","c":"payoff","s":9,"w":"x"}', '{"t":"basic","n":"Island","q":25}', '{"t":"basic","n":"Mountain","q":11}', '{"t":"basic","n":"Forest","q":5}');
    const text = lines.join("\n");
    opts.onText({ text, delta: text });
    return Promise.resolve({ text });
  };
  fake.json = async () => ({});
  T.setSample(fake);
  await T.spinDeck();
  assert.equal(T.SPIN.msg, "", T.SPIN.msg);
  assert.equal(T.S.commanders[0].name, "Vivi Ornitier");
  assert.ok(prompt.includes("Spell 0") && !prompt.includes("Off Color"));
  const names = T.S.cards.filter((c) => c.sel).map((c) => c.n);
  assert.ok(!names.includes("Not Owned Card") && !names.includes("Off Color"), "only owned, on-color cards");
  assert.equal(T.deckCount(), 99);
  assert.ok(!("Forest" in T.S.basics), "no off-color basics");
  assert.equal(T.S.spin.bracket, 2);
  assert.equal(T.S.gameplans[0].name, "Blue Tide");
  // "Anything you'd like to see added?" stays owned-only for a surprise deck
  let rprompt = "";
  fake.json = async (input) => { rprompt = input; return { reply: "ok", add: [{ n: "Spare Owned", c: "payoff" }, { n: "Sol Ring", c: "ramp" }, { n: "Spell 3", c: "draw" }], cut: [{ n: "Spell 5" }] }; };
  els.refineText = { value: "add more ramp", focus() {} };
  await T.refine();
  assert.ok(rprompt.includes("Spare Owned") && !rprompt.includes("Off Color") && !rprompt.includes("BUDGET"), "prompt lists only unused owned cards");
  assert.deepEqual(plain(T.S.refine.add.map((a) => a.n)), ["Spare Owned"]);
  assert.match(T.S.refine.note, /Sol Ring/);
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

test("saving a deck opened from My collection updates that deck", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const cards = ["Sol Ring", "Arcane Signet", "Counterspell", "Opt", "Brainstorm", "Ponder", "Preordain", "Swan Song"];
  T.collAddMany([{ n: "Talrand, Sky Summoner", q: 1 }, { n: "Island", q: 30 }].concat(cards.map((n) => ({ n, q: 1 }))), "add", "Talrand Spells");
  T.setMeta("Talrand Spells", { commanders: ["Talrand, Sky Summoner"] });
  await T.openDeckInBuilder("Talrand Spells");
  assert.equal(T.S.fromDeck, "Talrand Spells");
  // unchanged save keeps the same list
  await T.saveDeck();
  const list = () => Object.fromEntries([...T.COLL.values()].filter((v) => v.loc === "Talrand Spells").map((v) => [v.n, v.q]));
  assert.equal(list()["Island"], 30);
  assert.equal(list()["Opt"], 1);
  // cut one card, add one, save
  T.S.cards.find((c) => c.n === "Opt").sel = false;
  T.S.cards.push({ id: "x1", n: "Mystic Sanctuary", c: "land", sel: true, f: [] });
  T.save(); await T.saveDeck();
  const after = list();
  assert.equal(after["Opt"], undefined, "cut card removed from the collection deck");
  assert.equal(after["Mystic Sanctuary"], 1, "added card is in the collection deck");
  assert.equal(after["Talrand, Sky Summoner"], 1);
  assert.equal(T.DIRTY, false);
  assert.ok(T.buildsAll()["Talrand Spells"], "a copy is also in Saved builds");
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
  assert.match(prompt, /ADD CANDIDATES/); assert.match(prompt, /Counter target spell/, "rules text is in the prompt");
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

test("workshop: plan, real games, odds, simulated pods, report and targeted fixes", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, type, text, extra = {}) => T.putCard({ name, type, text, mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", "Legendary Creature — Elf Noble", "Menace. Whenever Lathril deals combat damage to a player, create that many 1/1 Elf Warrior tokens.", { ci: ["B", "G"], mv: 4 });
  put("Llanowar Elves", "Creature — Elf Druid", "{T}: Add {G}.", { mv: 1 });
  put("Elvish Archdruid", "Creature — Elf Druid", "{T}: Add {G} for each Elf you control.", { mv: 3 });
  put("Beast Within", "Instant", "Destroy target permanent. Its controller creates a 3/3 Beast.", { mv: 3 });
  put("Harmonize", "Sorcery", "Draw three cards.", { mv: 4 });
  put("Craterhoof Behemoth", "Creature — Beast", "Haste. When it enters, creatures you control gain trample and get +X/+X.", { mv: 8 });
  put("Dud Card", "Creature — Bird", "Flying", { mv: 6 });
  put("Elvish Visionary", "Creature — Elf", "When it enters, draw a card.", { mv: 2 });
  const fillers = Array.from({ length: 50 }, (_, i) => ({ n: "Elf Filler " + i, q: 1 }));
  fillers.forEach((f) => put(f.n, "Creature — Elf", "Elf things.", { mv: 2 + (fillers.indexOf(f) % 3) }));
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Llanowar Elves", q: 1 }, { n: "Elvish Archdruid", q: 1 }, { n: "Beast Within", q: 1 }, { n: "Harmonize", q: 1 }, { n: "Craterhoof Behemoth", q: 1 }, { n: "Dud Card", q: 1 }, { n: "Elvish Visionary", q: 1 }, { n: "Forest", q: 37 }].concat(fillers), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  T.collAddMany([{ n: "Opt", q: 1 }, { n: "Island", q: 60 }], "add", "Friend Deck");

  // 1. the plan
  const D = T.wsDraft("Lathril"); D.goal = { text: "Go wide with elves, win with Craterhoof", short: "I run out of cards by turn 6", winTurn: "7", bracket: "3" };
  T.wsSaveGoal("Lathril");
  assert.equal(T.wsOf("Lathril").goal.text, "Go wide with elves, win with Craterhoof"); assert.equal(T.wsOf("Lathril").goal.winTurn, 7);
  // default opponents follow the table's bracket
  assert.deepEqual(plain(T.wsOpps("Lathril")), ["a:aristocrats", "a:control", "a:midrange"]);
  assert.equal(T.wsOppInfo("d:Friend Deck").cards.join(), "Opt", "your own decks can be opponents (basics left out)");
  const pre = T.wsOppInfo("c:" + T.PREDATA.d[0][0] + "|" + T.PREDATA.d[0][1]); assert.ok(pre && pre.cards.length > 20, "precons can be opponents");
  D.pod = { name: "Mike's goblins", list: "Commander\n1 Krenko, Mob Boss\nDeck\n1 Goblin Matron\n1 Skirk Prospector" };
  T.wsAddPod("Lathril");
  const pod = T.DECKMETA.__pod.decks[0]; assert.equal(pod.cmd, "Krenko, Mob Boss", "commander read from the pasted list"); assert.deepEqual(plain(pod.cards), ["Goblin Matron", "Skirk Prospector"]);
  assert.ok(!T.decksList().some((d) => d.name === "__pod"), "the playgroup isn't shown as a deck");

  // 2. real games
  D.j = { place: "3", turn: "9", tags: new Set(["ran_out_of_cards", "wiped"]), notes: "Got wiped turn 6" };
  T.wsLogGame("Lathril");
  assert.equal(T.wsOf("Lathril").games.length, 1); assert.deepEqual(plain(T.wsOf("Lathril").games[0].tags), ["ran_out_of_cards", "wiped"]);

  // 3. plan check: names are matched to the deck, made-up ones dropped
  let prompts = [];
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => { prompts.push(p);
    if (/Judge how well the list serves/.test(p)) return { fit: 6, verdict: "Solid elf shell, light on draw.", core: ["Elvish Archdruid", "Llanowar Elves", "Not A Card"], wincons: ["craterhoof behemoth"], offPlan: [{ n: "Dud Card", why: "not an elf" }], missing: ["More draw"], pilot: ["Go wide before the hoof"] };
    return { turns: [{ t: 1, me: "Forest, Llanowar Elves", opps: "Teysa player plays a land" }], result: "loss", place: 3, endTurn: 9, winner: "Teysa drained out", fellShort: [{ tag: "ran_out_of_cards", turn: 6, what: "Hand empty after Harmonize" }, { tag: "made_up", turn: 2 }], keyMoment: "Wipe on 6", lesson: "More draw", mvp: ["Elvish Archdruid"], dead: ["Dud Card", "Fake"] }; };
  T.setSample(fake);
  await T.wsPlanCheck("Lathril");
  const plan = T.wsOf("Lathril").plan;
  assert.deepEqual(plain(plan.core), ["Elvish Archdruid", "Llanowar Elves"]); assert.deepEqual(plain(plan.wincons), ["Craterhoof Behemoth"]);
  assert.match(prompts[0], /Go wide with elves/);

  // 4. odds come from the app's own shuffles
  const o = T.wsOdds("Lathril", 400);
  assert.ok(o.keep7 > 0.5 && o.keep7 <= 1); assert.equal(o.cmv, 4); assert.ok(o.coreBy5 > 0 && o.winBy >= 0); assert.equal(o.counts.core, 2);
  const deal = T.wsDeal("Lathril"); assert.equal(deal.hand.length + deal.bottomed.length, 7); assert.equal(deal.lib.length, 45);

  // 5. simulated games: the draw order is fixed by the app and passed to the AI
  prompts = [];
  await T.wsRun("Lathril", 2);
  assert.equal(prompts.length, 2); assert.match(prompts[0], /Library from the top, in order: 1\. /); assert.match(prompts[0], /I run out of cards by turn 6/); assert.match(prompts[0], /Teysa Karlov/);
  const run = T.wsOf("Lathril").runs[0];
  assert.equal(run.games.length, 2); assert.equal(run.games[0].place, 3);
  assert.deepEqual(plain(run.games[0].fellShort.map((f) => f.tag)), ["ran_out_of_cards"], "unknown tags dropped");
  assert.deepEqual(plain(run.games[0].dead), ["Dud Card"]);

  // 6. report merges sims and real games; fixes aim at them
  const R = T.wsReport("Lathril");
  assert.equal(R.ranked[0].tag, "ran_out_of_cards"); assert.equal(R.ranked[0].sim, 2); assert.equal(R.ranked[0].real, 1);
  assert.deepEqual(plain(R.dead), [["Dud Card", 2]]);
  const F = T.wsFocus("Lathril"); assert.ok(F.roles.includes("draw")); assert.ok(F.cuts.includes("Dud Card"));
  prompts = [];
  fake.json = async (p) => { prompts.push(p); return { summary: "More draw.", howToPlay: ["x"], swaps: [{ add: "Harmonize", cut: "Dud Card", why: "draw" }] }; };
  await T.wsFix("Lathril");
  assert.match(prompts[0], /WORKSHOP FINDINGS/); assert.match(prompts[0], /In the player's own words/); assert.match(prompts[0], /PLAYER'S PLAN FOR THIS DECK/); assert.match(prompts[0], /Ran out of cards/);
  assert.equal(T.DECKMETA.Lathril.sugg.focus, true);

  // the panel renders every step
  T.OPENDECKV = "Lathril"; T.WSOPEN.Lathril = true; T.renderDeckDetail();
  const html = els.deckDetail.innerHTML;
  assert.ok(html.indexOf("Claude plays it") < html.indexOf("Does every card serve"), "simulation comes before the plan check");
  assert.ok(!html.includes("Log this game"), "no real-games log");
  ["Where it falls short, and the plan", "Claude plays it against three opponents", "Where it falls flat, and the fix", "Does every card serve the plan?", "Odds from 3,000 shuffles", "Your progress", "Mike&#39;s goblins"].forEach((t) => assert.ok(html.includes(t) || html.includes(t.replace("'", "&#39;")), t));
});

test("suggested swap: compare card text side by side", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.putCard({ name: "Rhystic Study", type: "Enchantment", text: "Whenever an opponent casts a spell, you may draw a card\nunless that player pays {1}.", mv: 3, mana: "{2}{U}", ci: ["U"], legal: "legal", usd: 30 });
  const html = T.swCompare({ add: "Rhystic Study", cut: "Unknown Card" });
  assert.match(html, /Rhystic Study/); assert.match(html, /draw a card<br>unless/); assert.match(html, /Enchantment/);
  assert.match(html, /Unknown Card/); assert.match(html, /No card text saved yet/);
});

test("workshop: tune until it wins plays rounds, makes swaps, lists them and can undo", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, type, text, extra = {}) => T.putCard({ name, type, text, mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", "Legendary Creature — Elf Noble", "Menace.", { ci: ["B", "G"], mv: 4 });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i);
  fillers.forEach((n) => put(n, "Creature — Elf", "Elf things."));
  ["Harmonize", "Rishkar's Expertise", "Return of the Wildspeaker"].forEach((n) => put(n, "Sorcery", "Draw cards.", { mv: 4 }));
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 39 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  T.SNAPV = { at: Date.now(), edh: { "lathril-blade-of-the-elves": { numDecks: 1000, pool: [["Harmonize", 30, 50], ["Rishkar's Expertise", 40, 60], ["Return of the Wildspeaker", 35, 55], ...fillers.map((n, i) => [n, i % 7, 5 + (i % 9)])].map(([n, syn, inc]) => ({ n, syn, inc, decks: inc * 10 })) } }, combos: {} };
  let game = 0, suggPrompts = 0;
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => {
    if (/simulating one 4-player/.test(p)) { game++; const won = game > 4; // round 1 (4 games) all lost, round 2 all won
      return { turns: [{ t: 1, me: "x", opps: "y" }], result: won ? "win" : "loss", place: won ? 1 : 3, endTurn: 9, winner: won ? "Lathril" : "Teysa", fellShort: won ? [] : [{ tag: "ran_out_of_cards", turn: 6, what: "empty hand" }], keyMoment: "k", lesson: "l", mvp: [], dead: won ? [] : ["Elf Filler 0", "Elf Filler 1"] }; }
    suggPrompts++; assert.match(p, /WORKSHOP FINDINGS/);
    return { summary: "More draw.", howToPlay: ["x"], swaps: [{ add: "Harmonize", cut: "Elf Filler 0", why: "draw" }, { add: "Rishkar's Expertise", cut: "Elf Filler 1", why: "draw" }, { add: "Return of the Wildspeaker", cut: "Elf Filler 2", why: "draw" }] };
  };
  T.setSample(fake);
  await T.wsTune("Lathril", { target: 0.4, per: 4, max: 5, swaps: 2 });
  const t = T.wsOf("Lathril").tune;
  assert.equal(t.status, "reached"); assert.equal(t.rounds.length, 3, "round 1, round 2, then a double-check"); assert.equal(t.rounds[2].confirm, true); assert.equal(t.rounds[2].combined, 1); assert.equal(suggPrompts, 1);
  assert.equal(t.rounds[0].wins, 0); assert.equal(t.rounds[1].wins, 4);
  assert.deepEqual(plain(t.rounds[0].changes.map((c) => c.add + ">" + c.cut)), ["Harmonize>Elf Filler 0", "Rishkar's Expertise>Elf Filler 1"], "only the chosen number of swaps");
  const names = T.decksList().length && plain([...T.COLL.values()].filter((v) => v.loc === "Lathril").map((v) => v.n));
  assert.ok(names.includes("Harmonize") && !names.includes("Elf Filler 0"));
  assert.ok([...T.COLL.values()].some((v) => !v.loc && v.n === "Elf Filler 0"), "cut cards go back to the general collection");
  assert.equal(T.wsOf("Lathril").runs.length, 3, "each round shows up in progress");
  assert.equal(t.rounds[0].games[0].turns, undefined, "tuning record keeps short games");
  T.OPENDECKV = "Lathril"; T.WSOPEN.Lathril = true; T.renderDeckDetail();
  const html = els.deckDetail.innerHTML;
  assert.ok(html.includes("Target reached") && html.includes("Every change Claude tried (2; 2 kept)") && html.includes("Undo all changes"));
  T.wsRestore("Lathril", t.start, "before");
  const after = plain([...T.COLL.values()].filter((v) => v.loc === "Lathril").map((v) => v.n));
  assert.ok(after.includes("Elf Filler 0") && !after.includes("Harmonize"), "undo all puts the deck back");
  T.SNAPV = null;
});

test("no budget, stay at this bracket: any price, no owned bias, bracket pinned, no combo-completing adds below 3", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, extra = {}) => T.putCard({ name, type: "Creature — Elf", text: "Elf things.", mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", { ci: ["B", "G"], mv: 4, type: "Legendary Creature — Elf" });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i); fillers.forEach((n) => put(n));
  put("Pricey Bomb", { usd: 80 }); put("Owned Meh", { usd: 1 }); put("Combo Piece", { usd: 2 });
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 39 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.collAddMany([{ n: "Owned Meh", q: 1 }], "add", "");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"], upOpts: { maxPrice: 5, owned: "prefer" } });
  const pool = { pool: [{ n: "Pricey Bomb", inc: 40, syn: 30 }, { n: "Owned Meh", inc: 38, syn: 30 }, { n: "Combo Piece", inc: 60, syn: 50 }] };
  T.SNAPV = { at: Date.now(), edh: {}, combos: { Lathril: { included: [], almost: [{ cards: ["Elf Filler 3", "Combo Piece"], missing: ["Combo Piece"], makes: ["Infinite mana"] }] } } };
  let C = T.upgradeCandidates("Lathril", pool);
  assert.ok(!C.adds.some((a) => a.n === "Pricey Bomb"), "budget cap applies before");
  const lvl = T.deckBracket("Lathril").level; assert.ok(lvl < 3);
  T.setNoBudget("Lathril", true);
  const o = T.upOpts("Lathril"); assert.equal(o.nobudget, true); assert.equal(o.maxPrice, 0); assert.equal(o.owned, "any"); assert.equal(o.bracket, lvl, "bracket pinned to today's level");
  C = T.upgradeCandidates("Lathril", pool);
  assert.deepEqual(plain(C.adds.map((a) => a.n)), ["Pricey Bomb", "Owned Meh"], "pricey card allowed, owned card gets no bonus, combo piece blocked below bracket 3");
  T.OPENDECKV = "Lathril"; T.WSOPEN.Lathril = true; T.renderDeckDetail();
  assert.match(els.deckDetail.innerHTML, /No budget, stay at bracket \d/);
  let prompt = ""; const fake = () => Promise.resolve({ text: "" }); fake.json = async (p) => { prompt = p; return { summary: "s", howToPlay: [], swaps: [] }; }; T.setSample(fake);
  await T.suggestDeck("Lathril"); assert.match(prompt, /BUDGET: none/);
  T.setNoBudget("Lathril", false); assert.equal(T.upOpts("Lathril").owned, "prefer"); assert.equal(T.upOpts("Lathril").bracket, 0);
  T.SNAPV = null;
});

test("playgroup deck: quantities count, commander taken from the first line, full list goes to the game", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.CMDS.push({ n: "Ureni of the Unwritten", ci: ["G", "U", "R"] });
  const D = T.wsDraft("X"); D.pod = { name: "Ureni dragons", list: `1 Ureni of the Unwritten (TDC) 9
1 Aerith's Curaga Magic (SLD) 1872 *F*
1 Aggravated Assault (SLD) 2691
1 An Offer You Can't Refuse (SNC) 464
1 Ancient Bronze Dragon (SLD) 2487
1 Ancient Silver Dragon (CLB) 56
1 Ancient Tomb (EOS) 1
1 Astral Dragon (CLB) 613
1 Atarka, World Render (TDC) 281
1 Atsushi, the Blazing Sky (NEO) 134
1 Balefire Dragon (CMM) 207
1 Birds of Paradise (PLST) CN2-176
1 Blasphemous Act (PIP) 188
1 Bloomvine Regent / Claim Territory (TDM) 381
1 Cinder Glade (EOC) 154
1 Circuitous Route (ZNC) 62
1 Command Tower (FDC) 3 *F*
1 Deceptive Frostkite (TDC) 59
1 Delighted Halfling (HOC) 25
1 Dragon of Mount Gulg (FCA) 12
1 Dragon Tempest (GN3) 74
1 Dragonback Assault (TDM) 355
1 Encroaching Dragonstorm (TDM) 424
1 Essence Flux (JMP) 151
1 Exotic Orchard (C20) 273
1 Fanatic of Rhonas (MH3) 458
5 Forest (J25) 93
1 Goldspan Dragon (KHM) 139
1 Greater Good (SLD) 1693
1 Haven of the Spirit Dragon (SCD) 304
1 Hellkite Tyrant (FIC) 295
1 Herd Heirloom (TDM) 144
1 Hexing Squelcher (ECL) 317
1 Hide on the Ceiling (SPM) 249
1 Hinterland Harbor (DRC) 160
5 Island (J25) 84
1 Karplusan Forest (PLST) M3C-351
1 Ketria Triome (IKO) 310
1 Klauth, Unrivaled Ancient (PLST) AFC-50
1 Lathliss, Dragon Queen (J25) 74
1 Maelstrom of the Spirit Dragon (PTDM) 260p
1 Mana Drain (CMR) 80
1 Marang River Regent / Coil and Catch (TDM) 51
1 Migration Path (TDC) 262
1 Miirym, Sentinel Wyrm (CLB) 284
1 Misty Rainforest (ZEN) 220
5 Mountain (J25) 91
1 Nature's Lore (SLD) 867 *F*
1 Newfound Adventure (FCA) 45
1 Old Gnawbone (AFR) 296
1 Paths of the Dead (LTC) 362
1 Planar Engineering (SOS) 158
1 Raise the Palisade (LTC) 23
1 Rampant Growth (FIC) 313
1 Reality Shift (ECC) 68
1 Rhythm of the Wild (SLD) 1740
1 Roaming Throne (LCI) 344
1 Rootbound Crag (DRC) 168
1 Sakura-Tribe Elder (SCD) 208
1 Sarkhan, Soul Aflame (TDC) 301
1 Savage Ventmaw (SCD) 240
1 Scalding Tarn (MH2) 254
1 Scion of Draco (MH2) 234
1 Scourge of Valkas (SLD) 1490★ *F*
1 Scroll Rack (CMR) 337
1 Shared Roots (SOA) 58
1 Shivan Reef (DRC) 170
1 Skyshroud Claim (EOC) 107
1 Smaug the Magnificent (HOB) 110
1 Smuggler's Surprise (POTJ) 180p *F*
1 Sol Ring (MSC) 212
1 Steel Hellkite (BRC) 163
1 Stomping Ground (EOE) 283
1 Sulfur Falls (DRC) 173
1 Teferi's Time Twist (WAR) 72
1 Temur Ascendancy (TDC) 305
1 Terror of the Peaks (OTJ) 149
1 Thornspire Verge (DSK) 333
1 Three Visits (FIC) 315
1 Training Center (CMM) 665
1 Training Compound (MSH) 384
1 Twinflame Tyrant (FDN) 469
1 Utvara Hellkite (RVR) 342
1 Valley Farmstead (SLD) 2813
1 Vastwood Surge (ZNR) 217
1 Wild Rose Rebellion (FCA) 4
1 Wooded Foothills (KTK) 249
1 Yavimaya Coast (C20) 322` };
  T.wsAddPod("X");
  const p = T.DECKMETA.__pod.decks[0];
  assert.equal(p.count, 100, "5 Forest counts as 5");
  assert.equal(p.cmd, "Ureni of the Unwritten");
  assert.ok(!p.cards.includes("Ureni of the Unwritten"));
  assert.ok(p.cards.includes("Bloomvine Regent // Claim Territory"), "split names use //");
  const info = T.wsOppInfo("p:" + p.id);
  assert.equal(info.count, 100); assert.ok(!info.cards.includes("Forest"), "basics left out of the card list"); assert.equal(info.cards.length, 84);
});

test("tune: a lackluster gameplan gets changed to a stronger theme, swaps follow it, undo restores the plan", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, extra = {}) => T.putCard({ name, type: "Creature — Elf", text: "Elf things.", mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", { ci: ["B", "G"], mv: 4, type: "Legendary Creature — Elf" });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i); fillers.forEach((n) => put(n));
  ["Theme Card A", "Theme Card B", "Generic Good"].forEach((n) => put(n));
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 39 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  T.setWs("Lathril", { goal: { text: "Mill everyone with elves", winTurn: 12 } });
  const snap = { at: Date.now(), combos: {}, edh: { "lathril-blade-of-the-elves": { numDecks: 1000, themes: [{ name: "Tokens", slug: "tokens", count: 900 }], themeLists: { tokens: [["Theme Card A", 40, 50], ["Theme Card B", 35, 45]] }, pool: [{ n: "Generic Good", inc: 30, syn: 5 }].concat(fillers.map((n, i) => ({ n, inc: 5 + (i % 9), syn: i % 7 }))) } } };
  T.SNAPV = snap;
  const C = T.upgradeCandidates("Lathril", snap.edh["lathril-blade-of-the-elves"], { theme: "tokens" });
  assert.deepEqual(plain(C.adds.slice(0, 2).map((a) => a.n)).sort(), ["Theme Card A", "Theme Card B"], "theme cards join the pool and rank first");
  let game = 0, suggPrompt = "", replans = 0;
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => {
    if (/simulating one 4-player/.test(p)) { game++; const won = game > 2; return { turns: [], result: won ? "win" : "loss", place: won ? 1 : 4, endTurn: 9, winner: "x", fellShort: won ? [] : [{ tag: "too_slow", turn: 8, what: "mill too slow" }], keyMoment: "k", lesson: "Milling is too slow here", mvp: [], dead: [] }; }
    if (/Decide whether the GAMEPLAN itself is the problem/.test(p)) { replans++; assert.match(p, /Tokens \[tokens\]/); return { change: true, why: "Mill is too slow at this table.", plan: "Go wide with elf tokens and swing with Lathril.", theme: "tokens", winTurn: 8 }; }
    suggPrompt = p; return { summary: "s", howToPlay: [], swaps: [{ add: "Theme Card A", cut: "Elf Filler 0", why: "tokens" }, { add: "Theme Card B", cut: "Elf Filler 1", why: "tokens" }] };
  };
  T.setSample(fake);
  await T.wsTune("Lathril", { target: 0.4, per: 2, max: 3, swaps: 1, replan: true });
  const t = T.wsOf("Lathril").tune;
  assert.equal(t.status, "reached"); assert.equal(replans, 1); assert.equal(t.pivots.length, 1);
  assert.equal(T.wsOf("Lathril").goal.text, "Go wide with elf tokens and swing with Lathril."); assert.equal(T.wsOf("Lathril").goal.winTurn, 8);
  assert.match(suggPrompt, /THE GAMEPLAN HAS JUST CHANGED/); assert.match(suggPrompt, /Suggest 8-12 swaps/);
  assert.equal(t.rounds[0].changes.length, 2, "a plan change allows a bigger round of swaps than the usual 1");
  T.OPENDECKV = "Lathril"; T.WSOPEN.Lathril = true; T.renderDeckDetail();
  const html = els.deckDetail.innerHTML;
  assert.ok(html.includes("Gameplan changed after round 1") && html.includes("Undo all changes and the plan") && html.includes("any way it takes"));
  T.wsRestore("Lathril", t.start, "before"); T.setWs("Lathril", { goal: t.goalStart });
  assert.equal(T.wsOf("Lathril").goal.text, "Mill everyone with elves");
  T.SNAPV = null;
});

test("fair sims: same seed = same games, swapped cards take the cut card's slot, opponents' real decks are shuffled too", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, extra = {}) => T.putCard({ name, type: "Creature — Elf", text: "Elf things.", mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", { ci: ["B", "G"], mv: 4, type: "Legendary Creature — Elf" });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i); fillers.forEach((n) => put(n)); put("New Card");
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 39 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  const base = T.wsStableOrder(T.wsSimDeck("Lathril")).map((x) => x.n);
  const a = T.wsDeal("Lathril", 12345, base), b = T.wsDeal("Lathril", 12345, base);
  assert.deepEqual(plain(a.hand), plain(b.hand)); assert.deepEqual(plain(a.lib), plain(b.lib)); assert.equal(a.seat, b.seat);
  // swap one card: every other card stays where it was
  const victim = a.lib[3]; T.applyDeckChanges("Lathril", [victim], ["New Card"], true);
  const c = T.wsDeal("Lathril", 12345, base);
  if (!/Forest/.test(victim)) { assert.equal(c.lib[3], "New Card"); assert.deepEqual(plain(c.lib.filter((_, i) => i !== 3)), plain(a.lib.filter((_, i) => i !== 3))); }
  // an opponent with a known list gets its own fixed shuffle in the prompt; the prompt is neutral
  T.collAddMany([{ n: "Island", q: 30 }, { n: "Opt", q: 1 }].concat(Array.from({ length: 30 }, (_, i) => ({ n: "Blue Card " + i, q: 1 }))), "add", "Friend");
  let prompt = ""; const fake = () => Promise.resolve({ text: "" }); fake.json = async (p) => { prompt = p; return { turns: [{ t: 1, me: "x", opps: "y" }], result: "loss", place: 2, fellShort: [] }; }; T.setSample(fake);
  await T.wsPlayGame("Lathril", a, [T.wsOppInfo("d:Friend"), T.wsOppInfo("a:tokens"), T.wsOppInfo("a:control")], 1);
  assert.match(prompt, /neutral judge/); assert.doesNotMatch(prompt, /not an optimist/);
  assert.match(prompt, /Friend — commander[\s\S]*Their cards, shuffled by the app: opening hand/);
  assert.match(prompt, /Go-wide tokens[\s\S]*typical, average draws/);
});

test("mana check finds short colors and swaps basics toward them", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  T.putCard({ name: "Caesar, Legion's Emperor", type: "Legendary Creature — Human Soldier", text: "x", mv: 4, ci: ["R", "W", "B"], legal: "legal", mana: "{1}{R}{W}{B}" });
  const spells = [];
  for (let i = 0; i < 20; i++) { T.putCard({ name: "Red Spell " + i, type: "Instant", text: "x", mv: 2, ci: ["R"], legal: "legal", mana: "{1}{R}" }); spells.push({ n: "Red Spell " + i, q: 1 }); }
  for (let i = 0; i < 20; i++) { T.putCard({ name: "White Spell " + i, type: "Instant", text: "x", mv: 2, ci: ["W"], legal: "legal", mana: "{1}{W}" }); spells.push({ n: "White Spell " + i, q: 1 }); }
  for (let i = 0; i < 20; i++) { T.putCard({ name: "Black Spell " + i, type: "Instant", text: "x", mv: 2, ci: ["B"], legal: "legal", mana: "{1}{B}" }); spells.push({ n: "Black Spell " + i, q: 1 }); }
  T.putCard({ name: "Battlefield Forge", type: "Land", text: "{T}: Add {C}.\n{T}: Add {R} or {W}. Battlefield Forge deals 1 damage to you.", mv: 0, ci: ["R", "W"], legal: "legal", mana: "" });
  T.putCard({ name: "Arid Mesa", type: "Land", text: "{T}, Pay 1 life, Sacrifice Arid Mesa: Search your library for a Mountain or Plains card, put it onto the battlefield, then shuffle.", mv: 0, ci: [], legal: "legal", mana: "" });
  T.collAddMany([{ n: "Caesar, Legion's Emperor", q: 1 }, { n: "Plains", q: 22 }, { n: "Swamp", q: 13 }, { n: "Battlefield Forge", q: 1 }, { n: "Arid Mesa", q: 1 }].concat(spells), "add", "Caeser");
  T.setMeta("Caeser", { commanders: ["Caesar, Legion's Emperor"] });
  const m = T.wsManaCheck("Caeser");
  assert.equal(m.src.R, 2, "Forge + Mesa"); assert.equal(m.src.W, 24); assert.equal(m.src.B, 13);
  assert.deepEqual(plain(m.short), ["R"]);
  const fix = T.wsManaFix("Caeser");
  assert.deepEqual(plain(fix.map((x) => x.cut + ">" + x.add)), ["Plains>Mountain", "Plains>Mountain"]);
  assert.match(fix[0].why, /red sources/);
  assert.equal(T.wsOppPower({ cards: ["Ancient Tomb", "Smothering Tithe", "Sol Ring"] }).level, 3);
  assert.equal(T.wsOppPower({ cards: ["Ancient Tomb", "Smothering Tithe", "Rhystic Study", "Demonic Tutor"] }).level, 4);
});

test("tuning keeps only rounds that helped: a worse round undoes the last changes and never re-adds them", async () => {
  const { T } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, extra = {}) => T.putCard({ name, type: "Creature — Elf", text: "Elf things.", mv: 2, ci: ["G"], legal: "legal", mana: "{1}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", { ci: ["B", "G"], mv: 4, type: "Legendary Creature — Elf" });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i); fillers.forEach((n) => put(n));
  ["Bad Add", "Good Add"].forEach((n) => put(n));
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 39 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  T.SNAPV = { at: Date.now(), combos: {}, edh: { "lathril-blade-of-the-elves": { numDecks: 1000, pool: [{ n: "Bad Add", inc: 40, syn: 30 }, { n: "Good Add", inc: 39, syn: 29 }].concat(fillers.map((n, i) => ({ n, inc: 5 + (i % 9), syn: i % 7 }))) } } };
  const inDeck = (n) => [...T.COLL.values()].some((v) => v.loc === "Lathril" && v.n === n);
  let round = 0, games = 0, suggests = [];
  const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => {
    if (/simulating one 4-player/.test(p)) { games++; const place = inDeck("Bad Add") ? 4 : inDeck("Good Add") ? 1 : 3; return { turns: [{ t: 1, me: "x", opps: "y" }], result: place === 1 ? "win" : "loss", place, fellShort: [], lesson: "" }; }
    suggests.push(p); return { summary: "s", howToPlay: [], swaps: [{ add: "Bad Add", cut: "Elf Filler 5", why: "x" }, { add: "Good Add", cut: "Elf Filler 6", why: "y" }] };
  };
  T.setSample(fake);
  await T.wsTune("Lathril", { target: 0.5, per: 2, max: 4, swaps: 1 });
  const t = T.wsOf("Lathril").tune;
  assert.equal(t.rounds[1].worse, true, "round 2 (with Bad Add) did worse");
  assert.equal(t.rounds[0].changes[0].rolledBack, true);
  assert.equal(t.rounds[1].changes[0].add, "Good Add", "after the rollback it tried something else");
  assert.equal(t.status, "reached"); assert.ok(inDeck("Good Add") && !inDeck("Bad Add") && inDeck("Elf Filler 5"));
  T.SNAPV = null;
});

test("scoring: unfinished games aren't wins, ranges are honest, typo'd playgroup commanders are found", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  assert.equal(T.wsPts({ result: "win", place: 1 }), 3);
  assert.equal(T.wsPts({ result: "timeout", place: 1 }), 2, "ahead at the limit is not a win");
  assert.equal(T.wsPts({ result: "loss", place: 3 }), 1);
  const t = T.wsWinTally([{ result: "win", place: 1 }, { result: "timeout", place: 1 }, { result: "loss", place: 3, winnerName: "Arthur's Kona" }]);
  assert.equal(t.you, 1); assert.equal(t.unfinished, 1); assert.equal(t.other["Arthur's Kona"], 1);
  const r = T.wsRange(5, 8); assert.ok(r[0] > 0.25 && r[0] < 0.4 && r[1] > 0.8 && r[1] < 0.9, JSON.stringify(r));
  // playgroup entry saved with a typo'd commander: the real commander card comes out of the library
  T.CMDS.push({ n: "Kona, Rescue Beastie", ci: ["G"] });
  T.DECKMETA.__pod = { decks: [{ id: "k1", name: "Arthur's Kona", cmd: "Kona, Rescue Beasties", cards: ["Kona, Rescue Beastie", "Forest", "Llanowar Elves"], count: 100 }] };
  const o = T.wsOppInfo("p:k1");
  assert.equal(o.cmd, "Kona, Rescue Beastie"); assert.ok(!o.cards.includes("Kona, Rescue Beastie"));
  // a new paste with a typo'd commander gets corrected too
  const D = T.wsDraft("X"); D.pod = { name: "Typo", cmd: "Kona, Rescue Beasties", list: "1 Kona, Rescue Beastie\n1 Llanowar Elves\n38 Forest" }; T.wsAddPod("X");
  assert.equal(T.DECKMETA.__pod.decks[1].cmd, "Kona, Rescue Beastie");
});

test("deck checkup: exact grades worst first, fixes aim at one problem, test-first keeps only improvements", async () => {
  const { T, els } = loadPage();
  await new Promise((r) => setImmediate(r));
  const put = (name, extra = {}) => T.putCard({ name, type: "Creature — Elf", text: "Elf things.", mv: 3, ci: ["G"], legal: "legal", mana: "{2}{G}", usd: 1, ...extra });
  put("Lathril, Blade of the Elves", { ci: ["B", "G"], mv: 4, type: "Legendary Creature — Elf", mana: "{2}{B}{G}" });
  const fillers = Array.from({ length: 60 }, (_, i) => "Elf Filler " + i); fillers.forEach((n) => put(n));
  put("Off Color Bolt", { ci: ["R"], type: "Instant", mana: "{R}" }); put("Banned Thing", { legal: "banned" }); put("Good Add"); put("Better Add");
  T.collAddMany([{ n: "Lathril, Blade of the Elves", q: 1 }, { n: "Forest", q: 36 }, { n: "Elf Filler 0", q: 1 }, { n: "Off Color Bolt", q: 1 }, { n: "Banned Thing", q: 1 }].concat(fillers.map((n) => ({ n, q: 1 }))), "add", "Lathril");
  T.setMeta("Lathril", { commanders: ["Lathril, Blade of the Elves"] });
  let c = T.wsCheckup("Lathril");
  const legal = c.list.find((x) => x.id === "legal");
  assert.equal(legal.status, "bad"); assert.equal(c.list[0].id, "legal", "worst first");
  assert.match(legal.finding + legal.detail.join(" "), /More than one copy: Elf Filler 0/); assert.match(legal.detail.join(" "), /Off Color Bolt/); assert.match(legal.detail.join(" "), /Banned Thing/);
  assert.equal(c.list.find((x) => x.id === "flow").status, "bad", "no card draw at all");
  assert.equal(c.list.find((x) => x.id === "plan").status, "todo");
  // fix one problem: the prompt is aimed at it and asks for a few swaps
  let prompt = ""; const fake = () => Promise.resolve({ text: "" });
  fake.json = async (p) => { prompt = p; return { summary: "s", howToPlay: [], swaps: [] }; };
  T.setSample(fake);
  await T.wsFixArea("Lathril", "flow");
  assert.match(prompt, /CHECKUP: Card draw needs work/); assert.match(prompt, /Suggest 3-5 swaps/);
  // test first: same games with and without the swap; worse -> undone, better -> kept
  const inDeck = (n) => [...T.COLL.values()].some((v) => v.loc === "Lathril" && v.n === n);
  const game = (won) => ({ turns: [{ t: 1, me: "x", opps: "y" }], result: won ? "win" : "loss", place: won ? 1 : 3, fellShort: [], winnerSeat: 0 });
  fake.json = async (p) => game(/simulating/.test(p) && inDeck("Better Add"));
  T.setMeta("Lathril", { sugg: { swaps: [{ add: "Good Add", cut: "Elf Filler 5", why: "x" }] } });
  await T.wsTrial("Lathril", 2);
  assert.ok(!inDeck("Good Add") && inDeck("Elf Filler 5"), "no better -> undone");
  assert.equal(T.DECKMETA.Lathril.trial.kept, false);
  T.setMeta("Lathril", { sugg: { swaps: [{ add: "Better Add", cut: "Elf Filler 6", why: "y" }] } });
  await T.wsTrial("Lathril", 2);
  assert.ok(inDeck("Better Add") && !inDeck("Elf Filler 6"), "better -> kept");
  assert.equal(T.DECKMETA.Lathril.trial.kept, true); assert.equal(T.DECKMETA.Lathril.sugg.swaps[0].done, true);
  T.OPENDECKV = "Lathril"; T.WSOPEN.Lathril = true; T.renderDeckDetail();
  const html = els.deckDetail.innerHTML;
  ["Deck checkup — start here", "Game night", "Cards to pull from other decks", "Last test"].forEach((t) => assert.ok(html.includes(t), t));
});
