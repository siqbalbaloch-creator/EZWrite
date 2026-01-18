import type { LogicView } from './types';

export const buildLogicViewExplanation = (view: LogicView): string[] => view.explain;
