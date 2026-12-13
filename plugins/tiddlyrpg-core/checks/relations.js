/*\
title: $:/plugins/tiddlyrpg-core/checks/relations.js
type: application/javascript
module-type: trpg-check
created: 20261015194805000
modified: 20261213163354846

Checks of the relation fields (the types of modules/relations.js; modules/checks.js runs them).
The field types come from their configs ($:/config/flibbles/graph/edges/fields/*), so a new type
is checked without a change here - except tags and list, the fields of TiddlyWiki itself that
tw5-graph draws as well: they are no relations.

  relations/missing     error: a relation field names a tiddler that does not exist; for
                        location with the spot of that name, if there is one (a tiddler with
                        the name of the spot joins it). Not for an entry of a content package
                        the relation may name (modules/content.js forRelation: base: Warhammer
                        of the SRD) - the DM takes it when they want, the link offers it
  relations/included    hint: an entry that another field to the same target includes
                        (tiddlyrpg-implies: member or officer next to leader, ancestor next to
                        parent) - it is neither drawn nor listed
  relations/former      error: former names a target that member, a type that includes member
                        (officer, leader: tiddlyrpg-implies) or owner names as well - a member or a
                        former member, an owner or a former one
  relations/symmetric   hint: a symmetric type (tiddlyrpg-symmetric: spouse, sibling, family,
                        alliance, bond, conflict, enmity) that the other side has and this one not
  relations/siblings    hint: a child of the same parent without sibling between the two - true
                        siblings, half siblings or deliberately without
  relations/family      hint: family next to another family relation of the same pair (parent,
                        ancestor, spouse, sibling in either direction)
  relations/ancestor    hint: an ancestor the line of parents already reaches over a generation
                        of its own - the line or the ancestor may go
  relations/parent      error: a holder of a tree (tiddlyrpg-tree: classes, folk) names an entry
                        that belongs to others, but none of them - a subclass without its class,
                        a subfolk without its folk (the parents of an entry of a content package
                        from the entry); fix: add the parent when there is one. Error at an
                        entry whose parents lead back to itself (a cycle: no entry of it has
                        a top, modules/relations.js cycle())
  relations/leaders     hint: an organisation led by several living tiddlers - a council is
                        fine (switch it off with trpg-noinfo), else one too many
  relations/deadleader  hint: a dead tiddler (date ends) that leads something (field leader)
                        that a living tiddler leads as well - there is a successor, so the dead
                        one is only a member now (of a location: no entry at all). A dead leader
                        without successor stays leader: none chosen yet, or the organisation died
                        with them. Death ends no membership
  relations/deadactive  hint: an active relation with a dead or ended side (this tiddler or the
                        target, date ends) - a symmetric type that includes a symmetric type
                        (alliance includes bond, conflict includes enmity): who is gone no longer
                        acts, the passive one is left. Fix: the entry moves to the included type
                        (saving writes the other end)

A message that names another tiddler is left out for a view that does not see it.

\*/

"use strict";

var relations = require("$:/plugins/tiddlyrpg-core/modules/relations.js"),
	visibility = require("$:/plugins/tiddlyrpg-core/modules/visibility.js"),
	spots = require("$:/plugins/tiddlyrpg-core/modules/spots.js"),
	dates = require("$:/plugins/tiddlyrpg-core/modules/dates.js"),
	content = require("$:/plugins/tiddlyrpg-core/modules/content.js");

var FAMILY = ["parent","ancestor","spouse","sibling"],
	CORE_FIELDS = ["tags","list"];

function list(wiki,title,field) {
	var tiddler = wiki.getTiddler(title);
	return tiddler ? $tw.utils.parseStringArray(tiddler.fields[field] || "") || [] : [];
}

function exists(wiki,title) {
	return wiki.tiddlerExists(title) || wiki.isShadowTiddler(title);
}

// The relation types that are fields
function fieldTypes(wiki) {
	var all = relations.types(wiki);
	return Object.keys(all).sort().filter(function(name) {
		return all[name].kind === "field" && CORE_FIELDS.indexOf(name) === -1;
	}).map(function(name) {
		return all[name];
	});
}

function dead(wiki,title) {
	var tiddler = wiki.getTiddler(title);
	return !!tiddler && !tiddler.hasTag("Event") && dates.parse(tiddler.fields.date || "").ended;
}

function others(wiki,title) {
	var tiddler = wiki.getTiddler(title);
	return !!tiddler && !tiddler.isDraft();
}

