import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  MessageSquareText,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { SeverityLabel } from '../components/SeverityLabel';
import { useAuth } from '../context/AuthContext';
import { usePlatformData } from '../context/PlatformDataContext';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { HazardType, HazardZoneRecord, SeverityLevel, ShelterRecord } from '../types/disaster';

interface SmsGatewayStatus {
  configured: boolean;
  provider: string;
  senderMask: string | null;
  maxChars: number;
  segmentChars: number;
}

interface SmsSendApiResult {
  gatewayRef: string;
  dispatchedAt: string;
  zoneId: string;
  zoneName: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  dispatchType: 'Responder Broadcast' | 'Citizen Self-Test';
  recipientCount: number;
  maskedRecipients: string;
  deliveryMode: 'Live Carrier (Twilio)' | 'Sandbox Preview';
  deliveryStatus: 'Delivered' | 'Queued' | 'Sandbox Logged' | 'Failed';
  segments: number;
  charCount: number;
  error?: string;
}

function findNearestShelterName(zone: HazardZoneRecord | undefined, shelters: ShelterRecord[]): string {
  if (!zone || shelters.length === 0) return 'District Relief Camp';
  const openShelters = shelters.filter((s) => s.status !== 'Full');
  const pool = openShelters.length > 0 ? openShelters : shelters;
  let nearest = pool[0];
  let minDist = Number.POSITIVE_INFINITY;
  for (const s of pool) {
    const dist = Math.hypot(s.lat - zone.lat, s.lng - zone.lng);
    if (dist < minDist) {
      minDist = dist;
      nearest = s;
    }
  }
  return nearest.name.split('(')[0].trim();
}

function buildLiveSmsTemplate(
  zone: HazardZoneRecord | undefined,
  hazard: HazardType,
  severity: SeverityLevel,
  shelters: ShelterRecord[]
): string {
  if (!zone) {
    return 'TERRASHIELD AI ALERT: Monitor local advisories and move to elevated relief shelters if rainfall intensifies. Emergency: 112.';
  }
  const shortZone = zone.name.split('–')[0].trim();
  const shelter = findNearestShelterName(zone, shelters);
  const msg = `TERRASHIELD AI [${severity.toUpperCase()} ${hazard.toUpperCase()}]: ${shortZone} risk ${zone.probability.toFixed(0)}%, rain ${zone.rainfallMmH.toFixed(1)}mm/h. Move to ${shelter}. Helpline: 112 / 1070.`;
  return msg.slice(0, 320);
}

