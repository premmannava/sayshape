# SayShape (next release)

## New

- Charts have a "Change chart shape" button. A small icon at a chart's top right opens a list of the shapes that suit its data (bars, bars across, line, area, pie, donut, or stacked bars where the model wrote them); choosing one redraws the chart at once, with no model call. It works with the keyboard and screen readers, and saved pictures never show it. Turn it off with the engine option `changeChartShape: false` (also through `options` in the React, Vue, Svelte and web component wrappers), `--no-change-chart-shape` on the MCP server (or `"change-chart-shape": false` in its settings file), or `?shapes=0` in the playground.
