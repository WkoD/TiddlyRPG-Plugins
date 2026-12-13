/*
 * Views and the lock (modules/visibility.js, filters/visibility.js): the rule of trpg.visible in
 * every view, the default view, the views that can be chosen, campaign events through player
 * characters, the page control, the page class, the marker of a locked tiddler, the Player hub,
 * and every place that lists titles: hubs, search, tag pills, sidebar, relation list, graphs.
 */
var test = require("node:test"),
	assert = require("node:assert/strict"),
	h = require("./helpers");

var wiki;

test.before(function() {
	return h.boot().then(function($tw) {
		wiki = $tw.wiki;
		h.setLanguage(wiki, "de-DE");
		// Anna plays Frigg (fixture), Jan plays Ragna; Ylva was played by Anna before
		h.add(wiki, {title: "Ragna", tags: "Player", player: "Jan", text: "Another player character."});
		h.add(wiki, {title: "Ylva", tags: "Person", player: "Anna", text: "Played by Anna before."});
		h.add(wiki, {title: "Ylvas Brief", tags: "Information Ylva Secret", text: "For Ylva."});
		h.add(wiki, {title: "Geheimbund", tags: "Organisation Secret", location: "Town", text: "DM only."});
		h.add(wiki, {title: "Bote", tags: "Person", location: "Town", bond: "Geheimbund", text: "A messenger."});
		h.add(wiki, {title: "Geheimbund Notiz", tags: "Event Geheimbund", text: "Mentions the order."});
	});
});

// Array.from: filter results come from the realm of the wiki, deepEqual compares prototypes
function f(text, variables) {
	return Array.from(h.filter(wiki, text, variables));
}

function inView(view, fn) {
	return h.inView(wiki, view, fn);
}

test.describe("the rule", function() {
	var ALL = "[[Hideout]] [[Friggs Traum]] [[Ylvas Brief]] [[Geheimbund]] [[Der dunkle Turm]] [[Baile]]";

	test("public: nothing tagged Secret", function() {
		assert.deepEqual(inView("public", function() { return f(ALL + " +[trpgvisible[]]"); }), ["Der dunkle Turm", "Baile"]);
	});

	test("a player: what is locked for one of their characters, active or former", function() {
		assert.deepEqual(inView("player:Anna", function() { return f(ALL + " +[trpgvisible[]]"); }),
			["Hideout", "Friggs Traum", "Ylvas Brief", "Der dunkle Turm", "Baile"]);
		assert.deepEqual(inView("player:Jan", function() { return f(ALL + " +[trpgvisible[]]"); }), ["Der dunkle Turm", "Baile"]);
	});

	test("the DM: everything", function() {
		assert.equal(inView("dm", function() { return f(ALL + " +[trpgvisible[]]"); }).length, 6);
	});

	test("a player character tagged without Secret locks nothing", function() {
		assert.deepEqual(inView("public", function() { return f("[[Der dunkle Turm]trpgvisible[]]"); }), ["Der dunkle Turm"]);
		// trpg.visible (functions.tid) is the same rule
		assert.equal(inView("public", function() { return h.render(wiki, "text/plain", "<$text text={{{ [[Hideout]] [[Baile]] +[trpg.visible[]] +[join[,]] }}}/>"); }), "Baile");
	});

	test("an active character without the field player counts as its own player", function() {
		h.add(wiki, {title: "Solo", tags: "Player"});
		h.add(wiki, {title: "Solos Geheimnis", tags: "Event Solo Secret"});
		try {
			assert.deepEqual(inView("player:Solo", function() { return f("[[Solos Geheimnis]trpgvisible[]]"); }), ["Solos Geheimnis"]);
		} finally {
			wiki.deleteTiddler("Solo");
			wiki.deleteTiddler("Solos Geheimnis");
		}
	});
});

test.describe("default view", function() {
	test.afterEach(function() {
		["$:/status/IsReadOnly", "$:/config/tiddlyrpg/view/dm-published"].forEach(function(title) { wiki.deleteTiddler(title); });
		h.setView(wiki, null);
	});

	test("editable wiki: the DM", function() {
		assert.deepEqual(f("[trpgview[]]"), ["dm"]);
	});

	test("read-only copy: public", function() {
		h.add(wiki, {title: "$:/status/IsReadOnly", text: "yes"});
		assert.deepEqual(f("[trpgview[]]"), ["public"]);
		assert.deepEqual(f("[[Hideout]trpgvisible[]]"), []);
	});

	test("read-only copy: dm only if published", function() {
		h.add(wiki, {title: "$:/status/IsReadOnly", text: "yes"});
		h.setView(wiki, "dm");
		assert.deepEqual(f("[trpgview[]]"), ["public"]);
		assert.ok(f("[trpgview:choices[]]").indexOf("dm") === -1);
		h.add(wiki, {title: "$:/config/tiddlyrpg/view/dm-published", text: "yes"});
		assert.deepEqual(f("[trpgview[]]"), ["dm"]);
		assert.ok(f("[trpgview:choices[]]").indexOf("dm") !== -1);
	});

	test("an unknown value counts as public", function() {
		h.setView(wiki, "whatever");
		assert.deepEqual(f("[trpgview:mode[]]"), ["public"]);
	});
});

test.describe("players and characters", function() {
	test("choices: public, the players of active characters, dm", function() {
		assert.deepEqual(f("[trpgview:choices[]]"), ["public", "player:Anna", "player:Jan", "dm"]);
	});

	test("characters, active and former; their player", function() {
		assert.deepEqual(f("[[Frigg]] [[Ylva]] [[Grum]] +[trpgcharacter[]]"), ["Frigg", "Ylva"]);
		assert.deepEqual(f("[[Ylva]trpgplayer[]]"), ["Anna"]);
		assert.deepEqual(f("[[Anna]trpgplayedby[]]"), ["Frigg"]);
	});

	test("campaign event: a player character tagged, a former one too", function() {
		var rows = f("[[Der dunkle Turm]] [[Hafenfest]] +[eventrows[]]").join("");
		assert.match(rows, /__\[\[Der dunkle Turm\]\]__/);
		assert.doesNotMatch(rows, /__\[\[Hafenfest\]\]__/);
		h.add(wiki, {title: "Alter Ritt", tags: "Event Ylva", date: "1340"});
		try {
			assert.match(f("[[Alter Ritt]] +[eventrows[]]").join(""), /__\[\[Alter Ritt\]\]__/);
		} finally {
			wiki.deleteTiddler("Alter Ritt");
		}
	});
});

