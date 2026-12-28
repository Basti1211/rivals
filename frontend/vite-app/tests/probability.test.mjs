import test from "node:test";
import assert from "node:assert/strict";
import {
  countAt, fittedDuration, probabilityData, probabilitySeries,
} from "../src/ui/flex-layout/components/visualizations/ActionProbability/probability.ts";

const node = (Name, Visualize, ...Children) => ({Name, Visualize, Children});
const user = (name, system, split) => ({
  user: name, system, hierarchy: [
    node("Browsing", !split, node("Video Browse", split, node("play", false))),
    node("Querying", true, node("query", false)),
    {...node("Cancelled", true, node("hidden", false)), Cancelled: true},
  ],
});
const event = (timestamp, changes = {}) => ({
  action: "play", abstract_type: "Browsing", timestamp, task_is_active: true, cancelled: false, ...changes,
});
const data = {
  users: {users: [user("a", "A", false), user("b", "B", true)]},
  tasks: {tasks: [
    {name: "one", task_id: "T1", started: 1000, ended: 11000, finished_after_correct_answer: true},
    {name: "two", task_id: "T2", started: 50000, ended: 60000},
    {name: "untimed", started: null, ended: 60000},
  ]},
  submissions: {submissions: [{task_id: "T1", user: "a", timestamp: 6000, status: 1}]},
  interactions: [
    {user: "a", task: "one", interactions: [
      event(6000), event(2500), event(2000), event(2000), event(8000), event(999),
      event(1000, {cancelled: true}), event(1000, {selected: false}), event(1000, {task_is_active: false}),
    ]},
    {user: "a", task: "two", interactions: []},
    {user: "b", task: "one", interactions: [event(2000, {abstract_type: "Video Browse"})]},
    {user: "b", task: "two", interactions: [event(60000, {abstract_type: "Video Browse"})]},
    {user: "b", task: "untimed", interactions: [event(58000)]},
  ],
};

const model = probabilityData(data);
const choice = name => model.choices.find(action => action.label === name);

test("cumulative probability counts the first event once, including ties and never-acting pairs", () => {
  const {series: [all], duration} = probabilitySeries(model.pairs, choice("play"), false, 0);
  assert.equal(model.missingTiming, 1);
  assert.equal(duration, 10000);
  assert.equal(all.total, 4);
  assert.equal(all.ever, 3);
  assert.deepEqual(all.points, [{time: 1000, count: 2}, {time: 10000, count: 3}]);
  assert.equal(countAt(all, 999, 0), 0);
  assert.equal(countAt(all, 1000, 0), 2);
  assert.equal(countAt(all, 9999, 0), 2);
  assert.equal(countAt(all, 10000, 0), 3);
});

test("selected paths and logged actions use the relevant user populations", () => {
  assert.equal(choice("hidden"), undefined);
  const category = probabilitySeries(model.pairs, choice("Browsing"), true, 0);
  assert.equal(category.eligible, 2);
  assert.equal(category.series[0].label, "A");
  const child = probabilitySeries(model.pairs, choice("Browsing › Video Browse"), true, 0);
  assert.equal(child.eligible, 2);
  assert.equal(child.series[0].label, "B");
  const raw = probabilitySeries(model.pairs, choice("play"), true, 0);
  assert.deepEqual(raw.series.map(s => [s.label, s.ever, s.total]), [["A", 1, 2], ["B", 2, 2]]);
  const empty = probabilitySeries(model.pairs, choice("Querying"), false, 0);
  assert.equal(empty.eligible, 4);
  assert.equal(countAt(empty.series[0], 5000, 0), 0);
});

test("intervals count a pair once per window and retain the final boundary", () => {
  const {series: [all]} = probabilitySeries(model.pairs, choice("play"), false, 2500);
  assert.deepEqual(all.points, [{time: 0, count: 2}, {time: 5000, count: 1}, {time: 7500, count: 1}]);
  assert.equal(countAt(all, 2500, 2500), 0);
  assert.equal(countAt(all, 5000, 2500), 1);
  assert.equal(model.pairs[0].duration, 5000);
  assert.equal(model.pairs[0].times.get(choice("play").id).length, 4);
});

test("the fitted time axis keeps the last step across all systems visible", () => {
  const {series} = probabilitySeries(model.pairs, choice("play"), true, 0);
  assert.equal(fittedDuration(series, 100000), 30000);
  assert.equal(fittedDuration(series, 10000), 10000);
  assert.equal(fittedDuration([{points: []}], 100000), 100000);
});

test("actions at the task start count immediately and no later occurrence counts twice", () => {
  const start = probabilityData({...data, interactions: [
    {user: "a", task: "one", interactions: [event(1000), event(1000), event(1200)]},
    {user: "a", task: "two", interactions: []},
  ]});
  const {series: [all]} = probabilitySeries(start.pairs, start.initial, false, 0);
  assert.equal(countAt(all, 0, 0), 1);
  assert.equal(all.total, 2);
  assert.deepEqual(all.points, [{time: 0, count: 1}]);
});
