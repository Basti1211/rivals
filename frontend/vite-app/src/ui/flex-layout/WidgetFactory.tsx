import {TabNode} from 'flexlayout-react';
import DataLoader from "./components/sidebars/Left/DataLoader.js";
import TaskVisualization from "./components/sidebars/Right/TaskAndAnswers.js";
import CountBarchart from './components/visualizations/CountBarchart/CountBarchart.tsx';
import DurationBarchart from './components/visualizations/DurationBarchart/DurationBarchart.tsx';
import SearchLines2, {SearchActivity} from './components/visualizations/SearchLines2/SearchLines2.tsx';
import ActionProbability from './components/visualizations/ActionProbability/ActionProbabilityView.tsx';
import StrategyAnalysis from './components/visualizations/StrategyAnalysis/StrategyAnalysis.tsx';
import Summary from './components/visualizations/summary/Summary.tsx';
import ExplanationVideo from './components/help/ExplanationVideo.tsx';
import type {FetchInteractionDataResponse} from "../../types/dataTypes.tsx";

type VisualizationTabConfig = {
    initialData?: FetchInteractionDataResponse | null;
};

const getInitialData = (node: TabNode): FetchInteractionDataResponse | null => {
    const config = node.getConfig() as VisualizationTabConfig | undefined;

    return config?.initialData ? structuredClone(config.initialData) : null;
};


/**
 * Function used by WindowManagerLayout (Flexlayout) to create new windows using the component field as identifier.
 * Here we define what each component shall entail and return the corresponding div to be inserted
 * **/
export const factory = (node: TabNode) => {
    const component = node.getComponent();
    switch (component) {
        case 'data-loader':
            return <DataLoader/>;
        case 'task-visualization':
            return <TaskVisualization/>;
        case "countBarchart":
            return <CountBarchart visualizationId={node.getId()} initialData={getInitialData(node)}/>
        case "durationBarchart":
            return <DurationBarchart visualizationId={node.getId()} initialData={getInitialData(node)}/>
        case "actionProbability":
            return <ActionProbability visualizationId={node.getId()} initialData={getInitialData(node)}/>;
        case "searchActivity":
            return <SearchActivity visualizationId={node.getId()} initialData={getInitialData(node)}/>;
        case "searchLines2":
            return <SearchLines2 visualizationId={node.getId()} initialData={getInitialData(node)}/>
        case "strategyAnalysis":
            return <StrategyAnalysis visualizationId={node.getId()} initialData={getInitialData(node)}/>;
        case "summary":
            return <Summary/>;
        case "explanationVideo":
            return <ExplanationVideo/>;
        default:
            return null;

    }

};
