import { IBrowserCompatibilityAdapter } from '../browser/types';
import { Workflow } from '../workflow/schema';
import { isExecutionActiveStatus } from './ExecutionController';
import { ExecutionSnapshotManager } from './ExecutionSnapshotManager';
import { RecoveryDetectionResult, VersionedExecutionSnapshot } from './types';

export interface RecoveryCheckDeps {
  adapter: IBrowserCompatibilityAdapter;
  snapshotManager: ExecutionSnapshotManager;
  getWorkflowById: (workflowId: string) => Promise<Workflow | null>;
}

/**
 * Inspects persisted execution snapshots for interrupted runs and determines
 * whether resumption is provably safe or must be restricted to manual restart / report view.
 */
export class RecoveryManager {
  constructor(private readonly deps: RecoveryCheckDeps) {}

  async detectInterruptedExecution(): Promise<RecoveryDetectionResult> {
    const snapshots = await this.deps.snapshotManager.listSnapshots();
    const interrupted = snapshots.find((s) => isExecutionActiveStatus(s.status));

    if (!interrupted) {
      return {
        hasInterruptedRun: false,
        snapshot: null,
        canResumeSafely: false,
        reason: 'No interrupted workflow execution detected.',
        workflowExists: false,
        workflowModified: false,
        tabExists: null,
        hasAmbiguousAction: false,
        recommendedAction: 'discard',
      };
    }

    return await this.evaluateSnapshotSafety(interrupted);
  }

  async evaluateSnapshotSafety(
    snapshot: VersionedExecutionSnapshot
  ): Promise<RecoveryDetectionResult> {
    const workflow = await this.deps.getWorkflowById(snapshot.workflowId);
    const workflowExists = Boolean(workflow);

    let workflowModified = false;
    if (workflow) {
      const updatedChanged = workflow.updatedAt !== snapshot.workflowUpdatedAt;
      const countChanged = workflow.nodes.length !== snapshot.nodeCount;
      const nextMissing =
        snapshot.nextNodeId !== null &&
        !workflow.nodes.some((n) => n.id === snapshot.nextNodeId);
      workflowModified = updatedChanged || countChanged || nextMissing;
    }

    let tabExists: boolean | null = null;
    if (snapshot.currentTabId !== null && this.deps.adapter.isExtensionContext) {
      try {
        const tab = await this.deps.adapter.tabs.getTabInfo(snapshot.currentTabId);
        tabExists = Boolean(tab && tab.id !== null);
      } catch {
        tabExists = false;
      }
    }

    const paginationAmbiguous =
      snapshot.paginationState?.lastCheckpointPhase === 'navigating_next';
    const hasAmbiguousAction = Boolean(snapshot.pendingAmbiguousAction || paginationAmbiguous);

    if (!workflowExists) {
      return {
        hasInterruptedRun: true,
        snapshot,
        canResumeSafely: false,
        reason: 'The original workflow was deleted or cannot be found. You can still view the partial report or discard this snapshot.',
        workflowExists: false,
        workflowModified: false,
        tabExists,
        hasAmbiguousAction,
        recommendedAction: 'report_only',
      };
    }

    if (hasAmbiguousAction) {
      return {
        hasInterruptedRun: true,
        snapshot,
        canResumeSafely: false,
        reason:
          snapshot.pendingActionReason ||
          (paginationAmbiguous
            ? 'AMBIGUOUS_RECOVERY_STATE: Pagination stopped while navigating to the next page before extraction completed. Restart or review collected pages manually to avoid duplicate navigation.'
            : 'Execution stopped during a browser interaction whose completion is uncertain. To prevent duplicate clicks or form submissions, automatic resume is disabled.'),
        workflowExists: true,
        workflowModified,
        tabExists,
        hasAmbiguousAction: true,
        recommendedAction: 'restart',
      };
    }

    if (workflowModified) {
      return {
        hasInterruptedRun: true,
        snapshot,
        canResumeSafely: false,
        reason:
          'The workflow structure was modified after this checkpoint was saved. Restart the workflow cleanly to apply current changes.',
        workflowExists: true,
        workflowModified: true,
        tabExists,
        hasAmbiguousAction: false,
        recommendedAction: 'restart',
      };
    }

    if (tabExists === false) {
      return {
        hasInterruptedRun: true,
        snapshot,
        canResumeSafely: false,
        reason: `The browser tab (#${snapshot.currentTabId}) associated with this run was closed. Restart the workflow cleanly.`,
        workflowExists: true,
        workflowModified: false,
        tabExists: false,
        hasAmbiguousAction: false,
        recommendedAction: 'restart',
      };
    }

    if (!snapshot.nextNodeId) {
      return {
        hasInterruptedRun: true,
        snapshot,
        canResumeSafely: false,
        reason: 'No remaining safe continuation step exists in this checkpoint.',
        workflowExists: true,
        workflowModified: false,
        tabExists,
        hasAmbiguousAction: false,
        recommendedAction: 'report_only',
      };
    }

    return {
      hasInterruptedRun: true,
      snapshot,
      canResumeSafely: true,
      reason: 'Checkpoint verified cleanly before the next deterministic step. Ready to resume safely or restart.',
      workflowExists: true,
      workflowModified: false,
      tabExists,
      hasAmbiguousAction: false,
      recommendedAction: 'resume',
    };
  }
}
