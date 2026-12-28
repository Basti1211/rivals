import React, { useEffect, useMemo, useRef, useState } from "react";
import type { SubmissionRow, TaskRow } from "../../../../../types/dataTypes";

type TaskPerformanceHeatmapProps = {
  tasks: TaskRow[];
  submissions: SubmissionRow[];
  onTaskClick: (taskName: string) => void;
};

type HeatmapCell = {
  task: TaskRow;
  user: string;
  submissions: SubmissionRow[];
  wrongCount: number;
  correctCount: number;
  timeToCorrectMs: number | null;
};

type HeatmapModel = {
  users: string[];
  cells: Map<string, HeatmapCell>;
  maxTimeToCorrectMsByTask: Map<string, number>;
  maxCorrectCountByTask: Map<string, number>;
};

const cellKey = (user: string, taskName: string): string => `${user}::${taskName}`;

const makeTaskNameLookup = (tasks: TaskRow[]): Map<string, string> => {
  const lookup = new Map<string, string>();

  tasks.forEach((task) => {
    lookup.set(task.name, task.name);
    lookup.set(task.task_id, task.name);
  });

  return lookup;
};

const getFirstCorrectSubmission = (submissions: SubmissionRow[]): SubmissionRow | null => {
  return submissions
    .filter((submission) => submission.status === 1)
    .sort((a, b) => a.timestamp - b.timestamp)[0] ?? null;
};

const getTimeToCorrectMs = (task: TaskRow, submissions: SubmissionRow[]): number | null => {
  const firstCorrectSubmission = getFirstCorrectSubmission(submissions);

  if (!firstCorrectSubmission) {
    return null;
  }

  const firstSubmissionTimestamp = submissions
    .map((submission) => submission.timestamp)
    .sort((a, b) => a - b)[0];
  const startTime = task.started ?? firstSubmissionTimestamp;

  if (startTime === undefined) {
    return null;
  }

  return Math.max(0, firstCorrectSubmission.timestamp - startTime);
};

const getTaskDurationMs = (task: TaskRow): number | null => {
  if (task.started === null || task.ended === null || task.ended <= task.started) {
    return null;
  }

  return task.ended - task.started;
};

const buildHeatmapModel = (tasks: TaskRow[], submissions: SubmissionRow[]): HeatmapModel => {
  const taskNameLookup = makeTaskNameLookup(tasks);
  const submissionsByCell = new Map<string, SubmissionRow[]>();
  const usersWithKnownTaskSubmission = new Set<string>();

  submissions.forEach((submission) => {
    const taskName = taskNameLookup.get(submission.task_id);

    if (!taskName) {
      return;
    }

    usersWithKnownTaskSubmission.add(submission.user);

    const key = cellKey(submission.user, taskName);
    submissionsByCell.set(key, [...(submissionsByCell.get(key) ?? []), submission]);
  });

  const users = Array.from(usersWithKnownTaskSubmission).sort();
  const cells = new Map<string, HeatmapCell>();
  const maxTimeToCorrectMsByTask = new Map<string, number>();
  const maxCorrectCountByTask = new Map<string, number>();

  tasks.forEach((task) => {
    maxTimeToCorrectMsByTask.set(task.name, getTaskDurationMs(task) ?? 0);
    maxCorrectCountByTask.set(task.name, 0);
  });

  users.forEach((user) => {
    tasks.forEach((task) => {
      const key = cellKey(user, task.name);
      const cellSubmissions = submissionsByCell.get(key) ?? [];
      const correctCount = cellSubmissions.filter((submission) => submission.status === 1).length;
      const wrongCount = cellSubmissions.filter((submission) => submission.status === -1).length;
      const timeToCorrectMs = task.finished_after_correct_answer
        ? getTimeToCorrectMs(task, cellSubmissions)
        : null;

      if (timeToCorrectMs !== null) {
        maxTimeToCorrectMsByTask.set(
          task.name,
          Math.max(maxTimeToCorrectMsByTask.get(task.name) ?? 0, timeToCorrectMs),
        );
      }

      if (!task.finished_after_correct_answer) {
        maxCorrectCountByTask.set(
          task.name,
          Math.max(maxCorrectCountByTask.get(task.name) ?? 0, correctCount),
        );
      }

      cells.set(key, {
        task,
        user,
        submissions: cellSubmissions,
        wrongCount,
        correctCount,
        timeToCorrectMs,
      });
    });
  });

  return { users, cells, maxTimeToCorrectMsByTask, maxCorrectCountByTask };
};

const MIN_TASK_WIDTH = 72;
const countScale = ["#dcf6ef", "#a9e8d9", "#61d2bc", "#117e72", "#00564f"];
const timeScale = ["#e0efff", "#b6dafe", "#7bb9fa", "#2f6dc4", "#1e448c"];

const getCellStyle = (cell: HeatmapCell, model: HeatmapModel): React.CSSProperties => {
  if (cell.correctCount === 0) {
    return {};
  }

  const name = cell.task.name;
  const { timeToCorrectMs } = cell;
  const timed = timeToCorrectMs !== null;
  const scale = timed ? timeScale : countScale;
  const score = timed
    ? 1 - timeToCorrectMs / (model.maxTimeToCorrectMsByTask.get(name) || 1)
    : cell.correctCount / (model.maxCorrectCountByTask.get(name) || 1);
  const level = Math.min(scale.length - 1, Math.floor(score * scale.length));

  return {
    backgroundColor: scale[level],
    color: level >= 3 ? "#fff" : "#102535",
  };
};

