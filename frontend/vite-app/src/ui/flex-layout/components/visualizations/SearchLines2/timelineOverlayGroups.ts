import type {FetchInteractionDataResponse, InteractionHierarchyNode} from "../../../../../types/dataTypes";

type MutableHierarchyNode = {
  name: string;
  children: MutableHierarchyNode[];
};

export type OverlayOption = {
  id: string;
  name: string;
  depth: number;
  groupId: string;
  path: string[];
  color: string;
  descendantNames: string[];
  leafNames: string[];
};

export type OverlayGroup = {
  id: string;
  name: string;
  color: string;
  options: OverlayOption[];
};

const OVERLAY_COLORS = [
  "#377eb8",
  "#ff7f00",
  "#984ea3",
  "#e41a1c",
  "#a65628",
  "#f781bf",
  "#999999",
  "#ffff33",
  "#6a3d9a",
  "#b15928",
];

const DETAIL_COLORS = ["#087f75", "#7c3aed", "#be185d", "#0369a1", "#95800b", "#4d7c0f"];

function mergeChildren(target: MutableHierarchyNode, source: InteractionHierarchyNode) {
  for (const child of source.Children ?? []) {
    let merged = target.children.find(candidate => candidate.name === child.Name);
    if (!merged) {
      merged = {name: child.Name, children: []};
      target.children.push(merged);
    }
    mergeChildren(merged, child);
  }
}

const getDescendantNames = (node: MutableHierarchyNode): string[] => {
  return [
    node.name,
    ...node.children.flatMap(getDescendantNames),
  ];
};

const getLeafNames = (node: MutableHierarchyNode): string[] => {
  if (!node.children.length) {
    return [node.name];
  }

  return node.children.flatMap(getLeafNames);
};

const getOptionsByDepth = (
  rootNode: MutableHierarchyNode,
  groupId: string,
  color: string,
  parents: string[],
): OverlayOption[] => {
  const optionsByDepth = new Map<number, OverlayOption[]>();

  const visit = (node: MutableHierarchyNode, path: string[], depth: number): void => {
    const nextPath = [...path, node.name];
    const option: OverlayOption = {
      id: JSON.stringify([groupId, nextPath]),
      name: node.name,
      depth,
      groupId,
      path: nextPath,
      color,
      descendantNames: getDescendantNames(node),
      leafNames: getLeafNames(node),
    };

    optionsByDepth.set(depth, [...(optionsByDepth.get(depth) ?? []), option]);
    node.children.forEach((child) => visit(child, nextPath, depth + 1));
  };

  visit(rootNode, parents, 1);

  return Array.from(optionsByDepth.entries())
    .sort(([firstDepth], [secondDepth]) => firstDepth - secondDepth)
    .flatMap(([, options]) => options);
};

// Match the backend fallback to the raw leaf if its path has no selected ancestor.
export function startsActivityGroup(node: InteractionHierarchyNode, hasSelectedAncestor: boolean) {
  return node.Visualize || (!hasSelectedAncestor && !node.Children?.length);
}

// Resolve each user's selection before merging systems. A path can be an
// independent filter for one user and an option under a parent for another.
function filterRoots(nodes: InteractionHierarchyNode[]) {
  const roots: {node: InteractionHierarchyNode; parents: string[]}[] = [];
  function visit(node: InteractionHierarchyNode, path: string[], covered: boolean): InteractionHierarchyNode[] {
    if (node.Cancelled) return [];
    const selected = startsActivityGroup(node, covered);
    const children = (node.Children ?? []).flatMap(child =>
      visit(child, [...path, node.Name], covered || selected));
    if (node.Children?.length && !children.length) return [];
    const branch = {...node, Children: children};
    if (!selected) return [branch];
    roots.push({node: branch, parents: path});
    return [];
  }
  for (const node of nodes) visit(node, [], false);
  return roots;
}

export function buildOverlayGroups(
  data: FetchInteractionDataResponse | null, mode: "roots" | "selected",
): OverlayGroup[] {
  if (!data) return [];
  const displayedUsers = new Set(data.interactions.map(group => group.user));
  const merged = new Map<string, {parents: string[]; root: MutableHierarchyNode}>();
  const rootColors = new Map<string, string>();
  for (const user of data.users.users) {
    if (!displayedUsers.has(user.user)) continue;
    // Reserve the original root colors so splitting a branch leaves the others unchanged.
    for (const node of user.hierarchy) {
      if (!rootColors.has(node.Name)) {
        rootColors.set(node.Name, OVERLAY_COLORS[rootColors.size % OVERLAY_COLORS.length]);
      }
    }
    const roots = mode === "selected"
      ? filterRoots(user.hierarchy)
      : user.hierarchy.map(node => ({node, parents: []}));
    for (const {node, parents} of roots) {
      const id = JSON.stringify([...parents, node.Name]);
      const group = merged.get(id) ?? {parents, root: {name: node.Name, children: []}};
      mergeChildren(group.root, node);
      merged.set(id, group);
    }
  }

  let detailIndex = 0;
  return [...merged].map(([id, {parents, root}]) => {
    const color = parents.length
      ? DETAIL_COLORS[detailIndex] ?? `hsl(${Math.round(detailIndex * 137.508) % 360} 65% 42%)`
      : rootColors.get(root.name)!;
    if (parents.length) detailIndex++;
    return {id, name: root.name, color, options: getOptionsByDepth(root, id, color, parents)};
  });
}
