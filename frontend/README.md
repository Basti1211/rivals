# RIVALS Frontend

The RIVALS frontend is a React, TypeScript, and Vite application for loading retrieval log data and exploring it through interactive visualizations. It uses Ant Design for UI controls, FlexLayout for dockable panels, and D3 for visualization rendering.

## Application Overview

The main application shell is a full-height FlexLayout workspace:

- The header contains buttons for opening visualization tabs.
- The left border panel contains the data loader.
- The right border panel contains task and answer views.
- The central workspace starts with a summary view and can contain additional visualization tabs.

Current visualization components include:

- `Summary`: Combined overview of loaded interaction data.
- `Count Barchart`: Action frequency analysis.
- `Duration Bar Chart`: Estimated task-time distribution by action.
- `Search Lines`: Timeline-style interaction visualization.
- `Search Activity`: An overview and detailed activity tracks for each user and task.
- `Action Probability`: Cumulative and per-interval frequencies of a chosen action.
- `Strategy Analysis`: Analysis views for classifier, motif, and efficiency workflows.

### Search Activity

Open **Search Activity** from the main toolbar and choose users and tasks with **Data**. To start from an existing chart, choose **Open as → Search Activity**. Each tab has independent filters, grouping, rank settings and time selections.

Choose a group and select a row in the overview. The rows share an elapsed-time axis. Choose **Group by → User x Task** to compare all loaded pairs in a matrix. Each row represents a user and each column represents a task. Click a timeline to inspect that pair below the matrix. A dash indicates a missing pair.

In **Data**, use **H** beside a user or system to select hierarchy nodes. The detail chart groups each active event by the selected node assigned to its leaf, using the same `abstract_type` as Count Barchart. Unmapped actions keep their logged names. **Interaction filters and extra lanes** follows those same selections. When you split a branch, its children get separate filters and colors in the overview and detail chart. Matching hierarchy paths share a filter across systems. If one system keeps the parent, its filter stays separate. You can mark nodes within a filter with diamonds. Overlays can repeat events from the main lanes and do not increase the interaction total.

Bar heights represent event counts in adaptive time bins. The rank line shows the best recorded rank at each timestamp, with gaps for missing ranks. Its logarithmic scale runs from 0 at the bottom to 1,000 at the top. Higher ranks appear at the top and retain their exact values in the inspector. Amber triangles mark possible PraK overlooks using the Search Lines scroll rule. Click the chart or step through timestamps to inspect simultaneous events and their metadata. Drag across the detail chart and choose **Open Selection as...** to analyze a range in a count or duration chart.

### Action Probability

Open **Action Probability** from the toolbar or use **Open as** on an existing chart. Use **Data** to choose user–task pairs and hierarchy levels. Search **Action** for a selected hierarchy path or a logged action name.

- **Cumulative** shows the fraction of eligible pairs that recorded the action at least once from task start through time *t*, including actions exactly at *t*. Only the first occurrence matters. The fitted axis shows all first occurrences. Choose **Full duration** to see the rest of the task window.
- **Per interval** counts a pair once in every time interval in which the action occurred. Intervals include their start and exclude their end, except for the final interval, which includes the last timestamp.

The denominator stays fixed, including pairs that finished early or never recorded the action. It includes pairs with valid task times whose user has the selected hierarchy path or logged action available. Unmapped actions are available for users who logged them in the loaded data. Cancelled, unselected and inactive events are excluded. **By system** calculates each system's percentages separately. These percentages describe the loaded observations.

Hover over the chart or drag the time slider to inspect counts. Click to hold a time, or enter seconds in **Inspect at**.

## Data Loading

The frontend accepts JSON files through the data loader and sends them to the backend. Supported uploads are:

- Task metadata.
- Task answers/submissions.
- System-specific interaction logs.
- Official DRES JSON exports through **Load DRES Logs**.

DRES imports are inspected before loading. The UI then asks for dataset names per DRES task group and video roots per dataset before submitting the import request.

Detailed input formats are documented in the root [README.md](../README.md#input-formats).

## API Communication

Frontend API helpers live in `vite-app/src/api-handler/Requests.ts`. They use relative `/api` URLs so the same frontend code works in both local development and deployment:

- In local Docker development, Vite proxies `/api` to the backend service.
- In deployed builds, the Nginx configuration can proxy `/api` to the configured backend host and port.

## Project Structure

- `vite-app/`: Main React/Vite application.
- `vite-app/src/App.tsx`: Application shell and providers.
- `vite-app/src/api-handler/`: Backend API request helpers.
- `vite-app/src/types/`: Shared frontend TypeScript data types.
- `vite-app/src/ui/ui-layout/`: Header and outer UI layout.
- `vite-app/src/ui/flex-layout/`: FlexLayout workspace, layout context, and widget factory.
- `vite-app/src/ui/flex-layout/components/sidebars/`: Data loading and task/answer side panels.
- `vite-app/src/ui/flex-layout/components/visualizations/`: Visualization components.
- `dev.Dockerfile`: Development image used by Docker Compose.
- `nginx-deployment/`: Nginx template and entrypoint for serving built frontend assets with an API proxy.

## Docker Notes

The development Docker image installs dependencies inside the container and Docker Compose mounts `vite-app/` as the working source directory. `node_modules` is kept in a named Docker volume so host-specific dependencies do not overwrite container dependencies.

For IDE support on the host, install dependencies locally inside `frontend/vite-app`. Keep lockfiles up to date when changing dependencies.

## Related Documentation

- [Root project README](../README.md)
- [Backend README](../backend/README.md)
