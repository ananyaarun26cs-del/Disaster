import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Mail, MessageSquare, Send, Trash2 } from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { SeverityLabel } from '../components/SeverityLabel';
import { useAuth } from '../context/AuthContext';
import { usePlatformData } from '../context/PlatformDataContext';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { HazardType, SeverityLevel } from '../types/disaster';

export function AlertsPage() {
  const { user, privateContact, isResponder, isAdmin, updateContactPreferences } = useAuth();
  const { zones, alerts, subscriptions, refreshFirestoreData } = usePlatformData();

  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Acknowledged' | 'Resolved'>('All');

  const [subZoneId, setSubZoneId] = useState(zones[0]?.id || 'wayanad-meppadi');
  const [subSeverity, setSubSeverity] = useState<'Medium' | 'High' | 'Critical'>('High');
  const [subEmail, setSubEmail] = useState(true);
  const [subSms, setSubSms] = useState(true);
  const [phoneInput, setPhoneInput] = useState(privateContact?.phone || '');
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [savingSub, setSavingSub] = useState(false);

  const [alertZoneId, setAlertZoneId] = useState(zones[0]?.id || 'guwahati-brahmaputra');
  const [alertHazard, setAlertHazard] = useState<HazardType>('Flood');
  const [alertSeverity, setAlertSeverity] = useState<SeverityLevel>('High');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertAction, setAlertAction] = useState('');
  const [channelEmail, setChannelEmail] = useState(true);
  const [channelSms, setChannelSms] = useState(true);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchReceipt, setDispatchReceipt] = useState<string | null>(null);

  const visibleAlerts = alerts.filter((a) =>
    statusFilter === 'All' ? true : a.status === statusFilter
  );

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;
    const zone = zones.find((z) => z.id === subZoneId);
    if (!zone) return;

    setSavingSub(true);
    setSubStatus(null);
    try {
      if (phoneInput.trim() || privateContact) {
        await updateContactPreferences({
          phone: (phoneInput || privateContact?.phone || '').slice(0, 24),
          emailOptIn: subEmail,
          smsOptIn: subSms,
          alertThreshold: subSeverity,
        });
      }
      const subId = `${user.uid.slice(0, 24)}_${zone.id}`;
      const subRef = doc(db, 'alertSubscriptions', subId);
      try {
        await setDoc(subRef, {
          userId: user.uid,
          zoneId: zone.id,
          zoneName: zone.name.slice(0, 100),
          minSeverity: subSeverity,
          emailEnabled: subEmail,
          smsEnabled: subSms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `alertSubscriptions/${subId}`);
      }
      await refreshFirestoreData();
      setSubStatus(`Subscribed to ${zone.name} (${subSeverity}+).`);
    } catch (err) {
      setSubStatus(err instanceof Error ? err.message : 'Unable to save subscription.');
    } finally {
      setSavingSub(false);
    }
  };

  const handleDeleteSub = async (subId: string) => {
    try {
      await deleteDoc(doc(db, 'alertSubscriptions', subId));
      await refreshFirestoreData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `alertSubscriptions/${subId}`);
    }
  };

  const handleBroadcastAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isResponder) return;
    const zone = zones.find((z) => z.id === alertZoneId);
    if (!zone) return;

    const channels: ('Email' | 'SMS' | 'Dashboard')[] = ['Dashboard'];
    if (channelEmail) channels.push('Email');
    if (channelSms) channels.push('SMS');

    const alertId = `alert_${Date.now().toString(36)}`;
    const recipientEstimate = alertSeverity === 'Critical' ? 12500 : alertSeverity === 'High' ? 5400 : 1800;

    setDispatching(true);
    setDispatchReceipt(null);
    try {
      await setDoc(doc(db, 'alerts', alertId), {
        zoneId: zone.id,
        zoneName: zone.name.slice(0, 100),
        hazardType: alertHazard,
        severity: alertSeverity,
        title: alertTitle.trim().slice(0, 140),
        message: alertMessage.trim().slice(0, 600),
        recommendedAction: alertAction.trim().slice(0, 400),
        channels,
        recipientCount: recipientEstimate,
        status: 'Active',
        issuedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const idToken = await user.getIdToken();
      const dispatchRes = await fetch('/api/alerts/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          zoneId: zone.id,
          zoneName: zone.name,
          severity: alertSeverity,
          channels,
          recipientCount: recipientEstimate,
          title: alertTitle.trim(),
        }),
      });
      if (!dispatchRes.ok) {
        const errBody = (await dispatchRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Gateway dispatch failed (HTTP ${dispatchRes.status}).`);
      }
      const receipt = await dispatchRes.json();

      setAlertTitle('');
      setAlertMessage('');
      setAlertAction('');
      await refreshFirestoreData();
      setDispatchReceipt(
        `Broadcast ${receipt.dispatchId} issued via ${channels.join(', ')} (${recipientEstimate.toLocaleString()} estimated recipients).`
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('Gateway dispatch')) {
        setDispatchReceipt(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `alerts/${alertId}`);
      }
    } finally {
      setDispatching(false);
    }
  };

  const handleUpdateAlertStatus = async (
    alertId: string,
    nextStatus: 'Acknowledged' | 'Resolved'
  ) => {
    if (!isResponder) return;
    try {
      await updateDoc(doc(db, 'alerts', alertId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await refreshFirestoreData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `alerts/${alertId}`);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            Early Warning &amp; Notification Center
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl">
            Manage real-time email and SMS threshold alerts for affected residents and dispatch verified hazard warnings across high-risk zones.
          </p>
        </div>
        <Link
          to="/sms-portal"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Open SMS Alert Portal &rarr;</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Bulletins Feed */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">Issued Warning Feed</h2>
            <div className="flex items-center gap-1 p-1 bg-[#0b1930] border border-sky-900/50 rounded-lg">
              {(['All', 'Active', 'Acknowledged', 'Resolved'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl divide-y divide-sky-900/40 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            {visibleAlerts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No warnings match the selected filter.
              </div>
            ) : (
              visibleAlerts.map((alert) => (
                <div key={alert.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <SeverityLabel severity={alert.severity} />
                      <span className="text-xs text-slate-400">
                        {alert.hazardType} · {alert.status}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-sky-300 tabular-nums">
                      {alert.recipientCount.toLocaleString()} recipients · {alert.channels.join(' / ')}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-white">{alert.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{alert.zoneName}</p>
                  </div>

                  <p className="text-sm text-slate-300">{alert.message}</p>

                  <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg text-xs text-slate-200">
                    <strong className="text-sky-300">Recommended Action:</strong> {alert.recommendedAction}
                  </div>

                  {isResponder && !alert.id.startsWith('alert-') && (
                    <div className="flex items-center gap-2 pt-1">
                      {alert.status === 'Active' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAlertStatus(alert.id, 'Acknowledged')}
                          className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#081326] border border-sky-800/60 hover:bg-[#11264a] rounded-md transition-colors cursor-pointer"
                        >
                          Mark Acknowledged
                        </button>
                      )}
                      {(alert.status !== 'Resolved' || isAdmin) && alert.status !== 'Resolved' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAlertStatus(alert.id, 'Resolved')}
                          className="px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-700/60 hover:bg-emerald-900/60 rounded-md transition-colors cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: User Alert Subscriptions + Responder Broadcaster */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Personal Email &amp; SMS Subscriptions
                </h2>
                <p className="text-xs text-slate-400">
                  Receive immediate notifications when zone threat levels cross thresholds
                </p>
              </div>
            </div>

            {!user ? (
              <div className="p-4 bg-[#081326] border border-sky-900/50 rounded-lg space-y-3">
                <p className="text-xs text-slate-300">
                  Sign in as a citizen or responder to register your email and SMS alert preferences.
                </p>
                <Link
                  to="/auth"
                  className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors"
                >
                  Sign In to Configure Alerts
                </Link>
              </div>
            ) : !user.emailVerified ? (
              <div className="p-4 bg-amber-950/50 border border-amber-700/60 rounded-lg text-xs text-amber-200">
                Please verify your email address on your Account page before saving alert subscriptions.
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Monitored Zone</span>
                  <select
                    value={subZoneId}
                    onChange={(e) => setSubZoneId(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">Trigger Threshold</span>
                    <select
                      value={subSeverity}
                      onChange={(e) =>
                        setSubSeverity(e.target.value as 'Medium' | 'High' | 'Critical')
                      }
                      className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="Medium">Medium &amp; Above</option>
                      <option value="High">High &amp; Critical</option>
                      <option value="Critical">Critical Only</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">SMS Mobile Number</span>
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subEmail}
                      onChange={(e) => setSubEmail(e.target.checked)}
                      className="rounded border-sky-700 bg-[#081326] text-sky-500"
                    />
                    <Mail className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>Email ({user.email})</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subSms}
                      onChange={(e) => setSubSms(e.target.checked)}
                      className="rounded border-sky-700 bg-[#081326] text-sky-500"
                    />
                    <MessageSquare className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>SMS Alert</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={savingSub}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {savingSub ? 'Saving Subscription...' : 'Save Zone Alert Subscription'}
                </button>

                {subStatus && (
                  <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{subStatus}</span>
                  </p>
                )}
              </form>
            )}

            {subscriptions.length > 0 && (
              <div className="pt-3 border-t border-sky-900/50 space-y-2">
                <p className="text-xs font-semibold text-sky-300">Your Active Zone Subscriptions</p>
                <div className="divide-y divide-sky-900/40">
                  {subscriptions.map((sub) => (
                    <div key={sub.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium text-slate-100">{sub.zoneName}</p>
                        <p className="text-slate-400">
                          {sub.minSeverity}+ · {[sub.emailEnabled && 'Email', sub.smsEnabled && 'SMS'].filter(Boolean).join(' & ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSub(sub.id)}
                        className="p-1.5 text-slate-400 hover:text-red-400 rounded cursor-pointer"
                        aria-label={`Remove subscription for ${sub.zoneName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Responder Warning Dispatcher
                </h2>
                <p className="text-xs text-slate-400">
                  Authorized responders and admins can issue live regional alerts
                </p>
              </div>
            </div>

            {!isResponder ? (
              <p className="text-xs text-slate-300 bg-[#081326] border border-sky-900/50 rounded-lg p-3.5">
                Emergency broadcast dispatch is restricted to verified Emergency Responders and Administrators. You can request responder verification in your Account profile.
              </p>
            ) : (
              <form onSubmit={handleBroadcastAlert} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">Target Zone</span>
                    <select
                      value={alertZoneId}
                      onChange={(e) => setAlertZoneId(e.target.value)}
                      className="w-full px-3 py-2 text-xs text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-300">Severity &amp; Hazard</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={alertSeverity}
                        onChange={(e) => setAlertSeverity(e.target.value as SeverityLevel)}
                        className="px-2 py-2 text-xs text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                      >
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Critical">Critical</option>
                      </select>
                      <select
                        value={alertHazard}
                        onChange={(e) => setAlertHazard(e.target.value as HazardType)}
                        className="px-2 py-2 text-xs text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                      >
                        <option value="Flood">Flood</option>
                        <option value="Landslide">Landslide</option>
                        <option value="Weather Anomaly">Anomaly</option>
                      </select>
                    </div>
                  </label>
                </div>

                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Alert Headline (e.g., Immediate Flood Evacuation Advisory)"
                  className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                />

                <textarea
                  required
                  minLength={5}
                  maxLength={600}
                  rows={2}
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  placeholder="Observed rainfall, river stage, or slope telemetry details..."
                  className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                />

                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={400}
                  value={alertAction}
                  onChange={(e) => setAlertAction(e.target.value)}
                  placeholder="Recommended action & nearest safe shelter..."
                  className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                />

                <div className="flex items-center gap-4 text-xs text-slate-200">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={channelEmail}
                      onChange={(e) => setChannelEmail(e.target.checked)}
                    />
                    <span>Email Blast</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={channelSms}
                      onChange={(e) => setChannelSms(e.target.checked)}
                    />
                    <span>SMS Gateway</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={dispatching}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-500 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {dispatching ? 'Broadcasting Alert...' : 'Broadcast Early Warning'}
                </button>

                {dispatchReceipt && (
                  <p className="text-xs text-emerald-400 font-medium">{dispatchReceipt}</p>
                )}
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
