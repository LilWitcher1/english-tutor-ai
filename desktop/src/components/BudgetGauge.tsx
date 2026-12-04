import type { MonthlyUsageSummary } from '../../../src/db/repositories/usageRepo';

interface BudgetGaugeProps {
  monthlyUsage: MonthlyUsageSummary;
  budgetEur: number;
}

export function BudgetGauge({ monthlyUsage, budgetEur }: BudgetGaugeProps) {
  const spent = monthlyUsage.estimatedCostEur;
  const pct = Math.min(100, Math.round((spent / Math.max(1, budgetEur)) * 100));
  const fillColor =
    pct >= 95
      ? 'var(--danger)'
      : pct >= 80
        ? 'var(--warning)'
        : 'var(--success)';

  return (
    <div className="budget-box">
      <div className="row-between">
        <strong>Presupuesto mensual ({monthlyUsage.yearMonth})</strong>
        <strong style={{ color: fillColor }}>
          {spent.toFixed(4)} € / {budgetEur.toFixed(2)} € ({pct}%)
        </strong>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, backgroundColor: fillColor }}
        />
      </div>

      <div className="stats-grid">
        <div className="stat-tile">
          <div className="stat-val">{monthlyUsage.freeCallsCount}</div>
          <div className="muted tiny">Llamadas Free (0 €)</div>
        </div>
        <div className="stat-tile">
          <div className="stat-val">{monthlyUsage.paidCallsCount}</div>
          <div className="muted tiny">Llamadas Paid</div>
        </div>
        <div className="stat-tile">
          <div className="stat-val">{monthlyUsage.chatCallsCount}</div>
          <div className="muted tiny">Chat / Evaluación</div>
        </div>
        <div className="stat-tile">
          <div className="stat-val">{monthlyUsage.ttsCallsCount}</div>
          <div className="muted tiny">Voz IA TTS</div>
        </div>
      </div>
    </div>
  );
}
