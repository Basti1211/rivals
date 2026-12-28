import test from "node:test";
import assert from "node:assert/strict";
import {
  activityGroups, activityHierarchy, activityLegend, activityMatrix, activityTracks, bestRank, bucketByTime,
  groupMoments, matchesActivityPath, rankPosition,
} from "../src/ui/flex-layout/components/visualizations/SearchLines2/layeredTimeline.ts";

import {buildOverlayGroups} from "../src/ui/flex-layout/components/visualizations/SearchLines2/timelineOverlayGroups.ts";

const node = (Name, ...Children) => ({Name, Children, Visualize: false});
const selected = (Name, ...children) => ({...node(Name, ...children), Visualize: true});
const hierarchy = activityHierarchy([
  selected("Formulation", node("Text Input", node("keypressTextQuery")), node("selectImage")),
  selected("Querying", node("textQuery"), node("loadVideoSummary")),
  selected("Browsing", node("interHover")),
], new Map(["Formulation", "Querying", "Browsing"].map(name => [JSON.stringify([name]), name])));

const events = [
  {timestamp: 1500, action: "keypressTextQuery", abstract_type: "Formulation", frameRank: 17},
  {timestamp: 1500, action: "interHover", abstract_type: "Browsing", frameRank: 17},
  {timestamp: 1500, action: "interHover", abstract_type: "Browsing", frameRank: 17},
  {timestamp: 1500, action: "textQuery", abstract_type: "Querying", frameRank: 0, videoRank: 5},
  {timestamp: 2800, action: "loadVideoSummary", abstract_type: "Querying", frameRank: null},
];
const band = {
  hierarchy,
  interactions: events,
  submissions: [{timestamp: 2800, status: -1}, {timestamp: 3000, status: 1}],
  overlays: new Map(),
  overlooks: new Set([events[1]]),
};

test("same-time interactions, answers and submission-only timestamps remain inspectable", () => {
  const moments = groupMoments(band);
  assert.deepEqual(moments.map(m => m.timestamp), [1500, 2800, 3000]);
  assert.equal(moments[0].events.length, 4);
  assert.equal(moments[0].overlook, true);
  assert.equal(bestRank(moments[0].events, "frameRank"), 0);
  assert.equal(bestRank(moments[0].events, "videoRank"), 5);
  assert.equal(bestRank(moments[1].events, "frameRank"), null);
  assert.equal(moments[1].answers[0].status, -1);
  assert.equal(moments[2].answers[0].status, 1);
});

test("rank runs from 0 at the bottom to 1000 at the top and only caps plotted values", () => {
  assert.equal(rankPosition(0), 1);
  assert.equal(rankPosition(1000), 0);
  assert.ok(rankPosition(100) < rankPosition(10));
  const rank = bestRank([{frameRank: 1500}], "frameRank");
  assert.equal(rank, 1500);
  assert.equal(rankPosition(rank), 0);
});

test("lanes follow the user's hierarchy order and the backend's selected abstraction", () => {
  assert.deepEqual(activityTracks(band).map(t => [t.label, t.events.length]), [
    ["Formulation", 1], ["Querying", 2], ["Browsing", 2],
  ]);
  const interactions = [{...events[0], abstract_type: "Text Input"}, ...events.slice(1)];
  assert.deepEqual(activityTracks({...band, interactions}).map(t => t.label), ["Text Input", "Querying", "Browsing"]);
  assert.deepEqual(activityGroups(interactions).get("Querying"), [events[3], events[4]]);
});

test("matching overlay paths respects each system's parent for the same action", () => {
  const second = activityHierarchy([node("Browsing", node("selectImage"))], new Map());
  const event = {action: "selectImage", abstract_type: "Formulation"};
  assert.equal(matchesActivityPath(hierarchy, event, ["Browsing"], true), false);
  assert.equal(matchesActivityPath(hierarchy, event, ["Formulation"], true), true);
  assert.equal(matchesActivityPath(second, {...event, abstract_type: "Browsing"}, ["Browsing"], true), true);
  assert.equal(matchesActivityPath(hierarchy, events[0], ["Formulation", "Text Input"], false), false);
  assert.equal(matchesActivityPath(hierarchy, events[0], ["Formulation", "Text Input"], true), true);
});

test("unmapped actions retain their labels and overlays never duplicate primary lanes", () => {
  const raw = {action: "customVideoQuery", abstract_type: "customVideoQuery"};
  const overlays = new Map([["Querying", [events[3], events[4]]], ["Text Input", [events[0]]]]);
  const tracks = activityTracks({...band, interactions: [...events, raw], overlays});
  assert.deepEqual(tracks.filter(t => t.extra).map(t => t.label), ["Text Input"]);
  assert.equal(tracks.filter(t => !t.extra).reduce((n, t) => n + t.events.length, 0), 6);
  assert.deepEqual(tracks.find(t => t.label === raw.action).events, [raw]);
});

