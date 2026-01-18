export interface LogicView {
  sources: string[];
  joins: Array<{
    left: string;
    right: string;
    leftKey: string;
    rightKey: string;
    type: string;
  }>;
  unitChecks: string[];
  aggregations: string[];
}