function formatDispatchTimestamp(createdAt: unknown): string {
  if (!createdAt) return 'Just now';
  if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'toDate' in createdAt &&
    typeof (createdAt as { toDate: () => Date }).toDate === 'function'
  ) {
    return (createdAt as { toDate: () => Date }).toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (createdAt instanceof Date) {
    return createdAt.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Logged';
}

export function SmsPortalPage() {
  const { user, privateContact, isResponder, updateContactPreferences } = useAuth();
  const { zones, shelters, smsDispatches, subscriptions, refreshFirestoreData } = usePlatformData();

  const [gatewayStatus, setGatewayStatus] = useState<SmsGatewayStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [activeTab, setActiveTab] = useState<'citizen' | 'responder'>(
    isResponder ? 'responder' : 'citizen'
  );

  // Citizen SMS opt-in and self-test state
  const [phoneInput, setPhoneInput] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [alertThreshold, setAlertThreshold] = useState<'Medium' | 'High' | 'Critical'>('High');
  const [citizenZoneId, setCitizenZoneId] = useState(zones[0]?.id || 'wayanad-meppadi');
  const [citizenMessage, setCitizenMessage] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [sendingSelfTest, setSendingSelfTest] = useState(false);
  const [citizenFeedback, setCitizenFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Responder bulk SMS broadcast state
  const [respZoneId, setRespZoneId] = useState(zones[0]?.id || 'wayanad-meppadi');
  const [respHazard, setRespHazard] = useState<HazardType>(zones[0]?.hazardType || 'Flood');
  const [respSeverity, setRespSeverity] = useState<SeverityLevel>(zones[0]?.severity || 'High');
  const [respRecipientsText, setRespRecipientsText] = useState('');
  const [respMessage, setRespMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [respFeedback, setRespFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadGatewayStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/sms/status');
      if (res.ok) {
        const data = (await res.json()) as SmsGatewayStatus;
        setGatewayStatus(data);
      }
    } catch {
      setGatewayStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadGatewayStatus();
  }, []);

  useEffect(() => {
    if (privateContact) {
      setPhoneInput(privateContact.phone || '');
      setSmsOptIn(privateContact.smsOptIn);
      setAlertThreshold(privateContact.alertThreshold || 'High');
    }
  }, [privateContact]);

  useEffect(() => {
    if (zones.length === 0) return;
    if (!citizenMessage) {
      const z = zones.find((item) => item.id === citizenZoneId) || zones[0];
      setCitizenZoneId(z.id);
      setCitizenMessage(buildLiveSmsTemplate(z, z.hazardType, z.severity, shelters));
    }
    if (!respMessage) {
      const z = zones.find((item) => item.id === respZoneId) || zones[0];
      setRespZoneId(z.id);
      setRespHazard(z.hazardType);
      setRespSeverity(z.severity);
      setRespMessage(buildLiveSmsTemplate(z, z.hazardType, z.severity, shelters));
    }
  }, [zones, shelters, citizenZoneId, respZoneId, citizenMessage, respMessage]);

  const selectedCitizenZone = useMemo(
    () => zones.find((z) => z.id === citizenZoneId) || zones[0],
    [zones, citizenZoneId]
  );

  const selectedRespZone = useMemo(
    () => zones.find((z) => z.id === respZoneId) || zones[0],
    [zones, respZoneId]
  );

  const parsedRespNumbers = useMemo(() => {
    return Array.from(
      new Set(
        respRecipientsText
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 50);
  }, [respRecipientsText]);

  const maxChars = gatewayStatus?.maxChars ?? 320;
  const segmentChars = gatewayStatus?.segmentChars ?? 160;
  const citizenSegments = Math.max(1, Math.ceil(citizenMessage.trim().length / segmentChars));
  const respSegments = Math.max(1, Math.ceil(respMessage.trim().length / segmentChars));

  const persistDispatchRecord = async (
    receipt: SmsSendApiResult,
    messageText: string,
    sentByUid: string
  ) => {
    const dispatchId = `sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const recordRef = doc(db, 'smsDispatches', dispatchId);
    try {
      await setDoc(recordRef, {
        id: dispatchId,
        zoneId: receipt.zoneId.slice(0, 64),
        zoneName: receipt.zoneName.slice(0, 100),
        hazardType: receipt.hazardType,
        severity: receipt.severity,
        message: messageText.trim().slice(0, 320),
        recipientCount: receipt.recipientCount,
        maskedRecipients: receipt.maskedRecipients.slice(0, 240),
        deliveryMode: receipt.deliveryMode,
        deliveryStatus: receipt.deliveryStatus,
        dispatchType: receipt.dispatchType,
        gatewayRef: receipt.gatewayRef.slice(0, 120),
        sentBy: sentByUid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `smsDispatches/${dispatchId}`);
    }
  };

  const handleSaveSmsPreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;
    setSavingPrefs(true);
    setCitizenFeedback(null);
    try {
      await updateContactPreferences({
        phone: phoneInput.trim().slice(0, 24),
        emailOptIn: privateContact?.emailOptIn ?? true,
        smsOptIn,
        alertThreshold,
      });
      setCitizenFeedback({
        type: 'success',
        text: 'Mobile contact and SMS alert threshold saved to your private account record.',
      });
    } catch (err) {
      setCitizenFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save SMS preferences.',
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSendCitizenTestSms = async () => {
    if (!user || !user.emailVerified || !selectedCitizenZone) return;
    const phoneToUse = phoneInput.trim() || privateContact?.phone || '';
    if (!phoneToUse) {
      setCitizenFeedback({
        type: 'error',
        text: 'Enter a valid mobile number (e.g., +919876543210 or 10-digit Indian mobile) first.',
      });
      return;
    }

    setSendingSelfTest(true);
    setCitizenFeedback(null);
    try {
      if (phoneToUse !== (privateContact?.phone || '')) {
        await updateContactPreferences({
          phone: phoneToUse.slice(0, 24),
          emailOptIn: privateContact?.emailOptIn ?? true,
          smsOptIn,
          alertThreshold,
        });
      }

      const idToken = await user.getIdToken();
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          zoneId: selectedCitizenZone.id,
          zoneName: selectedCitizenZone.name,
          hazardType: selectedCitizenZone.hazardType,
          severity: selectedCitizenZone.severity,
          message: citizenMessage.trim(),
          recipients: [phoneToUse],
          dispatchType: 'Citizen Self-Test',
        }),
      });

      const body = (await res.json()) as SmsSendApiResult;
      if (!res.ok) {
        throw new Error(body.error || `SMS dispatch failed (HTTP ${res.status}).`);
      }

      await persistDispatchRecord(body, citizenMessage.trim(), user.uid);
      await refreshFirestoreData();

      setCitizenFeedback({
        type: 'success',
        text: `${body.deliveryMode}: ${body.deliveryStatus} to ${body.maskedRecipients} (Ref ${body.gatewayRef}).`,
      });
    } catch (err) {
      setCitizenFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to dispatch test SMS.',
      });
    } finally {
      setSendingSelfTest(false);
    }
  };

  const handleBroadcastSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isResponder || !selectedRespZone) return;
    if (parsedRespNumbers.length === 0) {
      setRespFeedback({
        type: 'error',
        text: 'Add at least one recipient phone number separated by commas or new lines.',
      });
      return;
    }

    setSendingBroadcast(true);
    setRespFeedback(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          zoneId: selectedRespZone.id,
          zoneName: selectedRespZone.name,
          hazardType: respHazard,
          severity: respSeverity,
          message: respMessage.trim(),
          recipients: parsedRespNumbers,
          dispatchType: 'Responder Broadcast',
        }),
      });

      const body = (await res.json()) as SmsSendApiResult;
      if (!res.ok) {
        throw new Error(body.error || `SMS broadcast failed (HTTP ${res.status}).`);
      }

      await persistDispatchRecord(body, respMessage.trim(), user.uid);
      await refreshFirestoreData();

      setRespFeedback({
        type: 'success',
        text: `${body.deliveryMode}: ${body.deliveryStatus} for ${body.recipientCount} recipient(s) (${body.maskedRecipients}) · Ref ${body.gatewayRef}.`,
      });
    } catch (err) {
      setRespFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Bulk SMS broadcast failed.',
      });
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleRespZoneChange = (nextZoneId: string) => {
    setRespZoneId(nextZoneId);
    const z = zones.find((item) => item.id === nextZoneId);
    if (z) {
      setRespHazard(z.hazardType);
      setRespSeverity(z.severity);
      setRespMessage(buildLiveSmsTemplate(z, z.hazardType, z.severity, shelters));
    }
  };

  const handleCitizenZoneChange = (nextZoneId: string) => {
    setCitizenZoneId(nextZoneId);
    const z = zones.find((item) => item.id === nextZoneId);
    if (z) {
      setCitizenMessage(buildLiveSmsTemplate(z, z.hazardType, z.severity, shelters));
    }
  };

  const activePreviewMessage = activeTab === 'responder' ? respMessage : citizenMessage;
  const activePreviewZone = activeTab === 'responder' ? selectedRespZone : selectedCitizenZone;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
            <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Early Warning SMS Gateway</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            SMS Alert Dispatch &amp; Subscription Portal
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl">
            Manage mobile SMS opt-ins, trigger personal citizen test alerts, and issue emergency SMS broadcasts to affected regions using real-time hazard telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 bg-[#0b1930] border border-sky-800/50 rounded-lg text-xs">
            <span className="text-slate-400">Gateway Mode: </span>
            <span
              className={`font-semibold ${
                gatewayStatus?.configured ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {loadingStatus
                ? 'Checking...'
                : gatewayStatus?.configured
                ? `Live Carrier (${gatewayStatus.senderMask || 'Twilio'})`
                : 'Sandbox Preview'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => loadGatewayStatus()}
            disabled={loadingStatus}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-100 bg-[#0b1930] border border-sky-800/60 rounded-lg hover:bg-[#11264a] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-sky-400 ${loadingStatus ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Gateway</span>
          </button>
        </div>
      </div>

      {!loadingStatus && gatewayStatus && !gatewayStatus.configured && (
        <div className="p-4 bg-[#0b1930] border border-amber-700/50 rounded-xl text-xs text-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-semibold text-amber-300">
              Sandbox Preview Active — Carrier SMS Credentials Not Set
            </p>
            <p className="text-slate-300">
              {gatewayStatus.provider}. Dispatches are validated, masked, and recorded in Firestore without sending paid carrier texts until TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER are set in environment Secrets.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300 tabular-nums whitespace-nowrap shrink-0">
            Max {maxChars} chars · {segmentChars}/seg
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: SMS Composer & Citizen Opt-In */}
        <div className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0b1930] border border-sky-800/50 rounded-xl p-2 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="grid grid-cols-2 gap-2 w-full">
              <button
                type="button"
                onClick={() => setActiveTab('citizen')}
                className={`flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'citizen'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-[#081326]'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Citizen SMS Opt-In &amp; Self-Test</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('responder')}
                className={`flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'responder'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-[#081326]'
                }`}
              >
                <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Responder Bulk SMS Broadcast</span>
              </button>
            </div>
          </div>

          {activeTab === 'citizen' ? (
            <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Personal Mobile Enrollment &amp; Test SMS
                  </h2>
                  <p className="text-xs text-slate-400">
                    Register your phone number for automated threshold SMS alerts and test delivery to your handset
                  </p>
                </div>
                {privateContact?.smsOptIn && privateContact.phone && (
                  <span className="text-xs font-medium text-emerald-400 whitespace-nowrap">
                    SMS Enrolled
                  </span>
                )}
              </div>

              {!user ? (
                <div className="p-5 bg-[#081326] border border-sky-900/50 rounded-lg space-y-3">
                  <p className="text-sm text-slate-300">
                    Sign in to register your mobile number, manage SMS alert thresholds, and run a citizen SMS test.
                  </p>
                  <Link
                    to="/auth"
                    className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors"
                  >
                    Sign In or Create Account
                  </Link>
                </div>
              ) : !user.emailVerified ? (
                <div className="p-4 bg-amber-950/50 border border-amber-700/60 rounded-lg space-y-2 text-xs text-amber-200">
                  <p className="font-semibold">Email Verification Required</p>
                  <p>
                    Verify your account email address on the Account page before saving your mobile number or sending SMS alerts.
                  </p>
                  <Link
                    to="/auth"
                    className="inline-flex items-center font-semibold text-sky-300 hover:text-sky-200"
                  >
                    Go to Account Verification &rarr;
                  </Link>
                </div>
              ) : (
                <>
                  <form onSubmit={handleSaveSmsPreferences} className="space-y-4 pb-5 border-b border-sky-900/50">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-slate-300">
                          Mobile Number (E.164 or 10-digit IN)
                        </span>
                        <input
                          type="tel"
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder="+91 9876543210"
                          maxLength={24}
                          className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-slate-300">
                          Minimum Severity for SMS
                        </span>
                        <select
                          value={alertThreshold}
                          onChange={(e) =>
                            setAlertThreshold(e.target.value as 'Medium' | 'High' | 'Critical')
                          }
                          className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                        >
                          <option value="Medium">Moderate, High &amp; Very High</option>
                          <option value="High">High &amp; Very High</option>
                          <option value="Critical">Very High (Critical) Only</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={smsOptIn}
                          onChange={(e) => setSmsOptIn(e.target.checked)}
                          className="rounded border-sky-700 bg-[#081326] text-sky-500"
                        />
                        <span>Enable automated SMS alerts for my enrolled zones</span>
                      </label>

                      <button
                        type="submit"
                        disabled={savingPrefs}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#081326] border border-sky-700/70 rounded-lg hover:bg-[#11264a] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {savingPrefs ? 'Saving Contact...' : 'Save Mobile Preferences'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-sky-300">
                        Send Citizen Self-Test SMS
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          setCitizenMessage(
                            buildLiveSmsTemplate(
                              selectedCitizenZone,
                              selectedCitizenZone?.hazardType || 'Flood',
                              selectedCitizenZone?.severity || 'High',
                              shelters
                            )
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reset to Live Zone Telemetry</span>
                      </button>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Reference Hazard Zone</span>
                      <select
                        value={citizenZoneId}
                        onChange={(e) => handleCitizenZoneChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} ({z.severity} · {z.probability.toFixed(0)}%)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-300">Test SMS Message Body</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {citizenMessage.trim().length}/{maxChars} chars · {citizenSegments} SMS seg
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        minLength={5}
                        maxLength={maxChars}
                        value={citizenMessage}
                        onChange={(e) => setCitizenMessage(e.target.value)}
                        className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={handleSendCitizenTestSms}
                      disabled={sendingSelfTest || citizenMessage.trim().length < 5}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {sendingSelfTest ? 'Dispatching Test SMS...' : 'Send Test SMS to My Number'}
                      </span>
                    </button>

                    {citizenFeedback && (
                      <div
                        className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                          citizenFeedback.type === 'success'
                            ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                            : 'bg-red-950/50 border-red-700/60 text-red-200'
                        }`}
                      >
                        {citizenFeedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
                        )}
                        <span>{citizenFeedback.text}</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Responder Emergency SMS Broadcast
                </h2>
                <p className="text-xs text-slate-400">
                  Authorized Emergency Responders and Administrators can dispatch targeted SMS warnings up to 50 recipients per batch
                </p>
              </div>

              {!isResponder ? (
                <div className="p-5 bg-[#081326] border border-sky-900/50 rounded-lg space-y-3">
                  <p className="text-sm text-slate-300">
                    Bulk SMS broadcast is restricted to verified Emergency Responders and Administrators. General citizens can use the Citizen SMS Opt-In &amp; Self-Test tab or request responder verification from their Account page.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('citizen')}
                      className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
                    >
                      Switch to Citizen SMS Self-Test
                    </button>
                    <Link
                      to="/auth"
                      className="px-4 py-2 text-xs font-semibold text-sky-200 bg-[#0b1930] border border-sky-800/60 rounded-lg hover:bg-[#11264a] transition-colors"
                    >
                      {user ? 'Request Responder Role' : 'Sign In as Responder'}
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleBroadcastSms} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block space-y-1 sm:col-span-1">
                      <span className="text-xs font-medium text-slate-300">Target Zone</span>
                      <select
                        value={respZoneId}
                        onChange={(e) => handleRespZoneChange(e.target.value)}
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
                      <span className="text-xs font-medium text-slate-300">Hazard Type</span>
                      <select
                        value={respHazard}
                        onChange={(e) => setRespHazard(e.target.value as HazardType)}
                        className="w-full px-3 py-2 text-xs text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                      >
                        <option value="Flood">Flood</option>
                        <option value="Landslide">Landslide</option>
                        <option value="Weather Anomaly">Weather Anomaly</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-300">Alert Severity</span>
                      <select
                        value={respSeverity}
                        onChange={(e) => setRespSeverity(e.target.value as SeverityLevel)}
                        className="w-full px-3 py-2 text-xs text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Critical">Critical (Very High)</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-300">
                        Recipient Phone Numbers (comma or newline separated, max 50)
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums text-sky-300">
                          {parsedRespNumbers.length} recipient(s)
                        </span>
                        {(privateContact?.phone || phoneInput) && (
                          <button
                            type="button"
                            onClick={() => {
                              const myNum = (privateContact?.phone || phoneInput).trim();
                              if (!myNum) return;
                              setRespRecipientsText((prev) =>
                                prev.includes(myNum) ? prev : prev ? `${prev}\n${myNum}` : myNum
                              );
                            }}
                            className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                          >
                            + Add My Number
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={respRecipientsText}
                      onChange={(e) => setRespRecipientsText(e.target.value)}
                      placeholder="+919876543210, +919844192705"
                      className="w-full px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-300">Emergency SMS Copy</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums text-slate-400">
                          {respMessage.trim().length}/{maxChars} chars · {respSegments} SMS seg
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRespMessage(
                              buildLiveSmsTemplate(
                                selectedRespZone,
                                respHazard,
                                respSeverity,
                                shelters
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Auto-Fill Live Telemetry</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      required
                      minLength={5}
                      maxLength={maxChars}
                      value={respMessage}
                      onChange={(e) => setRespMessage(e.target.value)}
                      className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={sendingBroadcast || parsedRespNumbers.length === 0}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-500 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {sendingBroadcast
                        ? 'Dispatching SMS Broadcast...'
                        : `Broadcast SMS Alert (${parsedRespNumbers.length} recipient${
                            parsedRespNumbers.length === 1 ? '' : 's'
                          })`}
                    </span>
                  </button>

                  {respFeedback && (
                    <div
                      className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                        respFeedback.type === 'success'
                          ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                          : 'bg-red-950/50 border-red-700/60 text-red-200'
                      }`}
                    >
                      {respFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{respFeedback.text}</span>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Live GSM Handset Preview */}
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">Live Citizen Handset Preview</h2>
              </div>
              {activePreviewZone && <SeverityLabel severity={activePreviewZone.severity} />}
            </div>
            <div className="bg-[#081326] border border-sky-900/60 rounded-xl p-4 space-y-2 max-w-md">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span className="text-sky-300 font-semibold">SENDER: TERRASHIELD AI</span>
                <span>SMS · NOW</span>
              </div>
              <div className="p-3 bg-[#0e2242] border border-sky-800/60 rounded-lg text-xs text-slate-100 leading-relaxed break-words">
                {activePreviewMessage.trim() || 'Compose an SMS warning above to preview carrier payload.'}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: SMS Dispatch Audit Log & Subscriptions */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="px-5 py-4 border-b border-sky-900/50 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">SMS Dispatch Audit Log</h2>
                <p className="text-xs text-slate-400">
                  {isResponder
                    ? 'Regional responder broadcasts & your self-tests (recipients masked)'
                    : 'Your personal SMS test dispatches (recipients masked)'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-sky-300">
                {smsDispatches.length} logged
              </span>
            </div>

            {!user ? (
              <div className="p-6 text-xs text-slate-400">
                Sign in to view your SMS dispatch log and delivery receipts.
              </div>
            ) : smsDispatches.length === 0 ? (
              <div className="p-6 text-xs text-slate-400">
                No SMS dispatches logged yet. Send a Citizen Self-Test or Responder Broadcast to record a verified gateway receipt.
              </div>
            ) : (
              <div className="divide-y divide-sky-900/40 max-h-[540px] overflow-y-auto">
                {smsDispatches.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SeverityLabel severity={entry.severity} />
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {formatDispatchTimestamp(entry.createdAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white">
                        {entry.zoneName} · {entry.hazardType}
                      </p>
                      <span
                        className={`text-[11px] font-semibold ${
                          entry.deliveryStatus === 'Delivered'
                            ? 'text-emerald-400'
                            : entry.deliveryStatus === 'Failed'
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {entry.deliveryStatus} ({entry.deliveryMode})
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 bg-[#081326] border border-sky-900/50 rounded-lg p-2.5">
                      {entry.message}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                      <span>
                        {entry.dispatchType} · {entry.recipientCount} recipient(s): {entry.maskedRecipients}
                      </span>
                      <span className="text-sky-300">{entry.gatewayRef}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">Zone SMS Subscriptions</h2>
              </div>
              <Link
                to="/alerts"
                className="text-xs font-semibold text-sky-400 hover:text-sky-300 whitespace-nowrap"
              >
                Manage Zones &rarr;
              </Link>
            </div>

            {!user ? (
              <p className="text-xs text-slate-400">
                Sign in to view your zone-level SMS subscriptions.
              </p>
            ) : subscriptions.length === 0 ? (
              <p className="text-xs text-slate-400">
                No zone subscriptions configured yet. Add zones in Alerts &amp; Warnings to trigger automated threshold SMS alerts.
              </p>
            ) : (
              <div className="divide-y divide-sky-900/40">
                {subscriptions.map((sub) => (
                  <div key={sub.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-slate-100">{sub.zoneName}</p>
                      <p className="text-slate-400">Threshold: {sub.minSeverity}+</p>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        sub.smsEnabled ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {sub.smsEnabled ? 'SMS Active' : 'Email Only'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
