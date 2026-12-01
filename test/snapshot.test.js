import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "../server/server.js";
import { makeArraySplitter, digestEdh, slugify } from "../server/snapshot.js";

const edhPage = (cards, themes = []) => ({
  container: { json_dict: { card: { num_decks: 1234 }, cardlists: [{ tag: "highsynergycards", cardviews: cards.map(([name, syn, inDecks]) => ({ name, synergy: syn / 100, num_decks: inDecks, potential_decks: 1000 })) }] } },
  tag_counts: themes.map(([slug, value, count]) => ({ slug, value, count })), land: 37,
});
const card = (name, extra = {}) => ({ object: "card", name, cmc: 2, color_identity: ["U"], legalities: { commander: "legal" }, type_line: "Instant", mana_cost: "{1}{U}", oracle_text: 'Counter target spell. {"tricky": "}"}', prices: { usd: "1.50" }, ...extra });

function fakeNet(calls) {
  return async (url, init = {}) => {
    const u = String(url); calls.push({ u, init });
    if (u === "https://json.edhrec.com/pages/commanders/yennett-cryptic-sovereign.json") return Response.json(edhPage([["Counterspell", 20, 600], ["Approach of the Second Sun", 61, 700], ["Sol Ring", -5, 950]], [["topdeck", "Topdeck", 361], ["sphinxes", "Sphinxes", 169]]));
    if (u === "https://json.edhrec.com/pages/commanders/yennett-cryptic-sovereign/topdeck.json") return Response.json(edhPage([["Scroll Rack", 70, 300]]));
    if (u.startsWith("https://json.edhrec.com/")) return new Response("{}", { status: 404 });
    // like the real API: the single-type URL only answers to the underscore name; the list always works
    if (u === "https://api.scryfall.com/bulk-data/oracle_cards") return Response.json({ object: "error", code: "not_found" }, { status: 404 });
    if (u === "https://api.scryfall.com/bulk-data") return Response.json({ object: "list", data: [{ type: "default_cards", download_uri: "https://data.scryfall.io/default-cards/x.json" }, { type: "oracle_cards", download_uri: "https://data.scryfall.io/oracle-cards/oracle-cards-20261130.json" }] });
    if (u.startsWith("https://data.scryfall.io/")) {
      const all = JSON.stringify([card("Counterspell"), card("Approach of the Second Sun", { mana_cost: "{6}{W}", color_identity: ["W"], type_line: "Sorcery" }), card("Sol Ring", { color_identity: [], type_line: "Artifact", mana_cost: "{1}" }),
        card("Scroll Rack"), card("Some Unrelated Card"), card("Fire // Ice", { card_faces: [{ name: "Fire", mana_cost: "{1}{R}" }, { name: "Ice", mana_cost: "{1}{U}" }], mana_cost: undefined })]);
      const enc = new TextEncoder(); let i = 0;
      return new Response(new ReadableStream({ pull(c) { if (i >= all.length) return c.close(); c.enqueue(enc.encode(all.slice(i, i + 37))); i += 37; } }), { status: 200 });
    }
    if (u === "https://backend.commanderspellbook.com/find-my-combos") {
      return Response.json({ results: {
        included: [{ uses: [{ card: { name: "Counterspell" } }, { card: { name: "Sol Ring" } }], produces: [{ feature: { name: "Infinite fun" } }] }],
        almostIncluded: [{ uses: [{ card: { name: "Counterspell" } }, { card: { name: "Scroll Rack" } }], produces: [{ feature: { name: "Win the game" } }], bracketTag: "R" }],
      } });
    }
    throw new TypeError("network down: " + u);
  };
}

test("array splitter copes with braces inside strings and odd chunk edges", () => {
  const got = []; const split = makeArraySplitter((s) => got.push(JSON.parse(s)));
  const src = JSON.stringify([{ a: "x{y}", b: [1, { c: "\\\"}" }] }, { d: 2 }]);
  for (let i = 0; i < src.length; i += 3) split(src.slice(i, i + 3));
  assert.deepEqual(got, [{ a: "x{y}", b: [1, { c: "\\\"}" }] }, { d: 2 }]);
});

test("slugify matches EDHREC's commander paths", () => {
  assert.equal(slugify("Yennett, Cryptic Sovereign"), "yennett-cryptic-sovereign");
  assert.equal(slugify("Lim-Dûl the Necromancer"), "lim-dul-the-necromancer");
  assert.equal(digestEdh(edhPage([["A", 10, 500]])).pool[0].inc, 50);
});

test("snapshot gathers EDHREC, trimmed Scryfall bulk data and combos for each deck", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-snap-")); const calls = [];
  const { server, db, snap } = createServer({ dataDir: dir, env: { AI_LOG: "0", SNAPSHOT_DELAY_MS: "0" }, fetchImpl: fakeNet(calls) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    db.collectionReplace([["Yennett, Cryptic Sovereign", 1, 1, "Yennett"], ["Counterspell", 1, 2, "Yennett"], ["Sol Ring", 1, 3, "Yennett"], ["Island", 30, 4, "Yennett"], ["Fire // Ice", 1, 5, ""]]);
    db.kvSet("deck_meta", { Yennett: { commanders: ["Yennett, Cryptic Sovereign"] } });
    let r = await fetch(base + "/api/snapshot/run", { method: "POST", body: "{}" });
    assert.equal(r.status, 202);
    for (let i = 0; i < 100 && snap.status().running; i++) await new Promise((x) => setTimeout(x, 20));
    const st = await (await fetch(base + "/api/snapshot")).json();
    assert.equal(st.status.error, "");
    assert.equal(st.last.commanders["yennett-cryptic-sovereign"].cards, 3);
    assert.deepEqual(st.last.commanders["yennett-cryptic-sovereign"].themes, ["topdeck"], "theme page that 404s is skipped");
    const data = (await (await fetch(base + "/api/snapshot/data")).json()).snapshot;
    const d = data.edh["yennett-cryptic-sovereign"];
    assert.equal(d.pool.find((p) => p.n === "Approach of the Second Sun").syn, 61);
    assert.deepEqual(d.themeLists.topdeck[0], ["Scroll Rack", 70, 30]);
    assert.equal(data.combos.Yennett.included.length, 1);
    assert.deepEqual(data.combos.Yennett.almost[0].missing, ["Scroll Rack"]);
    // the combo request sends the deck, commander separately
    const post = JSON.parse(calls.find((c) => c.u.includes("find-my-combos")).init.body);
    assert.deepEqual(post.commanders, [{ card: "Yennett, Cryptic Sovereign", quantity: 1 }]);
    assert.ok(post.main.some((m) => m.card === "Island" && m.quantity === 30));
    // only cards that matter were kept from the bulk file, faces included
    const keys = db.cardsAll().map((c) => c[0]);
    for (const k of ["counterspell", "sol ring", "approach of the second sun", "scroll rack", "fire // ice", "fire", "ice"]) assert.ok(keys.includes(k), k);
    assert.ok(!keys.includes("some unrelated card"));
    assert.equal(db.cardsAll().find((c) => c[0] === "counterspell")[1].usd, 1.5);
    // settings
    r = await fetch(base + "/api/snapshot/settings", { method: "PUT", body: JSON.stringify({ days: 3 }) });
    assert.equal((await r.json()).days, 3);
  } finally { await new Promise((r) => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); }
});
