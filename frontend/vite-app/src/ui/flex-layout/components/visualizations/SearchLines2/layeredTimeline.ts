import type {FetchInteractionLogRow, InteractionHierarchyNode, SubmissionRow} from "../../../../../types/dataTypes";
import type {RankField, TimelineBandData} from "./SearchLines2View";
import {startsActivityGroup} from "./timelineOverlayGroups.ts";

export type LayeredBand = Pick<TimelineBandData, "id" | "user" | "taskName" | "label" | "submissions"> & {
  start: number;
  end: number;
  interactions: FetchInteractionLogRow[];
  overlooks: Set<FetchInteractionLogRow>;
  hierarchy: ActivityHierarchy;
  overlays: Map<string, FetchInteractionLogRow[]>;
};

type ActivityHierarchy = Map<string, {path: string[]; groupId?: string; color: string}>;
const fallbackColor = "#64748b";

// The backend resolves each leaf to its selected abstract_type. Keep the user's
// tree order and paths for display and for matching explicit subtree overlays.
export function activityHierarchy(nodes: InteractionHierarchyNode[], colors: Map<string, string>) {
  const hierarchy: ActivityHierarchy = new Map();
  function visit(node: InteractionHierarchyNode, parents: string[], inheritedId?: string) {
    if (node.Cancelled) return;
    const path = [...parents, node.Name];
    const groupId = startsActivityGroup(node, !!inheritedId)
      ? JSON.stringify(path) : inheritedId;
    const color = groupId ? colors.get(groupId) ?? fallbackColor : fallbackColor;
    hierarchy.set(node.Name, {path, groupId, color});
    for (const child of node.Children ?? []) visit(child, path, groupId);
  }
  for (const node of nodes) visit(node, []);
  return hierarchy;
}

export function matchesActivityPath(
  hierarchy: ActivityHierarchy, event: FetchInteractionLogRow, path: string[], descendants: boolean,
) {
  const name = descendants ? event.action : event.abstract_type;
  const actual = hierarchy.get(name)?.path;
  return !!actual && (descendants || path.length === actual.length)
    && path.every((part, index) => actual[index] === part);
}

export type Moment = {
  timestamp: number;
  events: FetchInteractionLogRow[];
  answers: SubmissionRow[];
  overlook: boolean;
};

export function groupMoments(band: LayeredBand): Moment[] {
  const grouped = new Map<number, Moment>();
  const at = (timestamp: number): Moment => {
    let point = grouped.get(timestamp);
    if (!point) {
      point = {timestamp, events: [], answers: [], overlook: false};
      grouped.set(timestamp, point);
    }
    return point;
  };
  for (const event of band.interactions) {
    const point = at(event.timestamp);
    point.events.push(event);
    if (band.overlooks.has(event)) point.overlook = true;
  }
  for (const answer of band.submissions) at(answer.timestamp).answers.push(answer);
  return [...grouped.values()].sort((a, b) => a.timestamp - b.timestamp);
}

export function bestRank(events: FetchInteractionLogRow[], field: RankField): number | null {
  let best: number | null = null;
  for (const event of events) {
    const rank = event[field];
    if (rank != null && (best === null || rank < best)) best = rank;
  }
  return best;
}

export const MAX_DISPLAY_RANK = 1000;

// SVG coordinates increase downward. Clamp only the plotted position.
export function rankPosition(rank: number): number {
  const bounded = Math.min(MAX_DISPLAY_RANK, Math.max(0, rank));
  return 1 - Math.log1p(bounded) / Math.log1p(MAX_DISPLAY_RANK);
}

// Buckets affect drawing only. The inspector and range selections use the original timestamps.
export function bucketByTime<T extends {timestamp: number}>(items: T[], start: number, duration: number, size: number) {
  const bins = new Map<number, T[]>();
  const last = Math.max(0, Math.ceil(duration / size) - 1);
  for (const item of items) {
    const index = Math.min(last, Math.floor((item.timestamp - start) / size));
    const bin = bins.get(index);
    if (bin) bin.push(item);
    else bins.set(index, [item]);
  }
  return bins;
}

export function activityGroups(events: FetchInteractionLogRow[]) {
  const groups = new Map<string, FetchInteractionLogRow[]>();
  for (const event of events) {
    const group = groups.get(event.abstract_type);
    if (group) group.push(event);
    else groups.set(event.abstract_type, [event]);
  }
  return groups;
}

export function activityMatrix(columns: {bands: LayeredBand[]}[], users: string[]) {
  const bands = columns.flatMap(column => column.bands);
  const byTask = columns.map(column => new Map(column.bands.map(band => [band.user, band])));
  const rows = users.map(user => ({
    user, cells: byTask.map(task => task.get(user)),
  })).filter(row => row.cells.some(Boolean));
  const duration = bands.reduce((max, band) => Math.max(max, band.end - band.start), 1);
  return {bands, rows, duration};
}

export function activityLegend(bands: LayeredBand[]) {
  const entries = new Map<string, {label: string; color: string}>();
  for (const band of bands) {
    const visible = new Set(band.interactions.map(event => event.abstract_type));
    for (const label of new Set([...band.hierarchy.keys(), ...visible])) {
      if (!visible.has(label)) continue;
      const node = band.hierarchy.get(label);
      entries.set(node?.groupId ?? label, {label, color: node?.color ?? fallbackColor});
    }
  }
  return entries;
}

export function activityTracks(band: LayeredBand) {
  const groups = activityGroups(band.interactions);
  // Unmapped leaves retain the raw name supplied by the backend.
  const order = new Set([...band.hierarchy.keys(), ...groups.keys(), ...band.overlays.keys()]);
  return [...order].flatMap(label => {
    const primary = groups.get(label);
    const overlay = band.overlays.get(label);
    const events = primary ?? overlay;
    if (!events) return [];
    return [{
      label, events,
      color: band.hierarchy.get(label)?.color ?? fallbackColor,
      extra: !primary,
      marked: !!overlay,
    }];
  });
}
