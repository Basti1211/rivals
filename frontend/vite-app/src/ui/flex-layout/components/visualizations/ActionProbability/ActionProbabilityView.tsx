import {useEffect, useMemo, useRef, useState} from "react";
import {Button, InputNumber, Segmented, Select} from "antd";
import {ticks} from "d3";
import {TimelineTab, type TimelineTabProps, type TimelineViewProps} from "../common/TimelineTab";
import {countAt, fittedDuration, probabilityData, probabilitySeries, type ProbabilitySeries} from "./probability.ts";
import "./actionProbability.css";

const colors = ["#245bd5", "#008477", "#b45309", "#8644c4", "#bc3867", "#416078"];
const seconds = (ms: number) => `${+(ms / 1000).toFixed(3)}s`;
const percent = (count: number, total: number) => `${+(100 * count / total).toFixed(1)}%`;
const left = 54;
const top = 36;
const bottom = 294;

function ProbabilityChart({series, duration, interval, fullDuration, onExpand}: {
  series: ProbabilitySeries[]; duration: number; interval: number; fullDuration: number; onExpand: () => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [cursor, setCursor] = useState(30000);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (plot.current) observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const right = Math.max(left + 1, width - 18);
  const extent = Math.max(1, duration);
  const x = (ms: number) => left + ms / extent * (right - left);
  const y = (count: number, total: number) => bottom - count / total * (bottom - top);
  const time = Math.min(cursor, duration);
  const start = interval ? Math.floor(Math.min(time, Math.max(0, duration - 1)) / interval) * interval : time;
  const end = Math.min(start + interval, duration);
  const timeLabel = interval ? `${seconds(start)} – ${seconds(end)}` : seconds(time);
  const timeAt = (clientX: number) => {
    const offset = clientX - (plot.current?.getBoundingClientRect().left ?? 0) - left;
    return Math.max(0, Math.min(duration, Math.round(offset / (right - left) * extent)));
  };
  const timeTicks = ticks(0, duration / 1000, Math.max(1, Math.floor((right - left) / 85)));
  const markerX = x((start + end) / 2);
  const padding = timeLabel.length * 4;
  const labelX = Math.max(left + padding, Math.min(right - padding, markerX));

  return (
    <div className="ap-body">
      <div className="ap-plot" ref={plot}>
        <svg width="100%" height={334} role="img"
          aria-label={`Probability from 0 to ${seconds(duration)}. Use the time control to inspect the chart.`}
          onPointerMove={event => {
            if (!locked && event.pointerType === "mouse") setCursor(timeAt(event.clientX));
          }}
          onClick={event => {
            setCursor(timeAt(event.clientX));
            setLocked(true);
          }}>
          {[0, 25, 50, 75, 100].map(value => (
            <g key={value}>
              <line x1={left} x2={right} y1={y(value, 100)} y2={y(value, 100)} stroke="#dbe3ee" />
              <text x={left - 10} y={y(value, 100) + 4} textAnchor="end">{value}%</text>
            </g>
          ))}
          {timeTicks.map(value => (
            <g key={value}>
              <line x1={x(value * 1000)} x2={x(value * 1000)} y1={top} y2={bottom} stroke="#e9eef5" />
              <text x={x(value * 1000)} y={bottom + 23}
                textAnchor={x(value * 1000) > right - 22 ? "end" : "middle"}>{value}s</text>
            </g>
          ))}
          {interval > 0 && <rect x={x(start)} width={x(end) - x(start)} y={top} height={bottom - top} fill="#e2e8f0" />}
          {series.map((group, i) => {
            const color = colors[i % colors.length];
            const steps = group.points.map(point => `H${x(point.time)}V${y(point.count, group.total)}`).join("");
            const path = `M${left},${bottom}${steps}H${right}`;
            return (
              <g key={group.label}>
                {interval ? group.points.map(point => {
                  const binWidth = x(Math.min(duration, point.time + interval)) - x(point.time);
                  const barWidth = binWidth / series.length;
                  const barTop = y(point.count, group.total);
                  return <rect key={point.time} x={x(point.time) + i * barWidth} y={barTop} height={bottom - barTop}
                    width={Math.max(0.5, barWidth - Math.min(1.5, barWidth * 0.1))} fill={color} />;
                }) : (
                  <>
                    <path d={`${path}V${bottom}Z`} fill={color} opacity={0.06} />
                    <path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
                  </>
                )}
              </g>
            );
          })}
          <line x1={markerX} x2={markerX} y1={top - 6} y2={bottom} stroke="#475569" strokeDasharray="4 4" />
          <text x={labelX} y={18} textAnchor="middle" fontWeight={650}>{timeLabel}</text>
          {!interval && series.map((group, i) => (
            <circle key={group.label} cx={markerX} cy={y(countAt(group, time, 0), group.total)}
              r={5} fill={colors[i % colors.length]} stroke="white" strokeWidth={2} />
          ))}
        </svg>
        <input aria-label="Elapsed time" type="range" min={0} max={duration} step={1} value={time}
          aria-valuetext={timeLabel} onChange={event => {
            setCursor(Number(event.target.value));
            setLocked(true);
          }} />
        <div className="ap-axis-label">Elapsed time from task start</div>
      </div>
      <aside className="ap-readout">
        <div className="ap-time">
          <span>Inspect at</span>
          <InputNumber aria-label="Inspect at in seconds" min={0} max={fullDuration / 1000} precision={3}
            value={time / 1000} suffix="s" onChange={value => {
              if (value !== null) {
                if (value * 1000 > duration) onExpand();
                setCursor(Math.round(value * 1000));
                setLocked(true);
              }
            }} />
        </div>
        <div className="ap-window">{interval ? "During " : "By "}{timeLabel}</div>
        {series.map((group, i) => {
          const count = countAt(group, start, interval);
          return (
            <div className="ap-result" key={group.label}>
              <div><i style={{backgroundColor: colors[i % colors.length]}} />{group.label}</div>
              <strong>{percent(count, group.total)}</strong>
              <span>{count} of {group.total} pairs</span>
              <small>Across the task · {group.ever} of {group.total} pairs</small>
            </div>
          );
        })}
        {locked ? <Button onClick={() => setLocked(false)}>Follow pointer</Button> :
          <small>Move over the chart to inspect. Click to hold a time.</small>}
      </aside>
    </div>
  );
}

function ProbabilityView({data, dataSelector, onOpenDataManipulator, informationAction, snapshotActions}: TimelineViewProps) {
  const model = useMemo(() => data && probabilityData(data), [data]);
  const [selection, setSelection] = useState<string>();
  const [compare, setCompare] = useState(false);
  const [cumulative, setCumulative] = useState(true);
  const [fit, setFit] = useState(true);
  const [binSeconds, setBinSeconds] = useState(5);
  const interval = cumulative ? 0 : binSeconds * 1000;
  const action = model?.choices.find(choice => choice.id === selection) ?? model?.initial;
  const result = useMemo(() => model && action && probabilitySeries(model.pairs, action, compare, interval),
    [model, action, compare, interval]);
  const unavailable = model && result ? model.pairs.length - result.eligible : 0;
  const options = [false, true].map(logged => ({
    label: logged ? "Logged actions" : "Selected hierarchy",
    options: model?.choices.filter(choice => choice.logged === logged)
      .map(choice => ({label: choice.label, value: choice.id})) ?? [],
  })).filter(group => group.options.length);

  return (
    <div className="task-barchart action-probability">
      <div className="task-barchart-header">
        <h1>Action Probability</h1>
        <div className="task-barchart-actions">
          {informationAction}
          <Button type="primary" onClick={onOpenDataManipulator}>Data</Button>
          {snapshotActions}
        </div>
      </div>
      {dataSelector}
      {data && model && action && result ? (
        <>
          <div className="ap-controls">
            <div className="ap-choice">
              <span>Action</span>
              <Select aria-label="Action" showSearch={{optionFilterProp: "label"}} options={options}
                value={action.id} onChange={setSelection} popupMatchSelectWidth={false} />
            </div>
            <div>
              <span>Measure</span>
              <Segmented aria-label="Probability measure" value={cumulative ? "cumulative" : "interval"}
                options={[{label: "Cumulative", value: "cumulative"}, {label: "Per interval", value: "interval"}]}
                onChange={value => setCumulative(value === "cumulative")} />
            </div>
            {cumulative ? <div>
              <span>Time axis</span>
              <Select aria-label="Time axis" value={fit ? "fit" : "full"} onChange={value => setFit(value === "fit")}
                options={[{value: "fit", label: "Fit first occurrences"}, {value: "full", label: "Full duration"}]} />
            </div> : <div>
              <span>Interval</span>
              <Select aria-label="Interval" value={binSeconds} onChange={setBinSeconds}
                options={[1, 5, 10, 15, 30, 60].map(value => ({label: `${value}s`, value}))} />
            </div>}
            <div>
              <span>Compare</span>
              <Segmented aria-label="Compare groups" value={compare ? "system" : "all"}
                options={[{label: "All pairs", value: "all"}, {label: "By system", value: "system"}]}
                onChange={value => setCompare(value === "system")} />
            </div>
          </div>
          <section className="ap-card">
            <header>
              <div>
                <h2>{action.label}</h2>
                <p>{cumulative ? "Share of user–task pairs with a first occurrence by the indicated time."
                  : "Share of user–task pairs with at least one occurrence in each interval."}</p>
              </div>
              <span>{result.eligible} of {data.interactions.length} pairs included</span>
            </header>
            <ProbabilityChart series={result.series}
              duration={cumulative && fit ? fittedDuration(result.series, result.duration) : result.duration}
              fullDuration={result.duration} onExpand={() => setFit(false)} interval={interval} />
            <footer>
              Each eligible user–task pair counts once{cumulative ? "" : " per interval"}. Pairs stay in the denominator after finishing.
              {unavailable > 0 && ` Action unavailable for ${unavailable} ${unavailable === 1 ? "pair" : "pairs"}.`}
              {model.missingTiming > 0 && ` Invalid task times for ${model.missingTiming} ${model.missingTiming === 1 ? "pair" : "pairs"}.`}
            </footer>
          </section>
        </>
      ) : data && <div className="task-barchart-empty">No available actions for pairs with valid task times.</div>}
    </div>
  );
}

export default function ActionProbability(props: TimelineTabProps) {
  return (
    <TimelineTab {...props} source="actionProbability" view={ProbabilityView}
      information="Choose a hierarchy category or a logged action. Cumulative probability counts the first occurrence in each eligible user–task pair. Per interval counts each pair once in every interval where it acted. Both use a fixed denominator, including pairs with no occurrence." />
  );
}
