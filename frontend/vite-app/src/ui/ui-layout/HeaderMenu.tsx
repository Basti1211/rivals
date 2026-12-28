import React from 'react';
import {Button, Layout} from 'antd';
import {useLayout} from "../flex-layout/flex-layout-context/LayoutManagerContext.tsx";
import "./HeaderMenu.css";

const {Header} = Layout;

const HeaderMenu: React.FC = () => {

    const {addTabToActiveTabSet} = useLayout();

     const handleCountBarchart = () => {
        addTabToActiveTabSet("Count Barchart", "countBarchart");
    };
     const handleDurationBarchart = () => {
        addTabToActiveTabSet("Duration Barchart", "durationBarchart");
    };
     const handleSearchLines2 = () => {
        addTabToActiveTabSet("Search Lines", "searchLines2");
    };
    const handleSearchActivity = () => {
        addTabToActiveTabSet("Search Activity", "searchActivity");
    };
    const handleActionProbability = () => {
        addTabToActiveTabSet("Action Probability", "actionProbability");
    };
    const handleStrategyAnalysis = () => {
        addTabToActiveTabSet("Strategy Analysis", "strategyAnalysis");
    };
    const handleSummary = () => {
        addTabToActiveTabSet("Summary", "summary");
    };
    const handleExplanationVideo = () => {
        addTabToActiveTabSet("Explanation Video", "explanationVideo");
    };

    return (
        <Header className="app-header">
            <div className="app-header__brand">
                <div>
                    <p className="app-header__eyebrow">Data Analysis and Visualization</p>
                    <h1 className="app-header__title">RIVALS: Visualizing Interaction Logs</h1>
                </div>
            </div>

            <div className="app-header__actions">
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleCountBarchart}
                >
                    Count Barchart
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleDurationBarchart}
                >
                    Duration Barchart
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleSearchLines2}
                >
                    Search Lines
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleSearchActivity}
                >
                    Search Activity
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleActionProbability}
                >
                    Action Probability
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleStrategyAnalysis}
                >
                    Strategy Analysis
                </Button>
                <Button
                    className="app-header__summary-button"
                    type="primary"
                    onClick={handleSummary}
                >
                    Summary
                </Button>
                <Button
                    className="app-header__summary-button app-header__video-button"
                    type="primary"
                    onClick={handleExplanationVideo}
                >
                    Explanation Video
                </Button>
            </div>
        </Header>
    );
};

export default HeaderMenu;