exports.rules = [
	{
		id: "relations/missing",
		run: function(wiki,title,view) {
			var messages = [];
			$tw.utils.each(fieldTypes(wiki),function(type) {
				$tw.utils.each(list(wiki,title,type.name),function(target) {
					if(exists(wiki,target) || content.forRelation(wiki,type.name,target)) {
						return;
					}
					// A spot of that name the view sees, at a location it sees
					var places = type.name === "location" ? (spots.index(wiki).names[target] || []).filter(function(place) {
						return visibility.visible(wiki,place,view) && spots.visibleSpots(wiki,place,view).some(function(spot) {
							return spot.plain === target;
						});
					}) : [];
					messages.push(places.length ?
						{level: "error", key: "Check/Relations/MissingSpot", params: {field: type.name, target: target, place: places[0]}} :
						{level: "error", key: "Check/Relations/Missing", params: {field: type.name, target: target},
							fix: {kind: "create", title: target, type: type.name === "location" ? "Location" : ""}});
				});
			});
			return messages;
		}
	},
	{
		id: "relations/included",
		run: function(wiki,title,view) {
			var all = relations.types(wiki),
				messages = [];
			$tw.utils.each(fieldTypes(wiki),function(type) {
				$tw.utils.each(relations.targets(wiki,type.name,title),function(target) {
					$tw.utils.each(type.impliedBy,function(other) {
						if(all[other] && all[other].kind === "field" && relations.targets(wiki,other,title).indexOf(target) !== -1 &&
							visibility.visible(wiki,target,view)) {
							messages.push({level: "hint", key: "Check/Relations/Included", params: {field: type.name, other: other, target: target},
								fix: {kind: "remove", field: type.name, value: target}});
						}
					});
				});
			});
			return messages;
		}
	},
	{
		id: "relations/former",
		run: function(wiki,title,view) {
			var former = list(wiki,title,"former"),
				member = relations.types(wiki).member,
				fields = ["member","owner"].concat(member ? member.impliedBy : []),
				messages = [];
			if(!former.length) {
				return messages;
			}
			$tw.utils.each(fields,function(field) {
				$tw.utils.each(relations.targets(wiki,field,title),function(target) {
					if(former.indexOf(target) !== -1 && visibility.visible(wiki,target,view)) {
						messages.push({level: "error", key: "Check/Relations/Former", params: {field: field, target: target}});
					}
				});
			});
			return messages;
		}
	},
	{
		id: "relations/symmetric",
		run: function(wiki,title,view) {
			var messages = [];
			$tw.utils.each(fieldTypes(wiki),function(type) {
				if(!type.symmetric) {
					return;
				}
				var own = list(wiki,title,type.name);
				$tw.utils.each(wiki.findListingsOfTiddler(title,type.name),function(other) {
					if(other !== title && own.indexOf(other) === -1 && others(wiki,other) && visibility.visible(wiki,other,view)) {
						messages.push({level: "hint", key: "Check/Relations/Symmetric", params: {field: type.name, other: other},
							fix: {kind: "add", field: type.name, value: other}});
					}
				});
			});
			return messages;
		}
	},
	{
		id: "relations/siblings",
		run: function(wiki,title,view) {
			var own = list(wiki,title,"sibling"),
				seen = {},
				messages = [];
			$tw.utils.each(list(wiki,title,"parent"),function(parent) {
				$tw.utils.each(wiki.findListingsOfTiddler(parent,"parent"),function(child) {
					if(child === title || seen[child] || own.indexOf(child) !== -1 || list(wiki,child,"sibling").indexOf(title) !== -1 ||
						!others(wiki,child) || !visibility.visible(wiki,child,view) || !visibility.visible(wiki,parent,view)) {
						return;
					}
					seen[child] = true;
					messages.push({level: "hint", key: "Check/Relations/Siblings", params: {other: child, parent: parent}});
				});
			});
			return messages;
		}
	},
	{
		id: "relations/family",
		run: function(wiki,title,view) {
			return list(wiki,title,"family").filter(function(other) {
				return visibility.visible(wiki,other,view) && FAMILY.some(function(field) {
					return list(wiki,title,field).indexOf(other) !== -1 || list(wiki,other,field).indexOf(title) !== -1;
				});
			}).map(function(other) {
				return {level: "hint", key: "Check/Relations/Family", params: {other: other}, fix: {kind: "remove", field: "family", value: other}};
			});
		}
	},
	{
		id: "relations/ancestor",
		run: function(wiki,title,view) {
			var ancestors = list(wiki,title,"ancestor");
			if(!ancestors.length) {
				return [];
			}
			// The line of parents from two generations up, each once
			var reached = Object.create(null),
				level = list(wiki,title,"parent"),
				seen = Object.create(null);
			seen[title] = true;
			for(var depth = 1; level.length; depth++) {
				var next = [];
				$tw.utils.each(level,function(parent) {
					if(seen[parent]) {
						return;
					}
					seen[parent] = true;
					if(depth > 1) {
						reached[parent] = true;
					}
					next = next.concat(list(wiki,parent,"parent"));
				});
				level = next;
			}
			return ancestors.filter(function(ancestor) {
				return reached[ancestor] && visibility.visible(wiki,ancestor,view);
			}).map(function(ancestor) {
				return {level: "hint", key: "Check/Relations/Ancestor", params: {other: ancestor}};
			});
		}
	},
	{
		id: "relations/parent",
		run: function(wiki,title,view) {
			var messages = [];
			$tw.utils.each(fieldTypes(wiki),function(type) {
				if(!type.tree) {
					return;
				}
				if(!relations.holder(wiki,type.name,title)) {
					var cycle = relations.cycle(wiki,type.name,title);
					if(cycle && cycle.every(function(t) { return visibility.visible(wiki,t,view); })) {
						messages.push({level: "error", key: "Check/Relations/Cycle", params: {field: type.name, path: cycle.join(" → ")}});
					}
					return;
				}
				var named = list(wiki,title,type.name);
				$tw.utils.each(named,function(entry) {
					var parents = relations.parents(wiki,type.name,entry).filter(function(p) { return p !== entry; });
					if(!parents.length || parents.some(function(p) { return named.indexOf(p) !== -1; }) ||
						![entry].concat(parents).every(function(t) { return visibility.visible(wiki,t,view); })) {
						return;
					}
					var message = {level: "error", key: "Check/Relations/Parent", params: {field: type.name, target: entry, parents: parents.join(", ")}};
					if(parents.length === 1) {
						message.fix = {kind: "add", field: type.name, value: parents[0]};
					}
					messages.push(message);
				});
			});
			return messages;
		}
	},
	{
		id: "relations/leaders",
		run: function(wiki,title,view) {
			var tiddler = wiki.getTiddler(title);
			if(!tiddler || !tiddler.hasTag("Organisation")) {
				return [];
			}
			var leaders = wiki.findListingsOfTiddler(title,"leader").filter(function(leader) {
				return others(wiki,leader) && !dead(wiki,leader) && visibility.visible(wiki,leader,view);
			}).sort();
			return leaders.length > 1 ? [{level: "hint", key: "Check/Relations/Leaders", params: {leaders: leaders.join(", ")}}] : [];
		}
	},
	{
		id: "relations/deadleader",
		run: function(wiki,title,view) {
			if(!dead(wiki,title)) {
				return [];
			}
			var messages = [];
			$tw.utils.each(list(wiki,title,"leader"),function(target) {
				var successors = wiki.findListingsOfTiddler(target,"leader").filter(function(other) {
					return other !== title && others(wiki,other) && !dead(wiki,other) && visibility.visible(wiki,other,view);
				}).sort();
				if(successors.length && visibility.visible(wiki,target,view)) {
					var place = wiki.getTiddler(target);
					messages.push({level: "hint", key: place && place.hasTag("Location") ? "Check/Relations/DeadLeaderPlace" : "Check/Relations/DeadLeader",
						params: {target: target, successors: successors.join(", ")}});
				}
			});
			return messages;
		}
	},
	{
		id: "relations/deadactive",
		run: function(wiki,title,view) {
			var all = relations.types(wiki),
				gone = dead(wiki,title),
				messages = [];
			$tw.utils.each(fieldTypes(wiki),function(type) {
				// The passive type an active one includes: both symmetric
				var passive = type.symmetric && type.implies.filter(function(name) {
					return all[name] && all[name].kind === "field" && all[name].symmetric;
				})[0];
				if(!passive) {
					return;
				}
				$tw.utils.each(list(wiki,title,type.name),function(target) {
					if(target === title || !(gone || dead(wiki,target)) || !visibility.visible(wiki,target,view)) {
						return;
					}
					messages.push({level: "hint", key: gone ? "Check/Relations/DeadActive" : "Check/Relations/DeadActiveTarget",
						params: {field: type.name, to: passive, target: target},
						fix: {kind: "move", field: type.name, to: passive, value: target}});
				});
			});
			return messages;
		}
	}
];
