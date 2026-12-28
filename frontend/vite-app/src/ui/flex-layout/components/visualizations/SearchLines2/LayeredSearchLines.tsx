import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import type {PointerEvent, ReactNode} from "react";
import {Button, Segmented, Select} from "antd";
import {bisector, ticks} from "d3";
import type {ColumnMode, RankField, TimeRangeSelection} from "./SearchLines2View";
import {
  activityGroups, activityLegend, activityMatrix, activityTracks, bestRank, bucketByTime, groupMoments,
  MAX_DISPLAY_RANK, rankPosition,
} from "./layeredTimeline.ts";
import type {LayeredBand, Moment} from "./layeredTimeline.ts";
import "./layeredSearchLines.css";

type Props = {
  users: string[];
  columns: {id: string; label: string; bands: LayeredBand[]}[];
  columnMode: ColumnMode;
  onColumnMode: (mode: ColumnMode) => void;
  rankField: RankField;
  onRankField: (rank: RankField) => void;
  selectedBandId: string | null;
  onSelectBand: (id: string) => void;
  selections: TimeRangeSelection[];
  onSelectRange: (band: LayeredBand, start: number, end: number) => void;
  onRemoveRange: (id: string) => void;
  filters: ReactNode;
};

const seconds = (ms: number) => `${+(ms / 1000).toFixed(2)}s`;
const answerLabel = (status: number) => status === 1 ? "Correct" : status === -1 ? "Wrong" : "Pending";
const answerColor = (status: number) => status === 1 ? "#047857" : status === -1 ? "#be123c" : "#64748b";
const nearest = bisector<Moment, number>(point => point.timestamp).center;
const ROW = 36;
const PAD = 12;

function usePlotWidth() {
  const [element, ref] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return {ref, width};
}

function Axis({width, duration, height}: {width: number; duration: number; height: number}) {
  const marks = ticks(0, duration / 1000, Math.max(1, Math.floor(width / 90)));
  return marks.map(t => {
    const x = PAD + t * 1000 / duration * (width - 2 * PAD);
    return (
      <g key={t}>
        <line x1={x} x2={x} y1={24} y2={height} stroke="#e2e8f0" strokeDasharray="3 3" />
        <text x={x} y={16} textAnchor={x > width - 34 ? "end" : "middle"}>{t}s</text>
      </g>
    );
  });
}

// Keep events at their real time and combine marks that would collide on screen.
function markers<T extends {timestamp: number}>(items: T[], x: (time: number) => number, gap: number) {
  const groups: {left: number; items: T[]}[] = [];
  for (const item of items) {
    const left = x(item.timestamp);
    const previous = groups[groups.length - 1];
    if (previous && left - previous.left < gap) previous.items.push(item);
    else groups.push({left, items: [item]});
  }
  return groups;
}

function OverviewLegend({bands}: {bands: LayeredBand[]}) {
  const legend = useMemo(() => activityLegend(bands), [bands]);
  if (!legend.size) return null;
  return (
    <ul className="sl-legend" aria-label="Visible interaction categories">
      {[...legend].map(([id, {label, color}]) => (
        <li key={id}><span style={{backgroundColor: color}} />{label}</li>
      ))}
    </ul>
  );
}

const ActivityStrip = memo(function ActivityStrip({band, width, duration}: {
  band: LayeredBand; width: number; duration: number;
}) {
  const size = Math.max(1000, Math.ceil(duration / (width - 2 * PAD) * 3));
  const x = (t: number) => PAD + (t - band.start) / duration * (width - 2 * PAD);
  const bins = bucketByTime(band.interactions, band.start, duration, size);
  return (
    <svg width="100%" height={38} aria-hidden="true">
      <line x1={PAD} x2={x(band.end)} y1={23} y2={23} stroke="#cbd5e1" />
      {[...bins].map(([index, events]) => {
        const h = Math.min(20, 4 * Math.log2(1 + events.length));
        const left = x(band.start + index * size);
        const barWidth = Math.max(1, Math.min(x(band.end) - left, x(band.start + size) - PAD - 0.6));
        let bottom = 23;
        return [...activityGroups(events)].map(([label, group]) => {
          const height = h * group.length / events.length;
          bottom -= height;
          return (
            <rect key={`${index}-${label}`} x={left} y={bottom} height={height}
              width={barWidth} fill={band.hierarchy.get(label)?.color ?? "#64748b"}>
              <title>{label} · {group.length}</title>
            </rect>
          );
        });
      })}
      {markers(band.submissions, x, 7).map(group => (
        <circle key={group.left} cx={group.left} cy={31} r={3.5}
          fill={answerColor(group.items[group.items.length - 1].status)} />
      ))}
    </svg>
  );
});

