import type { ActionLedgerData, ActionRecord } from './types';

export class ActionLedger {
  private readonly entries: ActionRecord[];

  constructor(entries: ActionRecord[] = []) {
    this.entries = [...entries];
  }

  public static empty(): ActionLedger {
    return new ActionLedger();
  }

  public record(action: Omit<ActionRecord, 'timestamp'> & { timestamp?: string }): ActionLedger {
    const timestamp = action.timestamp ?? new Date().toISOString();
    const entry: ActionRecord = { ...action, timestamp };
    return new ActionLedger([...this.entries, entry]);
  }

  public get ledger(): ActionLedgerData {
    return { entries: [...this.entries] };
  }
}
