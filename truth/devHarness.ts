import type { CanvasSection } from '../canvas/blockTypes';
import type { TableData } from '../models/dataStore';
import { analyzeTruth } from './index';

const buildTextSection = (content: string): CanvasSection => ({
  id: 'section-text',
  title: 'Narrative',
  order: 1,
  blocks: [
    {
      id: 'text-1',
      type: 'text',
      content,
    },
  ],
});

const buildSpreadsheetSection = (tableId: string): CanvasSection => ({
  id: 'section-data',
  title: 'Data',
  order: 2,
  blocks: [
    {
      id: 'spreadsheet-1',
      type: 'spreadsheet',
      tableId,
    },
  ],
});

const tableData = (rows: number[]): TableData => ({
  id: 'table-1',
  name: 'Mock',
  rows: rows.length,
  cols: 1,
  cells: {},
  createdAt: new Date(),
  updatedAt: new Date(),
  version: 1,
  columns: [
    {
      id: 'col-1',
      name: 'Revenue',
      type: 'number',
    },
  ],
  rowData: rows.map((value, index) => ({
    id: `row-${index}`,
    values: {
      'col-1': value,
    },
  })),
});

const runScenario = (title: string, content: string, rows: number[], multipleTables = false) => {
  const sections: CanvasSection[] = [buildTextSection(content), ...(!multipleTables ? [buildSpreadsheetSection('table-1')] : [])];
  const tableMap: Record<string, TableData> = { 'table-1': tableData(rows) };
  if (multipleTables) {
    sections.push({
      id: 'section-extra',
      title: 'Extra',
      order: 3,
      blocks: [
        {
          id: 'spreadsheet-2',
          type: 'spreadsheet',
          tableId: 'table-2',
        },
      ],
    });
    tableMap['table-2'] = tableData(rows);
  }
  const report = analyzeTruth(sections, tableMap);
  console.log(`\n${title}`);
  console.log(JSON.stringify(report, null, 2));
};

runScenario('Revenue increased true', 'Revenue increased', [100, 120]);
runScenario('Revenue increased false', 'Revenue increased', [120, 100]);
runScenario('Revenue exceeded 110 true', 'Revenue exceeded 110', [120]);
runScenario('Revenue increased unbound', 'Revenue increased', [100]);
runScenario('Two tables unbound', 'Revenue increased', [100, 120], true);
