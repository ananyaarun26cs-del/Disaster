import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { SeverityLevel } from '../types/disaster';

const SEVERITY_STYLES: Record<
  SeverityLevel,
  { label: string; text: string; bar: string; icon: typeof Info }
> = {
  Low: {
    label: 'Low Risk',
    text: 'text-emerald-400',
    bar: 'bg-emerald-500',
    icon: CheckCircle2,
  },
  Medium: {
    label: 'Moderate Risk',
    text: 'text-yellow-400',
    bar: 'bg-yellow-400',
    icon: Info,
  },
  High: {
    label: 'High Risk',
    text: 'text-orange-400',
    bar: 'bg-orange-500',
    icon: AlertTriangle,
  },
  Critical: {
    label: 'Very High Risk',
    text: 'text-red-400',
    bar: 'bg-red-500',
    icon: ShieldAlert,
  },
};

export function SeverityLabel({
  severity,
  showIcon = true,
}: {
  severity: SeverityLevel;
  showIcon?: boolean;
}) {
  const cfg = SEVERITY_STYLES[severity] || SEVERITY_STYLES.Low;
  const Icon = cfg.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.text}`}>
      {showIcon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{cfg.label}</span>
    </span>
  );
}

export function getSeverityMapColor(severity: SeverityLevel): string {
  switch (severity) {
    case 'Critical':
      return '#dc2626'; // Red: Very high risk
    case 'High':
      return '#ea580c'; // Orange: High risk
    case 'Medium':
      return '#eab308'; // Yellow: Moderate risk
    default:
      return '#16a34a'; // Green: Low risk
  }
}
