/**
 * Browser-Side Persistent History Store (localStorage + JSON Export/Import)
 * Pre-seeds the 6 completed EMBA case studies on first visit and persists user runs
 * across page reloads without requiring a backend.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'feasib_dashboard_history_v1';

  function hydrateRecord(raw) {
    const {
      LocationEngine,
      FinancialEngine,
      ScoringEngine,
      CreditEngine,
      InsightsEngine
    } = global.FeasibEngines;

    const inputs = { ...raw.inputs };
    const locationProfile = LocationEngine.resolve(inputs);
    const financials = FinancialEngine.calculate(inputs);
    const scoring = ScoringEngine.evaluate(inputs, locationProfile, financials);
    const credit = CreditEngine.evaluate(inputs, locationProfile, financials);
    const insights = InsightsEngine.generate(inputs, locationProfile, financials, scoring, credit);

    return {
      id: raw.id || `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isReference: Boolean(raw.isReference),
      caseGroup: raw.caseGroup || '',
      modelVersion: raw.modelVersion || 'Live-v2.0',
      createdAt: raw.createdAt || new Date().toISOString(),
      title: raw.title || inputs.projectName || `${locationProfile.displayName} Feasibility`,
      inputs,
      locationProfile,
      financials,
      scoring,
      credit,
      insights
    };
  }

  function safeReadStorage() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function safeWriteStorage(records) {
    try {
      // Store compact input + metadata so formulas always stay fresh on load
      const compact = records.map((r) => ({
        id: r.id,
        isReference: Boolean(r.isReference),
        caseGroup: r.caseGroup || '',
        modelVersion: r.modelVersion || 'Live-v2.0',
        createdAt: r.createdAt,
        title: r.title,
        inputs: r.inputs
      }));
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }

  const HistoryStore = {
    getAll() {
      const existing = safeReadStorage();
      if (existing === null) {
        const seeded = global.FeasibCatalog.REFERENCE_CASES.map((rc) => hydrateRecord(rc));
        safeWriteStorage(seeded);
        return seeded;
      }
      return existing.map((item) => hydrateRecord(item));
    },

    saveRun(inputs, titleOverride) {
      const current = this.getAll();
      const record = hydrateRecord({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isReference: false,
        modelVersion: inputs.scoringMode === 'legacy_backtest' ? 'Backtest-v1' : 'Live-v2.0',
        createdAt: new Date().toISOString(),
        title: titleOverride || inputs.projectName,
        inputs: { ...inputs }
      });
      const updated = [record, ...current];
      safeWriteStorage(updated);
      return { record, all: updated };
    },

    deleteRun(id) {
      const updated = this.getAll().filter((r) => r.id !== id);
      safeWriteStorage(updated);
      return updated;
    },

    clearUserRuns() {
      const updated = this.getAll().filter((r) => r.isReference);
      safeWriteStorage(updated);
      return updated;
    },

    restoreReferenceCases() {
      const current = this.getAll();
      const existingIds = new Set(current.map((r) => r.id));
      const missingRefs = global.FeasibCatalog.REFERENCE_CASES
        .filter((rc) => !existingIds.has(rc.id))
        .map((rc) => hydrateRecord(rc));
      const updated = [...current, ...missingRefs];
      safeWriteStorage(updated);
      return updated;
    },

    exportJSON() {
      const all = this.getAll().map((r) => ({
        id: r.id,
        isReference: r.isReference,
        caseGroup: r.caseGroup,
        modelVersion: r.modelVersion,
        createdAt: r.createdAt,
        title: r.title,
        inputs: r.inputs
      }));
      return JSON.stringify({ exportedAt: new Date().toISOString(), version: '1.0', runs: all }, null, 2);
    },

    importJSON(jsonString) {
      const parsed = JSON.parse(jsonString);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.runs) ? parsed.runs : null;
      if (!list) throw new Error('Invalid JSON structure: expected { runs: [...] }');
      const current = this.getAll();
      const existingIds = new Set(current.map((r) => r.id));
      const imported = [];
      for (const item of list) {
        if (!item || typeof item.inputs !== 'object') continue;
        if (existingIds.has(item.id)) continue;
        existingIds.add(item.id);
        imported.push(hydrateRecord({ ...item }));
      }
      const updated = [...imported, ...current];
      safeWriteStorage(updated);
      return { importedCount: imported.length, all: updated };
    },

    hydrateRecord
  };

  global.FeasibStorage = HistoryStore;
})(window);
