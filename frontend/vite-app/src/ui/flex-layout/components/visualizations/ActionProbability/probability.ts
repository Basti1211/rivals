import type {FetchInteractionDataResponse, InteractionHierarchyNode} from "../../../../../types/dataTypes";
import {startsActivityGroup} from "../SearchLines2/timelineOverlayGroups.ts";

type Action = {
  id: string;
  label: string;
  logged: boolean;
  users: Set<string>;
};

type Pair = {
  system: string;
  user: string;
  duration: number;
  times: Map<string, number[]>;
};

export type ProbabilitySeries = {
  label: string;
  total: number;
  ever: number;
  points: {time: number; count: number}[];
};

const rawId = (name: string) => JSON.stringify(["action", name]);

// Resolve the selected path separately for every user. A leaf may have a
// different parent in another system, or be disabled for just one user.
export function probabilityData(data: FetchInteractionDataResponse) {
  const actions = new Map<string, Action>();
  const users = new Map(data.users.users.map(user => [user.user, user]));
  const tasks = new Map(data.tasks.tasks.map(task => [task.name, task]));
  const categories = new Map<string, Map<string, string>>();
  function register(id: string, label: string, logged: boolean, user: string) {
    const action = actions.get(id) ?? {id, label, logged, users: new Set<string>()};
    action.users.add(user);
    actions.set(id, action);
  }

  for (const user of new Set(data.interactions.map(pair => pair.user))) {
    const byName = new Map<string, string>();
    categories.set(user, byName);
    function visit(node: InteractionHierarchyNode, path: string[], selected?: string[]) {
      if (node.Cancelled) return;
      const next = [...path, node.Name];
      const group = startsActivityGroup(node, !!selected) ? next : selected;
      if (node.Children?.length) {
        for (const child of node.Children) visit(child, next, group);
      } else if (group) {
        const id = JSON.stringify(["group", ...group]);
        byName.set(group[group.length - 1], id);
        register(id, group.join(" › "), false, user);
        register(rawId(node.Name), node.Name, true, user);
      }
    }
    for (const node of users.get(user)?.hierarchy ?? []) visit(node, []);
  }

  const pairs: Pair[] = [];
  for (const {user, task: name, interactions} of data.interactions) {
    const task = tasks.get(name);
    if (task?.started == null || task.ended == null || task.ended < task.started) continue;
    const start = task.started;
    let end = task.ended;
    if (task.finished_after_correct_answer) {
      for (const answer of data.submissions.submissions) {
        if (answer.user === user && answer.status === 1 && answer.timestamp >= start
          && (answer.task_id === task.task_id || answer.task_id === name)) {
          end = Math.min(end, answer.timestamp);
        }
      }
    }
    const times = new Map<string, number[]>();
    const byName = categories.get(user);
    for (const event of interactions) {
      if (!event.task_is_active || event.cancelled || event.selected === false
        || event.timestamp < start || event.timestamp > end) continue;
      const raw = rawId(event.action);
      // Unmapped actions retain their recorded names across this user's tasks.
      if (!actions.get(raw)?.users.has(user)) register(raw, event.action, true, user);
      for (const id of [byName?.get(event.abstract_type), raw]) {
        if (!id) continue;
        const values = times.get(id);
        const elapsed = event.timestamp - start;
        if (values) values.push(elapsed);
        else times.set(id, [elapsed]);
      }
    }
    pairs.push({user, system: users.get(user)?.system || "Unknown system", duration: end - start, times});
  }

  const choices = [...actions.values()].filter(action => pairs.some(pair => action.users.has(pair.user)));
  // Prefer a selected category with broad coverage over a single raw action.
  let initial: Action | undefined;
  let best = -1;
  for (const action of choices) {
    const frequency = pairs.filter(pair => pair.times.has(action.id)).length;
    const score = frequency + (!action.logged && frequency ? pairs.length : 0);
    if (score > best) {
      initial = action;
      best = score;
    }
  }
  return {choices, initial, pairs, missingTiming: data.interactions.length - pairs.length};
}

export function probabilitySeries(pairs: Pair[], action: Action, compare: boolean, interval: number) {
  const eligible = pairs.filter(pair => action.users.has(pair.user));
  const duration = eligible.reduce((max, pair) => Math.max(max, pair.duration), 0);
  const groups = new Map<string, Pair[]>();
  for (const pair of eligible) {
    const label = compare ? pair.system : "All pairs";
    const group = groups.get(label);
    if (group) group.push(pair);
    else groups.set(label, [pair]);
  }

  const series: ProbabilitySeries[] = [];
  for (const [label, group] of groups) {
    const counts = new Map<number, number>();
    let ever = 0;
    for (const pair of group) {
      const times = pair.times.get(action.id);
      if (!times?.length) continue;
      ever++;
      if (interval > 0) {
        // Half-open intervals, with the final endpoint included in the last bin.
        const last = Math.max(0, Math.ceil(duration / interval) - 1);
        const bins = new Set(times.map(time => Math.min(last, Math.floor(time / interval))));
        for (const bin of bins) counts.set(bin * interval, (counts.get(bin * interval) ?? 0) + 1);
      } else {
        const first = times.reduce((min, time) => Math.min(min, time));
        counts.set(first, (counts.get(first) ?? 0) + 1);
      }
    }
    let cumulative = 0;
    const points = [...counts].sort(([a], [b]) => a - b).map(([time, count]) => {
      cumulative += count;
      return {time, count: interval > 0 ? count : cumulative};
    });
    series.push({label, total: group.length, ever, points});
  }
  return {series, duration, eligible: eligible.length};
}

export function fittedDuration(series: ProbabilitySeries[], duration: number) {
  const last = Math.max(0, ...series.map(group => group.points[group.points.length - 1]?.time ?? 0));
  if (!last) return duration;
  // Leave some space after the last step so its final height is visible.
  return Math.min(duration, Math.max(30000, Math.ceil(last * 1.05 / 5000) * 5000));
}

export function countAt(series: ProbabilitySeries, time: number, interval: number) {
  let count = 0;
  for (const point of series.points) {
    if (point.time > time) break;
    count = interval && time >= point.time + interval ? 0 : point.count;
  }
  return count;
}