test("time bins include the final boundary without inventing a trailing bin", () => {
  const bins = bucketByTime([...events, ...band.submissions], 1000, 2000, 1000);
  assert.deepEqual([...bins.values()].map(items => items.length), [4, 3]);
  assert.equal(bucketByTime(events, 1000, 2000, 3000).size, 1);
});

function browsingData(splitPraK, splitExquisitor) {
  function user(user, split, hover, play) {
    const parent = split ? node : selected;
    const child = split ? selected : node;
    return {user, hierarchy: [
      parent("Browsing",
        child("Browsing Candidates", node(hover), {...node("cancelled"), Cancelled: true}),
        child("Video Browse", node("Video Player", node(play)))),
      selected("Querying", node("textQuery")),
    ]};
  }
  const users = [user("prak", splitPraK, "interHover", "videoPause"),
    user("exquisitor", splitExquisitor, "imgHoverEnter", "videoInteraction")];
  return {users: {users}, interactions: users.map(({user}) => ({user}))};
}

test("filters and overview share selected categories across systems and preserve unrelated colors", () => {
  const data = browsingData(true, true);
  const groups = buildOverlayGroups(data, "selected");
  const [candidates, video, querying] = groups;
  assert.deepEqual(groups.map(g => g.name), ["Browsing Candidates", "Video Browse", "Querying"]);
  assert.deepEqual(candidates.options[0].leafNames, ["interHover", "imgHoverEnter"]);
  assert.deepEqual(video.options[0].leafNames, ["videoPause", "videoInteraction"]);
  assert.notEqual(candidates.color, video.color);
  const colors = new Map(groups.map(g => [g.id, g.color]));
  const bands = data.users.users.map(user => ({
    ...band, hierarchy: activityHierarchy(user.hierarchy, colors),
    interactions: [{abstract_type: candidates.name}, {abstract_type: video.name}],
  }));
  assert.deepEqual([...activityLegend(bands).values()], [candidates, video].map(({name, color}) => ({label: name, color})));
  for (const b of bands) {
    assert.deepEqual(activityTracks(b).map(track => track.color), [candidates.color, video.color]);
    assert.equal(b.hierarchy.get("Video Player").color, video.color);
    assert.equal(b.hierarchy.has("cancelled"), false);
  }
  const unsplit = buildOverlayGroups(browsingData(false, false), "selected");
  assert.equal(unsplit[1].color, querying.color);
  assert.deepEqual(buildOverlayGroups(data, "roots").map(g => g.name), ["Browsing", "Querying"]);
});

test("a parent filter and a separately selected child stay independent across users", () => {
  const data = browsingData(true, false);
  const groups = buildOverlayGroups(data, "selected");
  const parent = groups.find(g => g.name === "Browsing");
  const video = groups.find(g => g.name === "Video Browse");
  const option = parent.options.find(o => o.name === video.name);
  assert.notEqual(option.id, video.options[0].id);
  assert.deepEqual(option.leafNames, ["videoInteraction"]);
  assert.deepEqual(video.options[0].leafNames, ["videoPause"]);
  const colors = new Map(groups.map(g => [g.id, g.color]));
  const [prak, exquisitor] = data.users.users.map(user => activityHierarchy(user.hierarchy, colors));
  assert.equal(prak.get("videoPause").groupId, video.id);
  assert.equal(exquisitor.get("videoInteraction").groupId, parent.id);
  assert.equal(exquisitor.get("Video Browse").color, parent.color);
});

test("matrix keeps user and task order with sparse pairs and empty filtered timelines", () => {
  const first = {...band, user: "a", taskName: "one", start: 500, end: 2500};
  const empty = {...band, user: "b", taskName: "one", start: 500, end: 500, interactions: []};
  const last = {...band, user: "b", taskName: "two", start: 9000, end: 10000};
  const {rows, bands, duration} = activityMatrix([
    {bands: [first, empty]}, {bands: [last]},
  ], ["b", "a", "missing"]);
  assert.deepEqual(rows.map(row => row.user), ["b", "a"]);
  assert.deepEqual(rows[0].cells, [empty, last]);
  assert.deepEqual(rows[1].cells, [first, undefined]);
  assert.deepEqual(bands, [first, empty, last]);
  assert.equal(duration, 2000);
});

test("a single instantaneous pair still has a finite time scale", () => {
  const instant = {...band, user: "a", start: 100, end: 100};
  const {rows, duration} = activityMatrix([{bands: [instant]}], ["a"]);
  assert.equal(rows[0].cells[0], instant);
  assert.equal(duration, 1);
});