const formatTime = (milliseconds: number): string => {
  const seconds = milliseconds / 1000;
  return Number.isInteger(seconds) ? `${seconds}s` : `${seconds.toFixed(1)}s`;
};

const getCellLabel = (cell: HeatmapCell): string => {
  if (cell.task.finished_after_correct_answer) {
    return cell.timeToCorrectMs === null ? "" : formatTime(cell.timeToCorrectMs);
  }

  return cell.correctCount > 0 ? String(cell.correctCount) : "";
};

const getCellTitle = (cell: HeatmapCell): string => {
  if (cell.submissions.length === 0) {
    return `${cell.user} / ${cell.task.name}: no submissions`;
  }

  if (cell.task.finished_after_correct_answer) {
    const performance = cell.timeToCorrectMs === null
      ? "not solved"
      : `time to correct: ${formatTime(cell.timeToCorrectMs)}`;
    return `${cell.user} / ${cell.task.name}: ${performance}, ${cell.wrongCount} wrong`;
  }

  return `${cell.user} / ${cell.task.name}: ${cell.correctCount} correct, ${cell.wrongCount} wrong`;
};

const ColorKey: React.FC<{ scale: string[]; label: string }> = ({ scale, label }) => (
  <div className="performance-key">
    <div className="performance-scale" aria-hidden="true">
      {scale.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
    </div>
    {label}
  </div>
);

const TaskPerformanceHeatmap: React.FC<TaskPerformanceHeatmapProps> = ({
  tasks,
  submissions,
  onTaskClick,
}) => {
  const model = useMemo(
    () => buildHeatmapModel(tasks, submissions),
    [tasks, submissions],
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const userHeadingRef = useRef<HTMLTableCellElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const viewport = scrollRef.current;
    const userHeading = userHeadingRef.current;
    if (!viewport || !userHeading) return;

    const updateNavigation = () => {
      setCanScrollLeft(viewport.scrollLeft > 1);
      setCanScrollRight(viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1);
    };

    // Fit whole task columns in the space beside the pinned user names.
    const observer = new ResizeObserver(() => {
      const available = viewport.clientWidth - userHeading.getBoundingClientRect().width;
      const visible = Math.max(1, Math.floor(available / MIN_TASK_WIDTH));
      viewport.style.setProperty("--task-width", `${available / visible}px`);
      updateNavigation();
    });
    observer.observe(viewport);
    viewport.addEventListener("scroll", updateNavigation);
    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", updateNavigation);
    };
  }, [model]);

  const scrollTasks = (direction: number) => {
    const viewport = scrollRef.current;
    const userHeading = userHeadingRef.current;
    if (!viewport || !userHeading) return;

    viewport.scrollBy({ left: direction * (viewport.clientWidth - userHeading.offsetWidth) });
  };

  if (model.users.length === 0) {
    return (
      <>
        <h1>Performance</h1>
        <p className="task-visualization-status">No submissions loaded yet.</p>
      </>
    );
  }

  return (
    <>
      <div className="performance-heading">
        <h1>Performance</h1>
        {(canScrollLeft || canScrollRight) && (
          <div className="performance-navigation">
            <button type="button" aria-label="Previous tasks" disabled={!canScrollLeft} onClick={() => scrollTasks(-1)}>
              ←
            </button>
            <button type="button" aria-label="Next tasks" disabled={!canScrollRight} onClick={() => scrollTasks(1)}>
              →
            </button>
          </div>
        )}
      </div>
      <div className="performance-panel">
        <div className="performance-heatmap-wrap" ref={scrollRef} tabIndex={0} role="region" aria-label="Task performance">
          <table className="performance-heatmap" aria-label="Performance by user and task">
            <thead>
              <tr>
                <th ref={userHeadingRef} scope="col">User</th>
                {tasks.map((task) => (
                  <th scope="col" key={task.name}>
                    <button
                      className="performance-task-button"
                      type="button"
                      title={`View ${task.name}`}
                      onClick={() => onTaskClick(task.name)}
                    >
                      <span>{task.name}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {model.users.map((user) => (
                <tr key={user}>
                  <th scope="row" title={user}><span>{user}</span></th>
                  {tasks.map((task) => {
                    const cell = model.cells.get(cellKey(user, task.name));
                    if (!cell) return <td key={task.name} />;

                    const title = getCellTitle(cell);
                    return (
                      <td key={task.name} title={title} aria-label={title} style={getCellStyle(cell, model)}>
                        <div className="performance-cell">
                          {getCellLabel(cell) || "–"}
                          {cell.wrongCount > 0 && (
                            <span className="performance-wrong">× {cell.wrongCount}</span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="performance-legend">
          {tasks.some((task) => !task.finished_after_correct_answer) && (
            <ColorKey scale={countScale} label="More correct answers" />
          )}
          {tasks.some((task) => task.finished_after_correct_answer) && (
            <ColorKey scale={timeScale} label="Faster correct answer" />
          )}
          <div className="performance-key"><span className="performance-wrong">×</span> Wrong answers</div>
          <div className="performance-key"><span className="performance-empty">–</span> No correct answer</div>
        </div>
      </div>
    </>
  );
};

export default TaskPerformanceHeatmap;
