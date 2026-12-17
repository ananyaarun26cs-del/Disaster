import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Database, ShieldAlert, Sliders, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePlatformData } from '../context/PlatformDataContext';
import { BASELINE_ALERTS, BASELINE_SHELTERS, BASELINE_ZONES } from '../data/seedData';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { HazardType, SeverityLevel, UserProfile, UserRole } from '../types/disaster';

export function AdminPage() {
  const { user, isAdmin, isResponder } = useAuth();
  const { zones, shelters, thresholds, refreshFirestoreData } = usePlatformData();

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [adminStatusMsg, setAdminStatusMsg] = useState<string | null>(null);

  const [rainHigh, setRainHigh] = useState(thresholds.rainfallHighMm);
  const [rainCrit, setRainCrit] = useState(thresholds.rainfallCriticalMm);
  const [soilHigh, setSoilHigh] = useState(thresholds.soilMoistureHigh);
  const [soilCrit, setSoilCrit] = useState(thresholds.soilMoistureCritical);
  const [tempDelta, setTempDelta] = useState(thresholds.tempAnomalyDeltaC);
  const [savingThresholds, setSavingThresholds] = useState(false);

  const [zoneName, setZoneName] = useState('');
  const [zoneRegion, setZoneRegion] = useState('');
  const [zoneLat, setZoneLat] = useState('12.9716');
  const [zoneLng, setZoneLng] = useState('77.5946');
  const [zoneHazard, setZoneHazard] = useState<HazardType>('Flood');
  const [zoneSeverity, setZoneSeverity] = useState<SeverityLevel>('High');
  const [zoneDesc, setZoneDesc] = useState('');

  useEffect(() => {
    setRainHigh(thresholds.rainfallHighMm);
    setRainCrit(thresholds.rainfallCriticalMm);
    setSoilHigh(thresholds.soilMoistureHigh);
    setSoilCrit(thresholds.soilMoistureCritical);
    setTempDelta(thresholds.tempAnomalyDeltaC);
  }, [thresholds]);

  const loadUsers = async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(50)));
      setUsersList(snap.docs.map((d) => d.data() as UserProfile));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      getDocs(query(collection(db, 'users'), limit(50)))
        .then((snap) => setUsersList(snap.docs.map((d) => d.data() as UserProfile)))
        .catch((err) => handleFirestoreError(err, OperationType.LIST, 'users'));
    }
  }, [isAdmin]);

  const handleSyncBaseline = async () => {
    if (!user || !isAdmin) return;
    setAdminStatusMsg(null);
    try {
      const batch = writeBatch(db);
      BASELINE_ZONES.forEach((z) => {
        batch.set(doc(db, 'hazardZones', z.id), {
          ...z,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      BASELINE_SHELTERS.forEach((s) => {
        batch.set(doc(db, 'shelters', s.id), {
          ...s,
          capacity: Math.round(s.capacity),
          occupied: Math.round(s.occupied),
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      BASELINE_ALERTS.forEach((a) => {
        const { id: _id, ...rest } = a;
        batch.set(doc(db, 'alerts', a.id), {
          ...rest,
          recipientCount: Math.round(rest.recipientCount),
          issuedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      await refreshFirestoreData();
      setAdminStatusMsg('Synchronized baseline hazard zones, shelters, and alerts to database.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch-baseline-sync');
    }
  };

  const handleRoleUpdate = async (targetUid: string, nextRole: UserRole) => {
    if (!user || !isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role: nextRole,
        requestedRole: 'none',
        updatedAt: serverTimestamp(),
      });
      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', targetUid), {
          uid: targetUid,
          assignedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
      }
      await loadUsers();
      setAdminStatusMsg(`Updated role for ${targetUid.slice(0, 8)}… to ${nextRole}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSavingThresholds(true);
    try {
      await setDoc(doc(db, 'thresholds', 'global'), {
        rainfallHighMm: Number(rainHigh),
        rainfallCriticalMm: Math.max(Number(rainHigh), Number(rainCrit)),
        soilMoistureHigh: Number(soilHigh),
        soilMoistureCritical: Math.max(Number(soilHigh), Number(soilCrit)),
        tempAnomalyDeltaC: Number(tempDelta),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await refreshFirestoreData();
      setAdminStatusMsg('Updated global meteorological alert thresholds.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'thresholds/global');
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isResponder) return;
    const cleanId = zoneName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);
    if (!cleanId) return;

    const prob =
      zoneSeverity === 'Critical'
        ? 82
        : zoneSeverity === 'High'
        ? 64
        : zoneSeverity === 'Medium'
        ? 40
        : 18;

    try {
      await setDoc(doc(db, 'hazardZones', cleanId), {
        id: cleanId,
        name: zoneName.trim().slice(0, 100),
        region: zoneRegion.trim().slice(0, 80),
        lat: Number(zoneLat),
        lng: Number(zoneLng),
        hazardType: zoneHazard,
        severity: zoneSeverity,
        probability: prob,
        elevationM: 250,
        waterProximityKm: 1.5,
        rainfallMmH: 20,
        soilMoisture: 0.35,
        tempDeltaC: 6.5,
        description: zoneDesc.trim().slice(0, 500) || 'Responder-registered monitored zone.',
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setZoneName('');
      setZoneRegion('');
      setZoneDesc('');
      await refreshFirestoreData();
      setAdminStatusMsg(`Registered monitored hazard zone: ${cleanId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hazardZones/${cleanId}`);
    }
  };

  const handleUpdateShelterOccupied = async (shelterId: string, capacity: number, delta: number) => {
    if (!user || !isResponder) return;
    const current = shelters.find((s) => s.id === shelterId);
    if (!current) return;
    const nextOccupied = Math.max(0, Math.min(capacity, Math.round(current.occupied + delta)));
    const nextStatus = nextOccupied >= capacity ? 'Full' : 'Open';
    try {
      await setDoc(doc(db, 'shelters', shelterId), {
        ...current,
        capacity: Math.round(current.capacity),
        occupied: nextOccupied,
        status: nextStatus,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await refreshFirestoreData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shelters/${shelterId}`);
    }
  };

  if (!user || (!isAdmin && !isResponder)) {
    return (
      <div className="max-w-xl mx-auto bg-[#0b1930] border border-sky-800/50 rounded-xl p-6 space-y-4 mt-6">
        <div className="flex items-center gap-2.5 text-white">
          <ShieldAlert className="w-5 h-5 text-amber-400" aria-hidden="true" />
          <h1 className="text-lg font-bold">Responder &amp; Administrator Access Required</h1>
        </div>
        <p className="text-sm text-slate-300">
          {user
            ? 'Your account is currently assigned the General User role. Emergency Responders and Administrators can calibrate warning thresholds, register hazard zones, update shelter occupancy, and approve responder access.'
            : 'Please sign in with an Administrator or verified Emergency Responder account to open the Administration Console.'}
        </p>
        <div className="flex items-center gap-3">
          <Link
            to="/auth"
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors"
          >
            {user ? 'Manage Account & Request Role' : 'Go to Sign In'}
          </Link>
          <Link
            to="/"
            className="px-4 py-2 text-xs font-semibold text-slate-200 bg-[#081326] border border-sky-800/60 rounded-lg hover:bg-[#11264a] transition-colors"
          >
            Return to Overview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            Administration &amp; Operations Console
          </h1>
          <p className="text-sm text-slate-300">
            Calibrate prediction thresholds, manage responder roles, and update shelter capacity across {zones.length} monitored zones.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={handleSyncBaseline}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sync Baseline Zones &amp; Shelters</span>
          </button>
        )}
      </div>

      {adminStatusMsg && (
        <div className="p-3.5 bg-emerald-950/60 border border-emerald-700/60 rounded-xl text-xs font-medium text-emerald-300">
          {adminStatusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {isAdmin && (
          <div className="lg:col-span-5 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">Early Warning Thresholds</h2>
            </div>

            <form onSubmit={handleSaveThresholds} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">High Rain (mm/h)</span>
                  <input
                    type="number"
                    step="0.5"
                    value={rainHigh}
                    onChange={(e) => setRainHigh(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Critical Rain (mm/h)</span>
                  <input
                    type="number"
                    step="0.5"
                    value={rainCrit}
                    onChange={(e) => setRainCrit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">High Soil Moisture</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="1"
                    value={soilHigh}
                    onChange={(e) => setSoilHigh(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Critical Soil Moisture</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="1"
                    value={soilCrit}
                    onChange={(e) => setSoilCrit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Thermal Anomaly Trigger (ΔT °C)</span>
                <input
                  type="number"
                  step="0.5"
                  value={tempDelta}
                  onChange={(e) => setTempDelta(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                />
              </label>

              <button
                type="submit"
                disabled={savingThresholds}
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
              >
                {savingThresholds ? 'Saving...' : 'Update System Thresholds'}
              </button>
            </form>
          </div>
        )}

        <div className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4`}>
          <h2 className="text-base font-semibold text-white">Register Monitored Hazard Zone</h2>
          <form onSubmit={handleAddZone} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              minLength={2}
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="Zone Name (e.g., Coorg – Bhagamandala)"
              className="px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={zoneRegion}
              onChange={(e) => setZoneRegion(e.target.value)}
              placeholder="Region / Basin"
              className="px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
            <input
              type="number"
              step="0.0001"
              required
              value={zoneLat}
              onChange={(e) => setZoneLat(e.target.value)}
              placeholder="Latitude"
              className="px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
            <input
              type="number"
              step="0.0001"
              required
              value={zoneLng}
              onChange={(e) => setZoneLng(e.target.value)}
              placeholder="Longitude"
              className="px-3 py-2 text-sm font-mono text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
            <select
              value={zoneHazard}
              onChange={(e) => setZoneHazard(e.target.value as HazardType)}
              className="px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
            >
              <option value="Flood">Flood</option>
              <option value="Landslide">Landslide</option>
              <option value="Weather Anomaly">Weather Anomaly</option>
            </select>
            <select
              value={zoneSeverity}
              onChange={(e) => setZoneSeverity(e.target.value as SeverityLevel)}
              className="px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
            >
              <option value="Low">Low Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="High">High Risk</option>
              <option value="Critical">Critical Risk</option>
            </select>
            <input
              type="text"
              value={zoneDesc}
              onChange={(e) => setZoneDesc(e.target.value)}
              placeholder="Terrain & drainage notes..."
              className="sm:col-span-2 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
              >
                Save Hazard Zone
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Shelter Capacity Quick Adjustment */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-sky-900/50">
          <h2 className="text-base font-semibold text-white">Shelter Occupancy &amp; Intake Control</h2>
          <p className="text-xs text-slate-400">Update real-time evacuee occupancy counts</p>
        </div>
        <div className="divide-y divide-sky-900/40">
          {shelters.map((s) => (
            <div key={s.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-medium text-slate-100">{s.name}</div>
                <div className="text-xs text-slate-400">
                  {s.region} · {s.status}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs tabular-nums text-sky-200">
                  {s.occupied} / {s.capacity} occupied
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateShelterOccupied(s.id, s.capacity, -10)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-200 bg-[#081326] border border-sky-800/60 rounded hover:bg-[#11264a] cursor-pointer"
                >
                  -10
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateShelterOccupied(s.id, s.capacity, 10)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-200 bg-[#081326] border border-sky-800/60 rounded hover:bg-[#11264a] cursor-pointer"
                >
                  +10
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {isAdmin && (
        <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-900/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-white">User &amp; Responder Role Management</h2>
                <p className="text-xs text-slate-400">Approve responder elevations or assign administrator access</p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadUsers}
              className="text-xs font-semibold text-sky-400 hover:underline cursor-pointer"
            >
              {loadingUsers ? 'Loading...' : 'Refresh Directory'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-sky-900/60 bg-[#081326] text-xs font-semibold text-sky-300">
                  <th className="py-2.5 px-4">Name &amp; Organization</th>
                  <th className="py-2.5 px-4">Region</th>
                  <th className="py-2.5 px-4">Current Role</th>
                  <th className="py-2.5 px-4">Request</th>
                  <th className="py-2.5 px-4 text-right">Assign Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/40">
                {usersList.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-100">{u.displayName}</div>
                      <div className="text-xs text-slate-400">{u.organization}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300">{u.monitoredRegion}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-sky-200 capitalize">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-300">
                      {u.requestedRole === 'responder' ? 'Requested Responder' : 'None'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {(['general', 'responder', 'admin'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            disabled={u.role === r}
                            onClick={() => handleRoleUpdate(u.uid, r)}
                            className={`px-2.5 py-1 text-xs font-medium rounded border capitalize transition-colors cursor-pointer ${
                              u.role === r
                                ? 'bg-sky-600 text-white border-sky-400'
                                : 'bg-[#081326] text-slate-300 border-sky-800/60 hover:bg-[#11264a]'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