test.describe("page control and page class", function() {
	function control() {
		return h.render(wiki, "text/html", "<$transclude $tiddler=\"$:/plugins/tiddlyrpg-core/ui/view-switcher\" $mode=\"block\"/>");
	}

	test("the button names the active view", function() {
		assert.match(control(), /class="trpg-view-current">DM</);
		assert.match(inView("player:Anna", control), /class="trpg-view-current">Anna \(Frigg\)</);
		assert.match(inView("public", control), /class="trpg-view-current">Öffentlich</);
	});

	test("page class per mode", function() {
		var page = "[all[shadows+tiddlers]tag[$:/tags/ClassFilters/PageTemplate]!is[draft]] :map:flat[subfilter{!!text}]";
		assert.ok(f(page).indexOf("trpg-view-dm") !== -1);
		assert.ok(inView("player:Jan", function() { return f(page); }).indexOf("trpg-view-player") !== -1);
		assert.ok(inView("public", function() { return f(page); }).indexOf("trpg-view-public") !== -1);
	});
});

test.describe("a locked tiddler", function() {
	test("frame and marker above the title for who sees it: the DM and its players", function() {
		assert.match(h.view(wiki, "Friggs Traum"), /<div class="[^"]*trpg-secret-tiddler[^"]*"[^>]*>\s*<div class="trpg-secret-marker trpg-secret-head">.*Geheim: Frigg<\/div>\s*<div class="tc-tiddler-title/s);
		assert.match(inView("player:Anna", function() { return h.view(wiki, "Friggs Traum"); }), /Geheim: Frigg/);
		assert.match(h.view(wiki, "Geheimbund"), /Geheim: nur DM/);
	});

	test("opened in a view that does not see it: no body, tags, marker, relations, date line", function() {
		var html = inView("public", function() { return h.view(wiki, "Geheimbund"); });
		assert.doesNotMatch(html, /DM only\.|tc-tag-list-item|trpg-secret-marker|trpg-secret-tiddler|tc-tab-set|trpg-dateline/);
		assert.match(h.view(wiki, "Geheimbund"), /DM only\./);
	});
});

test.describe("Player hub", function() {
	test("cards of the active characters, the former ones below", function() {
		var html = h.render(wiki, "text/html", "{{Player}}");
		assert.match(html, /trpg-player-card"[^>]*>.*Frigg.*Anna/s);
		assert.ok(h.inOrder(html, ["Spielerfiguren", "Frühere Figuren"]), html);
		assert.ok(html.indexOf("Ylva") > html.indexOf("Frühere Figuren"));
	});

	test("no heading for former characters without one", function() {
		wiki.deleteTiddler("Ylva");
		try {
			assert.ok(h.render(wiki, "text/html", "{{Player}}").indexOf("Frühere Figuren") === -1);
		} finally {
			h.add(wiki, {title: "Ylva", tags: "Person", player: "Anna", text: "Played by Anna before."});
		}
	});

	test("the field player shows on a former character too", function() {
		assert.match(h.view(wiki, "Ylva"), /<b>Spieler:<\/b> Anna/);
	});
});

test.describe("places that list titles", function() {
	test("type hubs", function() {
		assert.ok(inView("public", function() { return h.body(wiki, "Location"); }).indexOf("Hideout") === -1);
		assert.ok(inView("public", function() { return h.body(wiki, "Organisation"); }).indexOf("Geheimbund") === -1);
		assert.ok(h.body(wiki, "Organisation").indexOf("Geheimbund") !== -1);
		assert.ok(inView("public", function() { return h.body(wiki, "Information"); }).indexOf("Ylvas Brief") === -1);
	});

	test("hub Secret: what the view sees, with its players", function() {
		var dm = h.body(wiki, "Secret");
		assert.ok(dm.indexOf("Geheimbund") !== -1 && dm.indexOf("Hideout (Frigg)") !== -1, dm);
		assert.equal(inView("public", function() { return h.body(wiki, "Secret"); }).trim(), "");
	});

	test("search: titles and full text", function() {
		["first-search-filter", "second-search-filter"].forEach(function(field) {
			var search = "<$let userInput=\"Geheimbund\"><$list filter={{$:/core/ui/DefaultSearchResultList!!" + field + "}}><<currentTiddler>>|</$list></$let>";
			assert.equal(inView("public", function() { return h.render(wiki, "text/plain", search); }).split("|").indexOf("Geheimbund"), -1);
			assert.ok(h.render(wiki, "text/plain", search).split("|").indexOf("Geheimbund") !== -1);
		});
	});

	test("tag pills: none for a locked tag, its dropdown only what the view sees", function() {
		var html = inView("public", function() { return h.view(wiki, "Geheimbund Notiz"); });
		assert.ok(html.indexOf('data-tag-title="Geheimbund"') === -1 && html.indexOf('data-tag-title="Event"') !== -1);
		var list = "<$macrocall $name=\"list-tagged-draggable\" tag=\"Frigg\" subFilter=\"trpg.visible[]\"/>";
		var shown = inView("public", function() { return h.render(wiki, "text/plain", list); });
		assert.ok(shown.indexOf("Der dunkle Turm") !== -1 && shown.indexOf("Friggs Traum") === -1, shown);
		assert.ok(h.render(wiki, "text/plain", list).indexOf("Friggs Traum") !== -1);
	});

	test("tag area through the cascade, with the pill template of the plugin", function() {
		assert.deepEqual(f("[[Hafenfest]] :cascade[all[shadows+tiddlers]tag[$:/tags/ViewTemplateTagsFilter]!is[draft]get[text]]"), ["$:/plugins/tiddlyrpg-core/templates/tags"]);
	});

	test("sidebar: the core tabs for the DM, Open and Recent for everyone else", function() {
		var segment = "<$transclude $tiddler=\"$:/plugins/tiddlyrpg-core/ui/sidebar\" $mode=\"block\"/>";
		assert.equal(wiki.getTiddlerText("$:/config/SideBarSegments/Visibility/$:/core/ui/SideBarSegments/tabs"), "hide");
		assert.match(h.render(wiki, "text/html", segment), /Mehr|More/);
		var pub = inView("public", function() { return h.render(wiki, "text/html", segment); });
		assert.doesNotMatch(pub, />(Mehr|More)</);
		var recent = inView("public", function() { return h.render(wiki, "text/plain", "{{$:/plugins/tiddlyrpg-core/ui/sidebar-recent}}"); });
		assert.ok(recent.indexOf("Baile") !== -1 && recent.indexOf("Hideout") === -1, recent);
	});

	test("relation list: no locked relation", function() {
		assert.ok(inView("public", function() { return h.view(wiki, "Bote"); }).indexOf(">Geheimbund<") === -1);
		assert.ok(h.view(wiki, "Bote").indexOf(">Geheimbund<") !== -1);
		assert.ok(inView("public", function() { return h.view(wiki, "Town"); }).indexOf(">Geheimbund<") === -1);
	});

	test("secret presence: a location of an organisation that is Secret or a locked spot", function() {
		var added = [
			{title: "Unterschlupf", tags: "Location Secret", location: "Town", text: "Hidden house."},
			{title: "Bund", tags: "Organisation", location: "Baile Unterschlupf", text: "A league."},
			{title: "Feste", tags: "Location", text: "Fort.\n\n<<spot \"Keller\">>\n\nOpen.\n\n<<secret>><<spot \"Versteck\">>\n\nHidden."},
			{title: "Versteck", tags: "Location", text: "A room."},
			{title: "Zirkel", tags: "Organisation", location: "Versteck", text: "A circle."}
		];
		added.forEach(function(fields) { h.add(wiki, fields); });
		var path = function(title) { return h.render(wiki, "text/plain", "<<trpg.locationpath>>", {currentTiddler: title}).replace(/\s+/g, ""); };
		try {
			// A Secret location: missing in the path of the organisation and at the location above
			assert.equal(inView("public", function() { return path("Bund"); }), "Baile");
			assert.ok(inView("public", function() { return h.view(wiki, "Town"); }).indexOf(">Bund<") === -1);
			assert.equal(path("Bund"), "BaileContinentKingdomTownUnterschlupf");
			assert.ok(h.view(wiki, "Town").indexOf(">Bund<") !== -1);
			// A locked spot: the place stays, where it lies does not
			assert.equal(inView("public", function() { return path("Zirkel"); }), "Versteck");
			assert.deepEqual(inView("public", function() { return f("[[Feste]occupants[]] [[Feste]sublocations[]]"); }), []);
			assert.equal(path("Zirkel"), "FesteVersteck");
			assert.deepEqual(f("[[Feste]occupants[]] [[Feste]sublocations[]]"), ["Zirkel", "Versteck"]);
		} finally {
			added.forEach(function(fields) { wiki.deleteTiddler(fields.title); });
		}
	});

	test("graphs: no locked node", function() {
		h.add(wiki, {title: "$:/graph/Views", type: "application/json", text: "{}",
			template: "$:/plugins/tiddlyrpg-core/graph/templates/trpg-graph", filter: "[[Bote]] [[Geheimbund]] [[Town]]"});
		try {
			var view = "<$graph.view $tiddler=\"$:/graph/Views\"/>";
			assert.deepEqual(Object.keys(inView("public", function() { return h.graph(wiki, view); }).nodes).sort(), ["Bote", "Town"]);
			assert.ok(h.graph(wiki, view).nodes.Geheimbund);
			var ego = "<$graph.view $tiddler=\"$:/plugins/tiddlyrpg-core/graph/ego\"/>";
			assert.ok(!inView("public", function() { return h.graph(wiki, ego, {currentNode: "Bote"}); }).nodes.Geheimbund);
			assert.ok(h.graph(wiki, ego, {currentNode: "Bote"}).nodes.Geheimbund);
		} finally {
			wiki.deleteTiddler("$:/graph/Views");
		}
	});
});

// Every secret below carries the word Qx7 (and its dates the year 1399; a secret of Frigg Fr9): in its title, its text,
// the name of a spot or the caption of a section. The sweep renders whatever a reader can reach
// - every tiddler and hub through the view template with each tab, its graphs, the search, the
// sidebar, ControlPanel -> License - and in the public view none of it may hold the word. A new feature is covered once
// its output is part of the view template; a new kind of secret needs a fixture here.
test.describe("sweep", function() {
	var WORD = "Qx7",
		YEAR = "1399",
		// A secret of the player character Frigg (helpers.js) only: Anna sees it, Erik does not
		FRIGG = "Fr9",
		fixtures = [
			{title: "Qx7 Akte", tags: "Person Secret", location: "Town", bond: "Baile", text: "Qx7 file."},
			{title: "Qx7 Ort", tags: "Location Secret", location: "Town", text: "Qx7 house."},
			{title: "Qx7 Fest", tags: "Event Secret", date: "1399-02-01", text: "At [[Baile]]."},
			{title: "Sweep Bund", tags: "Organisation", location: "Baile [[Qx7 Ort]]", bond: "[[Qx7 Akte]]", text: "A league."},
			{title: "Sweep Burg", tags: "Location", location: "Baile", text: "A castle.\n\n<<spot \"Hof\">>\n\nOpen.\n\n<<secret>><<spot \"Qx7 Kammer\" image:\"Qx7bild.jpg, Qx7zwei.jpg\" map:\"Qx7plan.jpg\">>\n\nQx7 room."},
			// The groups of a location in the relation list (Control, Influence, Present,
			// Locations): a locked leader, a locked organisation, a locked place within, and an
			// open place within whose only one there is locked
			{title: "Qx7 Vogt", tags: "Person Secret", leader: "[[Sweep Burg]]", text: "Qx7 reeve."},
			{title: "Qx7 Bande", tags: "Organisation Secret", location: "[[Sweep Burg]]", text: "Qx7 gang."},
			{title: "Sweep Wirt", tags: "Person", location: "[[Sweep Burg]]", text: "A host."},
			{title: "Qx7 Keller", tags: "Location Secret", location: "[[Sweep Burg]]", text: "Qx7 cellar."},
			{title: "Sweep Stall", tags: "Location", location: "[[Sweep Burg]]", text: "A stable."},
			// An open place within a locked one (the path of a location in the picker)
			{title: "Sweep Nische", tags: "Location", location: "[[Qx7 Ort]]", text: "A niche."},
			{title: "Qx7 Pferd", tags: "Person Secret", location: "[[Sweep Stall]]", text: "Qx7 horse."},
			// The caption of the locked section holds a rules macro: heading, timeline (card and
			// tooltip) and event table render it, none of them in the public view
			{title: "Sweep Treffen", tags: "Event Frigg [[Qx7 Akte]]", date: "1351-08-01, 1399-01-01",
				text: "<<date>>\n\nAt [[Baile]]. <$secret>Qx7 inline</$secret> Done.\n\n<<secret>><<date label:\"Qx7 Nacht <<term Qx7cap>>\">>\n\nAt [[Qx7 Ort]] with [[Qx7 Akte]], <<spotlink \"Sweep Burg\" \"Qx7 Kammer\">>."},
			// A locked item with a price (and the hint on it)
			{title: "Qx7 Klinge", tags: "Item Secret", price: "1399 Qx7", rarity: "Qx7rar", ac: "Qx7ac"},
			// The relations creature, base, spells to a locked target; a locked creature at a place
			{title: "Qx7 Art", tags: "Creature Secret", text: "Qx7 kind."},
			{title: "Sweep Mizu", tags: "Person", creature: "[[Qx7 Art]]", text: "A messenger."},
			{title: "Qx7 Hammer", tags: "Item Secret", text: "Qx7 hammer."},
			{title: "Sweep Frost", tags: "Item Equipment", category: "weapon", base: "[[Qx7 Hammer]]", text: "A frost hammer."},
			{title: "Qx7 Bann", tags: "Spell Secret", text: "Qx7 spell."},
			{title: "Sweep Magier", tags: "Person", spells: "[[Qx7 Bann]]", text: "A mage."},
			{title: "Qx7 Wolf", tags: "Creature Secret", location: "Baile", text: "Qx7 wolf."},
			// The relation folk to a locked folk, and a locked member of a folk everyone sees (the
			// heading of the categories in the hub Information, the group Angehörige)
			// A folk worships: an open folk a locked deity, a locked folk an open deity (its followers)
			{title: "Qx7 Volk", tags: "Information Folk Secret", patron: "[[Sweep Göttin]]", text: "Qx7 folk."},
			{title: "Sweep Nu", tags: "Person", folk: "[[Qx7 Volk]]", text: "A hunter."},
			{title: "Sweep Volk", tags: "Information Folk", patron: "[[Qx7 Gott]]", text: "A folk."},
			{title: "Sweep Göttin", tags: "Deity", text: "A goddess."},
			// A locked category with an open entry (the bar of the hub Information)
			{title: "Qx7 Bund", tags: "Index $:/tags/tiddlyrpg/Category Secret", "tiddlyrpg-bases": "Information", text: "{{ || Information }}"},
			{title: "Sweep Notiz", tags: "Information [[Qx7 Bund]]", text: "A note."},
			{title: "Qx7 Kater", tags: "Person Secret", folk: "[[Sweep Volk]]", text: "Qx7 cat."},
			// The trees (tiddlyrpg-tree): a locked subclass of an open class with an open choice
			// below it, a player character naming all three (its card leaves out the branch), a
			// person naming only the choice (the check would name the locked parent); a locked
			// subfolk of an open folk (the way back of the folk by kind)
			{title: "Sweep Klasse", tags: "Information Class", text: "A class."},
			{title: "Qx7 Pfad", tags: "Information Class Secret", classes: "[[Sweep Klasse]]", text: "Qx7 path."},
			{title: "Sweep Wahl", tags: "Information Class", classes: "[[Qx7 Pfad]]", text: "A choice."},
			{title: "Sweep Kämpe", tags: "Player", player: "Erik", classes: "[[Sweep Klasse]] [[Qx7 Pfad]] [[Sweep Wahl]]", text: "A fighter."},
			{title: "Sweep Lehrling", tags: "Person", classes: "[[Sweep Wahl]]", text: "An apprentice."},
			// The levels of the classes with a locked class (the block, the card, the check)
			{title: "Qx7 Kunst", tags: "Information Class Secret", text: "Qx7 art."},
			{title: "Sweep Doppelt", tags: "Player", player: "Fenna", classes: "[[Sweep Klasse]] [[Qx7 Kunst]]",
				"class-levels": "Sweep Klasse 3, Qx7 Kunst 2", text: "Two classes."},
			{title: "Qx7 Sippe", tags: "Information Folk Secret", folk: "[[Sweep Volk]]", text: "Qx7 kin."},
			{title: "Sweep Sohn", tags: "Person", folk: "[[Sweep Volk]] [[Qx7 Sippe]]", text: "A son."},
			// A locked trait of an open folk, a locked feat and language of an open person, a locked
			// entry of the glossary that explains a term an open text uses (its link leaves it out)
			{title: "Qx7 Gabe", tags: "Information Trait Secret", folk: "[[Sweep Volk]]", text: "Qx7 gift."},
			{title: "Qx7 Talent", tags: "Information Feat Secret", text: "Qx7 feat."},
			{title: "Qx7 Zunge", tags: "Information Language Secret", text: "Qx7 tongue."},
			{title: "Sweep Sprecher", tags: "Person", feats: "[[Qx7 Talent]]", languages: "[[Qx7 Zunge]]", text: "Speaks."},
			{title: "Qx7 Regel", tags: "Information Glossary Secret", term: "prone", text: "Qx7 rule."},
			{title: "Sweep Sturz", tags: "Location", text: "Falling <<term prone>> here."},
			// A locked class whose feature and column an open text names (<<rule>>, a name in a
			// formula, also with the entry): no link, no jump, no title
			{title: "Qx7 Zorn", tags: "Information Class Secret", text: "|!Level |!Zornspalte |\n|1st |+2 |\n\n<<trait \"Wutanfall\">> Qx7 rage."},
			{title: "Sweep Wut", tags: "Item", text: "Once per <<rule \"Wutanfall\">>, <<rule \"Wutanfall\" entry:\"Qx7 Zorn\">>, <<dice \"10 + 'Zornspalte'\">>, <<damage \"1d6 + 'Zornspalte' cold\">>."},
			// Locked values of a tiddler everyone sees (secret-fields): one field, and all with the price
			{title: "Sweep Kelch", tags: "Item Consumable", category: "potion", rarity: "Qx7selten", "secret-fields": "rarity", text: "A cup."},
			// A section of the ruleset locked by a field (a curse with cursed, modules/sections.js)
			{title: "Sweep Fluchaxt", tags: "Item", cursed: "yes", "secret-fields": "cursed", text: "An axe.\n\n<<curse \"Qx7 Fluch\">> Qx7 berserk."},
			// A section of the ruleset in a locked spot belongs to the spot (modules/sections.js inner)
			{title: "Sweep Gruft", tags: "Location", text: "A place.\n\n<<secret>><<spot \"Qx7 Krypta\">> Qx7 crypt.\n\n<<effect \"Qx7 Falle\">> Qx7 trap."},
			{title: "Sweep Truhe", tags: "Item", weight: "Qx7schwer", price: "1399 gp", "secret-fields": "all", text: "A chest."},
			// The source of the images of a locked tiddler (field source), its images and maps as tabs
			{title: "Qx7 Karte", tags: "Location Secret", location: "Baile", source: "Qx7src",
				image: "Qx7a.jpg, Qx7b.jpg", map: "Qx7m1.jpg, Qx7m2.jpg"},
			// Rules macros in a locked section: their text and the hint on what is not understood
			{title: "Sweep Regeln", tags: "Location", location: "Baile",
				text: "Open, <<unit \"30 ft\">>.\n\n<<secret>><<spot \"Qx7 Ecke\">>\n\n<<term Qx7rule>> and <<damage \"1d6 Qx7dmg\">>, [[Qx7 Lücke]].\n\n<<image \"Qx7pic.png, Qx7pic2.png\">>\n\n<<secret>><<spot \"Qx7 Akt\">>\n\nA spot one letter off Qx7 Akte."},
			// The messages below the title that name another tiddler (checks/relations.js,
			// checks/locations.js): the other side of an enmity, a sibling, an organisation that
			// leadership includes, a location as tag, a second leader -
			// each of them locked; with the dead link and the similar spot of Sweep Regeln above
			{title: "Qx7 Feind", tags: "Person Secret", enmity: "[[Sweep Wache]]", text: "Qx7 enemy."},
			{title: "Sweep Mutter", tags: "Person", text: "A mother."},
			{title: "Sweep Kind", tags: "Person", parent: "[[Sweep Mutter]]", text: "A child."},
			{title: "Qx7 Bruder", tags: "Person Secret", parent: "[[Sweep Mutter]]", text: "Qx7 brother."},
			{title: "Qx7 Orden", tags: "Organisation Secret", location: "Town", text: "Qx7 order."},
			{title: "Sweep Gilde", tags: "Organisation", location: "Town", text: "A guild."},
			{title: "Qx7 Meister", tags: "Person Secret", leader: "[[Sweep Gilde]]", text: "Qx7 master."},
			{title: "Sweep Wache", tags: "Person [[Qx7 Ort]]", location: "Baile", member: "[[Qx7 Orden]]", leader: "[[Qx7 Orden]] [[Sweep Gilde]]", text: "A guard."},
			// ... a former member that is a member still, a family next to a sibling, an ancestor the
			// line of parents reaches, a dead leader with a successor - the other side each time locked
			{title: "Sweep Ehemals", tags: "Person", member: "[[Qx7 Orden]]", former: "[[Qx7 Orden]]", text: "A former member."},
			{title: "Sweep Vetter", tags: "Person", sibling: "[[Qx7 Bruder]]", family: "[[Qx7 Bruder]]", text: "A cousin."},
			{title: "Qx7 Ahn", tags: "Person Secret", text: "Qx7 forebear."},
			{title: "Sweep Vater", tags: "Person", parent: "[[Qx7 Ahn]]", text: "A father."},
			{title: "Sweep Enkel", tags: "Person", parent: "[[Sweep Vater]]", ancestor: "[[Qx7 Ahn]]", text: "A grandson."},
			{title: "Sweep Altmeister", tags: "Person", leader: "[[Sweep Gilde]]", date: "1300/1340", text: "A late master."},
			// ... an alliance of the dead (relations/deadactive)
			{title: "Sweep Gefallener", tags: "Person", date: "1300/1340", alliance: "[[Qx7 Orden]]", text: "A fallen ally."},
			// Quests: a quest tagged Secret with a marker in an open section (the marker is hidden
			// with it), a rumour whose only marker stands in a locked section, and the end of an
			// open rumour in that locked section - hub, cards, history and the event leave them out;
			// A secret on every hub and behind every relation field (the test "the fixtures reach
			// every hub and every relation field" names what is missing)
			{title: "Qx7 Axt", tags: "Artifact Secret", text: "Qx7 axe."},
			{title: "Qx7 Buch", tags: "Item Book Secret", text: "Qx7 book."},
			{title: "Qx7 Trank", tags: "Item Consumable Secret", text: "Qx7 potion."},
			{title: "Qx7 Schild", tags: "Item Equipment Secret", text: "Qx7 shield."},
			{title: "Qx7 Erz", tags: "Material Secret", location: "Baile", text: "Qx7 ore."},
			{title: "Qx7 Gott", tags: "Deity Secret", text: "Qx7 god."},
			{title: "Sweep Hauptmann", tags: "Person", officer: "[[Qx7 Orden]]", under: "[[Qx7 Vogt]]", mentor: "[[Qx7 Meister]]",
				patron: "[[Qx7 Gott]]", spouse: "[[Qx7 Feind]]", text: "A captain."},
			{title: "Sweep Pakt", tags: "Organisation", alliance: "[[Qx7 Orden]]", text: "A pact."},
			{title: "Sweep Fehde", tags: "Organisation", conflict: "[[Qx7 Orden]]", text: "A feud."},
			{title: "Sweep Ring", tags: "Artifact", owner: "[[Qx7 Feind]]", creator: "[[Qx7 Meister]]", text: "A ring."},
			{title: "Sweep Zauber", tags: "Spell", component: "[[Qx7 Erz]]", text: "A spell."},
			{title: "Sweep Liste", tags: "Information", list: "[[Qx7 Akte]] [[Sweep Ring]]", text: "A list."},
			// the locked rumour mentions Sweep Bund: its graph, list and switches leave it out too
			{title: "Qx7 Plan", tags: "Quest Secret", text: "Qx7 planning."},
			{title: "Sweep Questzug", tags: "Event Frigg", date: "1351-09-01, 1399-03-01",
				text: "<<date>>\n\n<<quest \"Sweep Gerücht\">>Open rumour.\n\n<<quest \"Qx7 Plan\">>Qx7 marker text.\n\n<<secret>><<date>>\n\n<<quest \"Sweep Gerücht\" status:\"complete\">><<quest \"Qx7 Faden\">>Qx7 hidden thread at [[Sweep Bund]]."},
			// Opened anyway: a locked tiddler with nothing (what every other one is compared with),
			// a locked former player character with a player, a date, a location and an image
			{title: "Qx7 Leer", tags: "Secret"},
			{title: "Qx7 Alt", tags: "Person Secret", player: "Qx7spieler", date: "1399-01-01", location: "Town", image: "Qx7alt.jpg", text: "Qx7 old."},
			// A locked active player character: the hub Player, its cards, the pills of the player characters
			{title: "Fr9 Brief", tags: "Information Frigg Secret", text: "Fr9 letter."},
			{title: "Qx7 Held", tags: "Player Secret", player: "Qx7held", image: "Qx7held.jpg", text: "Qx7 hero."},
			// An entry of a content package included only because a locked tiddler names it
			// (modules/content-include.js, INCLUDED below): its page tells nothing of who names it
			{title: "Qx7 Späher", tags: "Person Secret", creature: "[[Sweep Paketwolf]]", text: "Qx7 scout."},
			{title: "$:/graph/Sweep", type: "application/json", text: "{}",
				template: "$:/plugins/tiddlyrpg-core/graph/templates/trpg-graph", filter: "[!is[system]]", "edges.functions": "links"}
		],
		TABS = [
			{relations: "list", events: "list"},
			{relations: "graph", events: "timeline"}
		],
		DEFAULTS = TABS[0],
		INCLUDED = {"Sweep Paketwolf": {title: "Sweep Paketwolf", tags: ["Creature"], text: "A wolf of a package."}};

	test.before(function() {
		// With a date of change, so the tab Recent of the sidebar lists them
		fixtures.forEach(function(fields) { h.add(wiki, Object.assign({modified: "20261020000000000"}, fields)); });
		h.include(wiki, INCLUDED);
	});

	test.after(function() {
		fixtures.forEach(function(fields) { wiki.deleteTiddler(fields.title); });
		h.include(wiki, {});
		setTabs(DEFAULTS);
	});

	// What a reader sees of the HTML: text, tooltips, links - not the classes and data attributes
	// the core puts every tag in (the published HTML holds everything anyway)
	function seen(html) {
		return html.replace(/\s(class|style|data-[\w-]+)="[^"]*"/g, "");
	}

	// The tabs h.view opens per tiddler (h.tabs); h.graph renders the view of a title after h.view
	// has set them
	function setTabs(tabs) {
		h.tabs = Object.assign({}, tabs);
	}

	// Everything a reader of <view> can reach, as [{where, text}] - as in a browser, so the map of a
	// location renders too
	function sweep(view) {
		return h.inBrowser(wiki, function() {
			return inView(view, reach);
		});
	}

	// The text of a tiddler without its title, plain and as in a link
	function withoutTitle(text, title) {
		return text.split(title).join("").split(encodeURIComponent(title)).join("");
	}

	function reach() {
		var out = [],
			titles = f("[all[shadows+tiddlers]!is[system]!is[draft]] :filter[trpgvisible[]]"),
			locked = f("[all[tiddlers]!is[system]!is[draft]] -[trpgvisible[]]");
		TABS.forEach(function(tabs) {
			setTabs(tabs);
			titles.forEach(function(title) {
				var vars = {currentTiddler: title, storyTiddler: title};
				out.push({where: title, text: seen(h.view(wiki, title))});
				// The graphs in the view (relations, map) with labels and tooltips
				out.push({where: title + " (graphs)", text: JSON.stringify(h.graph(wiki, "<$transclude $tiddler=\"$:/core/ui/ViewTemplate\" mode=\"block\"/>", vars))});
			});
			// Opened anyway (a link from outside, the address bar): the graphs of a tiddler the
			// view does not see (its text: the test "opened anyway" below)
			locked.forEach(function(title) {
				var vars = {currentTiddler: title, storyTiddler: title};
				out.push({where: title + " (opened, graphs)", text: withoutTitle(JSON.stringify(h.graph(wiki, "<$transclude $tiddler=\"$:/core/ui/ViewTemplate\" mode=\"block\"/>", vars)), title)});
			});
		});
		setTabs(DEFAULTS);
		f("[all[shadows+tiddlers]prefix[$:/graph/]]").forEach(function(title) {
			out.push({where: title, text: JSON.stringify(h.graph(wiki, "<$graph.view $tiddler=\"" + title + "\"/>"))});
		});
		["first-search-filter", "second-search-filter"].forEach(function(field) {
			out.push({where: "search " + field, text: h.render(wiki, "text/plain", "<$let userInput=\"" + WORD + "\"><$list filter={{$:/core/ui/DefaultSearchResultList!!" + field + "}}><<currentTiddler>>|</$list></$let>")});
		});
		out.push({where: "sidebar", text: seen(h.render(wiki, "text/html", "<$transclude $tiddler=\"$:/plugins/tiddlyrpg-core/ui/sidebar\" $mode=\"block\"/>"))});
		out.push({where: "sidebar recent", text: h.render(wiki, "text/plain", "{{$:/plugins/tiddlyrpg-core/ui/sidebar-recent}}")});
		out.push({where: "ControlPanel License", text: seen(h.render(wiki, "text/html", "{{$:/plugins/tiddlyrpg-core/ui/controlpanel-license}}"))});
		// The editor: the list of the picker (editor/procedures trpg.picker-list) for every field
		// of the form, the quests and rumours and the locations of a link to a spot - its hits
		// with the path of a location, a new name and the names written almost alike - typed: the
		// word, two names one letter off a secret, an open place within a locked one; what an item
		// copies values from (Qx7 Klinge has values); the spots of each location (link to a spot),
		// the player characters (lock, party), (+ on the hubs is in the view of each hub)
		h.add(wiki, {title: "$:/temp/sweep/open", text: "yes"});
		var newName = f("[[Editor/Picker/New]trpgtranslate[]]")[0];
		f("[trpgformknown[]]").map(function(field) {
			return "[[" + field + "]relationcandidates[]]";
		}).concat(["[questnames[]]", "[all[tiddlers]tag[Location]!is[draft]]", "[[Sweep Frost]trpgcopysources[]]"]).forEach(function(candidates) {
			var text = [WORD, "Qx7 Fadn", "Qx7 Akt", "Sweep Nische"].map(function(typed) {
				h.add(wiki, {title: "$:/temp/sweep/typed", text: typed});
				// The pill of a new name repeats what the reader typed
				return seen(h.render(wiki, "text/html", "<$let trpg-pick-open=\"$:/temp/sweep/open\" trpg-pick-store=\"$:/temp/sweep/typed\" trpg-pick-selected=\"$:/temp/sweep/selected\" trpg-pick-free=\"yes\" trpg-candidates=\"" + candidates + "\"><$transclude $variable=\"trpg.picker-list\"/></$let>"))
					.split("<span role=\"option\" title=\"" + newName + "\">" + typed + "</span>").join("");
			}).join("|");
			out.push({where: "picker " + candidates, text: text});
		});
		wiki.deleteTiddler("$:/temp/sweep/open");
		wiki.deleteTiddler("$:/temp/sweep/typed");
		// The dropdown of every tag pill (templates/tag), opened: qualify gives the bare state
		f("[all[shadows+tiddlers]!is[system]tags[]] :filter[trpgvisible[]]").forEach(function(tag) {
			h.add(wiki, {title: "$:/state/popup/tag", text: "(0,0,0,0)"});
			out.push({where: "tag dropdown " + tag, text: seen(h.render(wiki, "text/html", "\\define qualify(title) $title$\n<$tiddler tiddler=\"" + tag + "\">{{||$:/plugins/tiddlyrpg-core/templates/tag}}</$tiddler>"))});
		});
		wiki.deleteTiddler("$:/state/popup/tag");
		out.push({where: "spots of the locations", text: h.render(wiki, "text/plain", "<$list filter=\"[all[tiddlers]tag[Location]]\" variable=\"place\"><$list filter=\"[<place>spots[]]\"><<currentTiddler>>|</$list></$list>")});
		out.push({where: "player characters", text: seen(h.render(wiki, "text/html", "<$transclude $variable=\"trpg.charpills\" tiddler=\"$:/temp/sweep\" field=\"names\"/>"))});
		// The dropdown of the button Section (editor/toolbar/section): the menu of the kinds of the
		// ruleset, the name of the kind chosen, a section at the cursor
		var section = function() {
			return seen(h.render(wiki, "text/html", "{{||$:/plugins/tiddlyrpg-core/editor/toolbar/section-dropdown}}", {targetTiddler: "Draft of 'Sweep'"}));
		};
		out.push({where: "section menu", text: section()});
		h.add(wiki, {title: "$:/temp/tiddlyrpg-core/editor/input/Draft of 'Sweep'/section", text: "effect"});
		out.push({where: "section name", text: section()});
		h.add(wiki, {title: "$:/temp/tiddlyrpg-core/editor/probe/Draft of 'Sweep'", type: "application/json",
			text: JSON.stringify({kind: "section", form: "short", selection: false, params: {name: "Sweep"}, section: "effect"})});
		out.push({where: "section at the cursor", text: section()});
		wiki.deleteTiddler("$:/temp/tiddlyrpg-core/editor/input/Draft of 'Sweep'/section");
		wiki.deleteTiddler("$:/temp/tiddlyrpg-core/editor/probe/Draft of 'Sweep'");
		return out;
	}

	// The places of items that hold one of words, with the text around it
	function leaks(items, words) {
		return items.filter(function(item) {
			return words.some(function(word) { return item.text.indexOf(word) !== -1; });
		}).map(function(item) {
			var at = Math.min.apply(null, words.map(function(word) { return item.text.indexOf(word); }).filter(function(at) { return at !== -1; }));
			return item.where + ": …" + item.text.substring(Math.max(0, at - 80), at + 40) + "…";
		});
	}

	// The sweep finds only what its fixtures hold: a new hub or a new relation field without a
	// secret here would pass it unseen
	test("the fixtures reach every hub and every relation field", function() {
		var hubs = Array.from(wiki.filterTiddlers("[all[shadows+tiddlers]tag[Index]has[color]!match[Index]]")).filter(function(hub) {
				return !h.filter(wiki, "[<hub>trpghubentries[]prefix[" + WORD + "]]", {hub: hub}).length;
			}),
			// fields only: the function edges (rules, links, spots, transcludes) come from other data
			fields = Array.from(h.filter(wiki, "[relationtypes[]] -rules -links -spots -transcludes")).filter(function(field) {
				return !fixtures.some(function(fixture) {
					return fixture[field] !== undefined && (fixture.title.indexOf(WORD) === 0 || String(fixture[field]).indexOf(WORD) !== -1);
				});
			});
		assert.deepEqual({hubs: hubs, fields: fields}, {hubs: [], fields: []});
	});

	test("public: no word of a secret anywhere", function() {
		assert.deepEqual(leaks(sweep("public"), [WORD, YEAR, FRIGG]), []);
	});

	// A secret of Frigg (Fr9 Brief) shows to Anna, who plays Frigg, and to no other: Erik plays Sweep Kämpe
	test("a player: the secrets of their character, no other", function() {
		var anna = sweep("player:Anna");
		assert.deepEqual(leaks(anna, [WORD, YEAR]), []);
		assert.ok(leaks(anna, [FRIGG]).length > 0);
		assert.deepEqual(leaks(sweep("player:Erik"), [WORD, YEAR, FRIGG]), []);
	});

	// A tiddler the view does not see, opened anyway (a link from outside, the address bar), shows
	// its title and nothing else: without its title it looks like Qx7 Leer, which has nothing
	test("public: a tiddler the view does not see, opened anyway, shows its title and nothing else", function() {
		h.inBrowser(wiki, function() {
			inView("public", function() {
				var shown = function(title) {
						return withoutTitle(seen(h.view(wiki, title)), title).replace(/\s+/g, " ");
					},
					blank = shown("Qx7 Leer"),
					locked = f("[all[tiddlers]!is[system]!is[draft]] -[trpgvisible[]]");
				assert.ok(locked.length > 30, locked.length);
				locked.forEach(function(title) {
					assert.equal(shown(title), blank, title);
				});
			});
		});
	});

	// What the rest tells: the name of a locked tiddler, typed into a picker, is a new name in the
	// public view - were it not offered, its absence would tell the name is taken
	test("picker: the name of a locked tiddler typed is a new name in the public view, known to the DM", function() {
		var picker = function() {
			return h.render(wiki, "text/html", "<$let trpg-pick-open=\"$:/temp/sweep/open\" trpg-pick-store=\"$:/temp/sweep/typed\" trpg-pick-free=\"yes\" trpg-candidates=\"[[bond]relationcandidates[]]\"><$transclude $variable=\"trpg.picker-list\"/></$let>");
		};
		h.add(wiki, {title: "$:/temp/sweep/open", text: "yes"});
		h.add(wiki, {title: "$:/temp/sweep/typed", text: "Qx7 Akte"});
		try {
			var newName = f("[[Editor/Picker/New]trpgtranslate[]]")[0];
			assert.ok(inView("public", picker).indexOf("title=\"" + newName + "\">Qx7 Akte</span>") !== -1);
			assert.ok(picker().indexOf(newName) === -1);
		} finally {
			wiki.deleteTiddler("$:/temp/sweep/open");
			wiki.deleteTiddler("$:/temp/sweep/typed");
		}
	});

	test("the DM: the messages name the locked tiddlers, so the sweep reaches them", function() {
		var texts = function(title) {
			return h.checks(wiki, title).map(function(message) { return message.id + " " + message.text; }).join("\n");
		};
		var wache = texts("Sweep Wache");
		["relations/symmetric", "relations/included", "locations/tag"].forEach(function(id) {
			assert.match(wache, new RegExp(id + " .*Qx7"), id);
		});
		assert.match(texts("Sweep Kind"), /relations\/siblings .*Qx7 Bruder/);
		assert.match(texts("Sweep Lehrling"), /relations\/parent .*Qx7 Pfad/);
		assert.match(texts("Sweep Gilde"), /relations\/leaders .*Qx7 Meister/);
		assert.match(texts("Sweep Ehemals"), /relations\/former .*Qx7 Orden/);
		assert.match(texts("Sweep Vetter"), /relations\/family .*Qx7 Bruder/);
		assert.match(texts("Sweep Enkel"), /relations\/ancestor .*Qx7 Ahn/);
		assert.match(texts("Sweep Altmeister"), /relations\/deadleader .*Qx7 Meister/);
		assert.match(texts("Sweep Gefallener"), /relations\/deadactive .*Qx7 Orden/);
		assert.match(texts("Sweep Regeln"), /links\/missing .*Qx7 Lücke/);
		assert.match(texts("Sweep Regeln"), /spots\/similar .*Qx7 Akt/);
	});

	test("the DM: every secret shows, so the sweep reaches them", function() {
		var items = sweep("dm"),
			all = items.map(function(item) { return item.text; }).join("\n");
		// Every channel beside the tiddlers shows a secret to the DM, so its leaving out in the public
		// view is tested - the sidebar aside (its tab Recent is a channel of its own) and the
		// licenses, which hold no title
		var channels = items.filter(function(item) {
			return /^(\$:\/graph\/|search |sidebar recent|picker |spots |player characters)/.test(item.where);
		});
		assert.ok(channels.length > 30, channels.length);
		channels.forEach(function(item) {
			assert.ok(item.text.indexOf(WORD) !== -1, item.where);
		});
		["Qx7 Akte", "Qx7 Ort", "Qx7 Fest", "Qx7 Kammer", "Qx7 Nacht", "Qx7 inline", "Qx7 room", "Qx7rule", "Qx7dmg", "Qx7cap", "1399 Qx7", "Qx7src",
			"Qx7zwei", "Qx7plan", "Qx7b", "Qx7m2", "Qx7pic2", "Qx7 Plan", "Qx7 planning", "Qx7 marker text", "Qx7 Faden", "Qx7 hidden thread",
			"Qx7 Vogt", "Qx7 Bande", "Qx7 Keller", "Qx7 Pferd", "Qx7rar", "Qx7ac", "Qx7selten", "Qx7schwer", "Qx7 Art", "Qx7 Hammer", "Qx7 Bann", "Qx7 Wolf", "Qx7 Volk", "Qx7 Kater", "Qx7 Pfad", "Qx7 Sippe", "Qx7 Gabe", "Qx7 Talent", "Qx7 Zunge", "Qx7 Regel", "Qx7 Kunst", "Qx7 old", "Qx7spieler", "Qx7alt", "Qx7 Held", "Qx7 hero", "Qx7held", YEAR].forEach(function(word) {
			assert.ok(all.indexOf(word) !== -1, word);
		});
	});

	// The headings of the relation list of a location as text: "Kontrolle · 1|Anwesend · 1|..."
	function burg() {
		var html = h.render(wiki, "text/html", "<$transclude $tiddler=\"$:/plugins/tiddlyrpg-core/viewtemplates/relations/list\" mode=\"block\"/>", {self: "Sweep Burg", currentTiddler: "Sweep Burg"});
		return {
			html: html,
			headings: (html.match(/<div class="trpg-relations-group">[^<]*<span class="trpg-relations-count">[^<]*<\/span><\/div>/g) || []).map(function(heading) {
				return heading.replace(/<[^>]+>/g, "");
			}).join("|")
		};
	}

	test("relation list of a location: what the view does not see leaves no pill, no number, no empty group, no arrow", function() {
		var dm = burg(),
			pub = inView("public", burg);
		assert.equal(dm.headings, "Kontrolle · 1|Einfluss · 1|Anwesend · 1|Orte · 2|Anwesend · 1");
		assert.match(dm.html, /<details class="trpg-tree"><summary>.*?>Sweep Stall<\/span><\/a><\/span><span class="trpg-tree-count">\(1\)<\/span>/);
		assert.equal(pub.headings, "Anwesend · 1|Orte · 1");
		assert.match(pub.html, /<div class="trpg-tree-leaf">.*?>Sweep Stall<\/span>/, "the stable: a leaf, no arrow, no number");
		assert.ok(pub.html.indexOf("<details") === -1 && pub.html.indexOf(WORD) === -1, pub.html);
	});
});