type OverviewProps = {selected: LayeredBand; onSelect: (id: string) => void};

function Overview({bands, selected, onSelect}: OverviewProps & {bands: LayeredBand[]}) {
  const {ref, width} = usePlotWidth();
  const duration = Math.max(1, ...bands.map(band => band.end - band.start));
  return (
    <div className="sl-overview">
      <OverviewLegend bands={bands} />
      <div className="sl-pair sl-overview-axis">
        <strong title="Bar colors follow the interaction hierarchy. Dots show answers.">Overview</strong>
        <div ref={ref}>
          {width > 2 * PAD && <svg width="100%" height={24}><Axis width={width} duration={duration} height={24} /></svg>}
        </div>
      </div>
      {width > 2 * PAD && bands.map(band => (
        <button key={band.id} type="button" className="sl-pair sl-row"
          aria-pressed={band.id === selected.id} onClick={() => onSelect(band.id)}
          title={`${band.user} / ${band.taskName} · ${band.interactions.length} interactions`}>
          <span>{band.label}</span>
          <ActivityStrip band={band} width={width} duration={duration} />
        </button>
      ))}
    </div>
  );
}

function PairMatrix({columns, users, selected, onSelect}: OverviewProps & Pick<Props, "columns" | "users">) {
  const {ref, width} = usePlotWidth();
  const {bands, rows, duration} = useMemo(() => activityMatrix(columns, users), [columns, users]);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = viewport.current;
    const active = panel?.querySelector('button[aria-pressed="true"]');
    const corner = panel?.querySelector("thead th");
    if (!panel || !active || !corner) return;

    // Keep the selected cell clear of the sticky headers without scrolling the whole page.
    const revealCell = () => {
      const area = panel.getBoundingClientRect();
      const header = corner.getBoundingClientRect();
      const cell = active.getBoundingClientRect();
      const right = area.left + panel.clientLeft + panel.clientWidth;
      const bottom = area.top + panel.clientTop + panel.clientHeight;
      panel.scrollBy(
        Math.min(cell.left - header.right, Math.max(0, cell.right - right)),
        Math.min(cell.top - header.bottom, Math.max(0, cell.bottom - bottom)),
      );
    };
    revealCell();
    const observer = new ResizeObserver(revealCell);
    observer.observe(panel);
    observer.observe(active);
    return () => observer.disconnect();
  }, [selected.id, columns]);
  return (
    <div className="sl-matrix">
      <OverviewLegend bands={bands} />
      <div ref={viewport} className="task-barchart-matrix-wrap">
        <table className="task-barchart-matrix" aria-label="Activity by user and task"
          style={{minWidth: `calc(var(--sl-gutter) + ${columns.length * 17}rem)`}}>
          <thead>
            <tr>
              <th scope="col">User</th>
              {columns.map((task, index) => (
                <th scope="col" key={task.id}>
                  {task.label}
                  <div ref={index === 0 ? ref : undefined}>
                    {width > 2 * PAD && <svg width="100%" height={24}><Axis width={width} duration={duration} height={24} /></svg>}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({user, cells}) => (
              <tr key={user}>
                <th scope="row">{user}</th>
                {cells.map((band, index) => {
                  const task = columns[index];
                  if (!band) return <td key={task.id} className="sl-missing" title="No loaded pair">—</td>;
                  const label = `${user} / ${task.label} · ${band.interactions.length} interactions`;
                  return (
                    <td key={task.id}>
                      <button type="button" className="sl-row" title={label} aria-label={label}
                        aria-pressed={band.id === selected.id} onClick={() => onSelect(band.id)}>
                        {width > 2 * PAD && <ActivityStrip band={band} width={width} duration={duration} />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type DetailProps = Pick<Props, "rankField" | "selections" | "onSelectRange"> & {band: LayeredBand};

function Detail({band, rankField, selections, onSelectRange}: DetailProps) {
  const {ref, width} = usePlotWidth();
  const moments = useMemo(() => groupMoments(band), [band]);
  const tracks = useMemo(() => activityTracks(band), [band]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [drag, setDrag] = useState<{start: number; end: number} | null>(null);
  const duration = Math.max(1, band.end - band.start);
  const plotWidth = Math.max(1, width - PAD * 2);
  const x = (time: number) => PAD + (time - band.start) / duration * plotWidth;
  const elapsed = (time: number) => seconds(time - band.start);
  const index = cursor === null ? 0 : nearest(moments, cursor);
  const point = moments[index];
  const jumpOptions = useMemo(() => moments.map(moment => {
    const labels = [
      ...new Set(moment.events.map(event => event.abstract_type)),
      ...moment.answers.map(answer => answerLabel(answer.status)),
    ];
    if (moment.overlook) labels.push("Possible overlook");
    const label = [seconds(moment.timestamp - band.start), ...labels].join(" · ");
    return {value: moment.timestamp, label, search: [label, ...moment.events.map(e => e.action)].join(" ")};
  }), [moments, band.start]);
  const size = Math.max(1, Math.ceil(duration / 1000 / plotWidth * 3)) * 1000;
  const series = useMemo(() => tracks.map(track => ({
    ...track, bins: bucketByTime(track.events, band.start, duration, size),
  })), [tracks, band.start, duration, size]);
  const peak = Math.max(0, ...series.flatMap(track => track.marked ? [] :
    [...track.bins.values()].map(events => events.length)));
  const rankY = 26 + series.length * ROW;
  const overlookY = rankY + 68;
  const answerY = overlookY + (band.overlooks.size ? ROW : 0);
  const height = answerY + ROW;
  const rankLabel = rankField === "frameRank" ? "Frame rank" : "Video rank";
  const ranks = useMemo(() => moments.filter(m => m.events.length).map(m => ({
    timestamp: m.timestamp, rank: bestRank(m.events, rankField),
  })), [moments, rankField]);
  const yRank = (rank: number) => rankY + 10 + rankPosition(rank) * 44;
  const rankPath = ranks.map(({timestamp, rank}, i) => {
    if (rank === null) return "";
    const next = ranks[i + 1];
    const end = next && next.rank !== null ? x(next.timestamp) : x(timestamp) + 2;
    return `M${x(timestamp)},${yRank(rank)}H${end}${next && next.rank !== null ? "V" + yRank(next.rank) : ""}`;
  }).join("");
  const currentRank = point ? bestRank(point.events, rankField) : null;
  const eventTime = (event: PointerEvent<SVGSVGElement>) => {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left - PAD;
    return band.start + Math.min(1, Math.max(0, offset / plotWidth)) * duration;
  };
  const finish = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const end = eventTime(event);
    if (Math.abs(x(end) - x(drag.start)) >= 5) {
      onSelectRange(band, Math.min(drag.start, end), Math.max(drag.start, end));
    } else {
      setCursor(end);
    }
    setDrag(null);
  };

  return (
    <div className="sl-detail">
      <div className="sl-heading">
        <h2>{band.user} <span>/ {band.taskName}</span></h2>
        <span>{band.interactions.length} interactions · {moments.length} timestamps including answers · {elapsed(band.end)}</span>
      </div>
      {!moments.length ? <p className="sl-empty">No visible activity for this user and task.</p> : (
        <>
          <div className="sl-pair sl-chart">
            <div className="sl-labels">
              {series.map((track, i) => <div key={i} title={track.label}>
                <span>{track.extra && <small>Overlay · </small>}{track.label}</span><b>{track.events.length}</b>
              </div>)}
              <div className="sl-rank-label">
                {rankLabel}
                {rankPath && <div className="sl-rank-scale"><b>{MAX_DISPLAY_RANK}</b><b>0</b></div>}
              </div>
              {band.overlooks.size > 0 && <div>Overlooks <b>{band.overlooks.size}</b></div>}
              <div>Answers <b>{band.submissions.length}</b></div>
            </div>
            <div ref={ref}>
              <svg width="100%" height={height} role="img" aria-label="Activity by elapsed time. Click to inspect or drag to select."
                onPointerDown={event => {
                  if (event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const start = eventTime(event);
                  setDrag({start, end: start});
                }}
                onPointerMove={event => {if (drag) setDrag({...drag, end: eventTime(event)});}}
                onPointerUp={finish} onPointerCancel={() => setDrag(null)}>
                <Axis width={width} duration={duration} height={height} />
                {series.map((track, i) => {
                  const bottom = 26 + i * ROW + 30;
                  const marks = track.marked ? markers(track.events, x, 20) : [];
                  return (
                    <g key={i}>
                      <line x1={PAD} x2={width-PAD} y1={bottom} y2={bottom} stroke="#e2e8f0" />
                      {track.marked ? marks.map(({left, items}, j) => {
                        const rank = bestRank(items, rankField);
                        const text = items.length > 1 ? `×${items.length}` : rank === null ? "" : `rank ${rank}`;
                        const room = (marks[j + 1]?.left ?? width) - left;
                        return (
                          <g key={left} transform={`translate(${left} ${bottom - 12})`}>
                            <path d="M0 -7L7 0L0 7L-7 0Z" fill={track.color} />
                            {room > text.length * 8 + 20 && <text x={11} y={4}>{text}</text>}
                            <title>{items.map(e => `${elapsed(e.timestamp)} · ${e.action}`).join("\n")}</title>
                          </g>
                        );
                      }) : [...track.bins].map(([bin, events]) => {
                        const left = x(band.start + bin * size);
                        const h = Math.max(2, 26 * events.length / peak);
                        return <rect key={bin} x={left} y={bottom-h} height={h} rx={1}
                          width={Math.max(1, Math.min(width - PAD - left, size / duration * plotWidth - 0.7))}
                          fill={track.color}>
                          <title>{`${elapsed(events[0].timestamp)} · ${events.length} events`}</title>
                        </rect>;
                      })}
                    </g>
                  );
                })}
                {rankPath ? (
                  <g>
                    <path d={rankPath} fill="none" stroke="#334155" strokeWidth={2} />
                    {point && currentRank !== null &&
                      <circle cx={x(point.timestamp)} cy={yRank(currentRank)} r={4} fill="#2563eb" />}
                  </g>
                ) : <text x={PAD} y={rankY+36}>No recorded rank</text>}
                {markers([...band.overlooks], x, 12).map(({left}) =>
                  <path key={left} transform={`translate(${left} ${overlookY+18})`} d="M0 -6L6 5H-6Z" fill="#b45309" />
                )}
                {markers(band.submissions, x, 22).map(({left, items}) => {
                  const status = items[0].status;
                  const color = items.every(item => item.status === status) ? answerColor(status) : "#475569";
                  return (
                    <g key={left}>
                      <text className="sl-answer" x={left} y={answerY+23} textAnchor="middle" style={{fill: color}}>
                        {items.length > 1 ? items.length : status === 1 ? "✓" : status === -1 ? "×" : "?"}
                      </text>
                      <title>{items.map(a => `${elapsed(a.timestamp)} · ${answerLabel(a.status)}`).join("\n")}</title>
                    </g>
                  );
                })}
                {selections.filter(s => s.bandId === band.id).map(s =>
                  <rect key={s.id} x={x(s.start)} width={x(s.end)-x(s.start)} y={24} height={height-24} fill="#2563eb" opacity={0.14} />
                )}
                {drag && <rect x={x(Math.min(drag.start,drag.end))} y={24} width={Math.abs(x(drag.end)-x(drag.start))}
                  height={height-24} fill="#2563eb" opacity={0.2} />}
                {point && <line x1={x(point.timestamp)} x2={x(point.timestamp)} y1={24} y2={height}
                  pointerEvents="none" stroke="#1e40af" strokeDasharray="4 2" />}
              </svg>
            </div>
          </div>
          <div className="sl-caption">
            {band.submissions.length > 0 && <span className="sl-answer-key">
              <b>✓</b> Correct <b>×</b> Wrong · Numbers group nearby answers
            </span>}
            {peak > 0 && <span>Bars · up to {peak} events per {seconds(size)}</span>}
            {rankPath && <span>Best rank per timestamp · log scale</span>}
            <span>Click to inspect · Drag to select</span>
          </div>
          {point && (
            <div className="sl-inspector">
              <div className="sl-controls">
                <Button aria-label="Previous timestamp" disabled={index === 0} onClick={() => setCursor(moments[index-1].timestamp)}>←</Button>
                <strong>{elapsed(point.timestamp)}</strong>
                <Button aria-label="Next timestamp" disabled={index === moments.length-1} onClick={() => setCursor(moments[index+1].timestamp)}>→</Button>
                <input type="range" min={0} max={moments.length-1} value={index} aria-label="Inspect timestamp"
                  aria-valuetext={elapsed(point.timestamp)} onChange={event => setCursor(moments[Number(event.target.value)].timestamp)} />
                <Select<number>
                  aria-label="Jump to event" className="sl-jump" placeholder="Find an event"
                  value={point.timestamp} onSelect={setCursor}
                  showSearch={{optionFilterProp: "search"}}
                  options={jumpOptions}
                />
              </div>
              <MomentDetails point={point} rankField={rankField} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MomentDetails({point, rankField}: {point: Moment; rankField: RankField}) {
  const counts = new Map<string, number>();
  for (const event of point.events) {
    const rank = event[rankField];
    const label = event.abstract_type + (rank == null ? "" : ` · rank ${rank}`);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return (
    <div className="sl-readout" aria-live="polite">
      {[...counts].map(([label, count]) => <span key={label}>{label}{count > 1 && <b> × {count}</b>}</span>)}
      {point.overlook && <strong>Possible overlook</strong>}
      {point.answers.map((answer, i) => <strong key={i} style={{color: answerColor(answer.status)}}>
        {answerLabel(answer.status)}{answer.answer_text && ` · ${answer.answer_text}`}
      </strong>)}
      {point.events.length > 0 && (
        <details>
          <summary>Event details</summary>
          {point.events.map((event, i) => <div key={i}>
            <strong>{event.action}</strong> · {event.abstract_type} · Frame {event.frameRank ?? "–"} · Video {event.videoRank ?? "–"}
            {event.metadata != null && <code>{JSON.stringify(event.metadata)}</code>}
          </div>)}
        </details>
      )}
    </div>
  );
}

export default function LayeredSearchLines({
  columns, users, columnMode, onColumnMode, rankField, onRankField, selectedBandId, onSelectBand,
  selections, onSelectRange, onRemoveRange, filters,
}: Props) {
  const column = columns.find(c => c.bands.some(b => b.id === selectedBandId)) ?? columns[0];
  if (!column) return <div className="task-barchart-empty">No selected pairs with task timing.</div>;
  const matrix = columnMode === "pair";
  const totalPairs = columns.reduce((n, c) => n + c.bands.length, 0);
  const band = column.bands.find(b => b.id === selectedBandId) ?? column.bands[0];
  return (
    <div className="sl-layered">
      <div className="sl-controls">
        <span className="sl-group-label">Group by</span>
        <Select aria-label="Group by" value={columnMode} onChange={mode => {
          onSelectBand(band.id);
          onColumnMode(mode);
        }}
          options={[
            {value: "pair", label: "User x Task"}, {value: "task", label: "Task"},
            {value: "user", label: "User"}, {value: "taskGroup", label: "Task group"},
          ]} />
        {!matrix && (
          <Select aria-label="Displayed group" showSearch={{optionFilterProp: "label"}} className="sl-group"
            value={column.id} options={columns.map(c => ({value: c.id, label: c.label}))}
            onChange={id => {
              const target = columns.find(c => c.id === id);
              if (!target) return;
              const match = target.bands.find(candidate => columnMode === "user"
                ? candidate.taskName === band.taskName : candidate.user === band.user);
              onSelectBand((match ?? target.bands[0]).id);
            }} />
        )}
        <Segmented aria-label="Rank metric" options={[{label: "Frame rank", value: "frameRank"}, {label: "Video rank", value: "videoRank"}]}
          value={rankField} onChange={onRankField} />
        <span className="sl-total">{!matrix && `${column.bands.length} of `}{totalPairs} {totalPairs === 1 ? "pair" : "pairs"}</span>
      </div>
      <details className="sl-filters">
        <summary>Interaction filters and extra lanes</summary>
        {filters}
      </details>
      {selections.length > 0 && <div className="sl-controls">
        <strong>Selected ranges</strong>
        {selections.map(s => <Button key={s.id} onClick={() => onRemoveRange(s.id)} title="Remove range">
          {s.user} / {s.taskName} · {seconds(s.end-s.start)} ×
        </Button>)}
      </div>}
      {matrix ? (
        <PairMatrix columns={columns} users={users} selected={band} onSelect={onSelectBand} />
      ) : column.bands.length > 1 && (
        <Overview key={column.id} bands={column.bands} selected={band} onSelect={onSelectBand} />
      )}
      <Detail key={band.id} band={band} rankField={rankField} selections={selections} onSelectRange={onSelectRange} />
    </div>
  );
}
