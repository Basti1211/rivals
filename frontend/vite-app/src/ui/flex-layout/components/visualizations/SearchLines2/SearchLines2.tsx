import {TimelineTab, type TimelineTabProps} from "../common/TimelineTab";
import SearchLines2View, {SearchActivityView} from "./SearchLines2View";
import "./searchLines2.css";

export function SearchActivity(props: TimelineTabProps) {
  return (
    <TimelineTab
      {...props}
      source="searchActivity"
      view={SearchActivityView}
      information="Compare activity across users or tasks. Use Data to select hierarchy nodes for each user or system. Each activity row groups events by the selected abstraction. Click a timestamp to see simultaneous events or drag across the detail chart to select a time range."
    />
  );
}

export default function SearchLines2(props: TimelineTabProps) {
  return (
    <TimelineTab
      {...props}
      source="searchLines2"
      view={SearchLines2View}
      information="Compare individual interaction sequences by task, user or task group. Switch between frame and video rank, add hierarchy overlays, zoom into a band or select time ranges to open as count or duration charts."
    />
  );
}
