export type ChartSnapshot = {
  id: string;
  chartType: 'bar' | 'line' | 'pie';
  derivedTableId: string;
};

type ChartListener = () => void;

const chartStore = new Map<string, ChartSnapshot>();
const chartListeners = new Set<ChartListener>();

const notifyChartListeners = () => {
  chartListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  });
};

export const registerChartBlock = (snapshot: ChartSnapshot) => {
  const previous = chartStore.get(snapshot.id);
  if (
    previous &&
    previous.chartType === snapshot.chartType &&
    previous.derivedTableId === snapshot.derivedTableId
  ) {
    return;
  }
  chartStore.set(snapshot.id, snapshot);
  notifyChartListeners();
};

export const unregisterChartBlock = (blockId: string) => {
  if (!chartStore.delete(blockId)) return;
  notifyChartListeners();
};

export const subscribeChartBlocks = (listener: ChartListener) => {
  chartListeners.add(listener);
  return () => {
    chartListeners.delete(listener);
  };
};

export const getChartBlock = (blockId: string) => {
  return chartStore.get(blockId) ?? null;
};

export const getChartBlocks = () => {
  return Array.from(chartStore.values());
};
