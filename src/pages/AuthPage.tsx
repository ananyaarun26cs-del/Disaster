import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import { Check, KeyRound, Mail, RefreshCw, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';

type AuthMode = 'signin' | 'signup';
type PortalRole = 'general' | 'responder' | 'admin';

export function AuthPage() {
  const {
    authReady,
    user,
    profile,
    privateContact,
    isAdmin,
    isResponder,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    updateContactPreferences,
    updateUserProfileDetails,
    refreshProfile,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [portalRole, setPortalRole] = useState<PortalRole>('general');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [organization, setOrganization] = useState('');
  const [monitoredRegion, setMonitoredRegion] = useState('Karnataka Western Ghats');
  const [phone, setPhone] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editName, setEditName] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editRegion, setEditRegion] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmailOptIn, setEditEmailOptIn] = useState(true);
  const [editSmsOptIn, setEditSmsOptIn] = useState(false);
  const [editThreshold, setEditThreshold] = useState<'Medium' | 'High' | 'Critical'>('High');
  const [requestResponder, setRequestResponder] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName);
      setEditOrg(profile.organization);
      setEditRegion(profile.monitoredRegion);
      setRequestResponder(profile.requestedRole === 'responder');
    }
    if (privateContact) {
      setEditPhone(privateContact.phone);
      setEditEmailOptIn(privateContact.emailOptIn);
      setEditSmsOptIn(privateContact.smsOptIn);
      setEditThreshold(privateContact.alertThreshold);
    }
  }, [profile, privateContact]);

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication -> Sign-in method -> Email/Password). Use Google Sign-In below for immediate access, or enable Email/Password in Firebase Console.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email or password. Please check your credentials and try again.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account already exists for this email. Switch to Sign In.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    return msg;
  };

  const handleGoogleAuth = async () => {
    setBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      await signInWithGoogle(
        portalRole === 'responder' ? 'responder' : 'none',
        organization || (portalRole === 'responder' ? 'District Response Unit' : 'Community Member'),
        monitoredRegion
      );
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        const res = await signUpWithEmail({
          email,
          password,
          displayName,
          requestedRole: portalRole === 'responder' ? 'responder' : 'none',
          organization:
            organization || (portalRole === 'responder' ? 'Emergency Response Team' : 'Citizen'),
          monitoredRegion,
          phone,
        });
        if (res.verificationSent) {
          setAuthInfo('Account created! A verification email has been sent to your inbox.');
        }
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaveMessage(null);
    try {
      await updateUserProfileDetails({
        displayName: editName,
        organization: editOrg,
        monitoredRegion: editRegion,
        requestedRole: requestResponder && !isResponder ? 'responder' : 'none',
      });
      await updateContactPreferences({
        phone: editPhone,
        emailOptIn: editEmailOptIn,
        smsOptIn: editSmsOptIn,
        alertThreshold: editThreshold,
      });
      setSaveMessage('Account profile and notification preferences saved.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center text-sm text-slate-400">
        Checking session status...
      </div>
    );
  }

  if (user) {
    const roleLabel = isAdmin
      ? 'Administrator'
      : isResponder
      ? 'Emergency Responder'
      : 'General User';

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-6 space-y-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-sky-900/50 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-sky-300">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Authenticated Account · {roleLabel}</span>
              </div>
              <h1 className="text-xl font-bold text-white">
                {profile?.displayName || user.displayName || user.email}
              </h1>
              <p className="text-xs text-slate-400">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => logout()}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-200 bg-[#081326] border border-sky-800/60 hover:bg-[#11264a] rounded-lg transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>

          {!user.emailVerified && (
            <div className="p-4 bg-amber-950/50 border border-amber-700/60 rounded-lg space-y-2.5 text-xs text-amber-200">
              <p className="font-semibold">Email Verification Pending</p>
              <p>
                Verify your email address before saving alert subscriptions or requesting responder access.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => sendEmailVerification(user)}
                  className="px-3 py-1.5 bg-amber-600 text-white font-semibold rounded-md hover:bg-amber-500 cursor-pointer"
                >
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={() => refreshProfile()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#081326] border border-amber-600/60 text-amber-200 font-semibold rounded-md cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>I Verified My Email</span>
                </button>
              </div>
            </div>
          )}

          {user.emailVerified && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Display Name</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Organization / Community</span>
                  <input
                    type="text"
                    maxLength={100}
                    value={editOrg}
                    onChange={(e) => setEditOrg(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Monitored Region</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={editRegion}
                    onChange={(e) => setEditRegion(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">SMS Mobile Number</span>
                  <input
                    type="tel"
                    maxLength={24}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-sky-900/50">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Default Alert Threshold</span>
                  <select
                    value={editThreshold}
                    onChange={(e) =>
                      setEditThreshold(e.target.value as 'Medium' | 'High' | 'Critical')
                    }
                    className="w-full px-3 py-2 text-sm text-slate-100 bg-[#081326] border border-sky-800/60 rounded-lg"
                  >
                    <option value="Medium">Medium &amp; Above</option>
                    <option value="High">High &amp; Critical</option>
                    <option value="Critical">Critical Only</option>
                  </select>
                </label>

                <div className="flex flex-col justify-end gap-2 text-xs text-slate-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editEmailOptIn}
                      onChange={(e) => setEditEmailOptIn(e.target.checked)}
                    />
                    <span>Receive Email Early Warnings</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editSmsOptIn}
                      onChange={(e) => setEditSmsOptIn(e.target.checked)}
                    />
                    <span>Receive SMS Emergency Alerts</span>
                  </label>
                </div>
              </div>

              {!isResponder && (
                <div className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requestResponder}
                      onChange={(e) => setRequestResponder(e.target.checked)}
                    />
                    <span>
                      Request Emergency Responder elevation (reviewed by an Administrator)
                    </span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Account Preferences'}
                </button>

                <div className="flex items-center gap-3 text-xs font-semibold">
                  <Link to="/alerts" className="text-sky-400 hover:underline">
                    Manage Zone Subscriptions &rarr;
                  </Link>
                  {(isResponder || isAdmin) && (
                    <Link to="/admin" className="text-white hover:underline">
                      Open Admin Console &rarr;
                    </Link>
                  )}
                </div>
              </div>

              {saveMessage && (
                <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saveMessage}</span>
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-4 space-y-6">
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-6 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
            <Shield className="w-4 h-4" aria-hidden="true" />
            <span>Role-Based Access Portal</span>
          </div>
          <h1 className="text-xl font-bold text-white">
            {mode === 'signin' ? 'Sign In to TerraShield Ai' : 'Create TerraShield Ai Account'}
          </h1>
          <p className="text-xs text-slate-400">
            Access personalized hazard alerts, responder warning dispatch, or administration controls.
          </p>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-300">Account Portal</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
            {(
              [
                { id: 'general', label: 'General User' },
                { id: 'responder', label: 'Responder' },
                { id: 'admin', label: 'Administrator' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPortalRole(item.id)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  portalRole === item.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {portalRole === 'admin' && (
            <p className="text-[11px] text-slate-400">
              Administrator sign-in verifies against designated command accounts ({BOOTSTRAPPED_ADMIN_EMAIL} or assigned admins).
            </p>
          )}
          {portalRole === 'responder' && mode === 'signup' && (
            <p className="text-[11px] text-slate-400">
              New responder registrations begin with General access and submit an instant responder verification request to Administrators.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleGoogleAuth}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors cursor-pointer"
        >
          <KeyRound className="w-4 h-4 text-slate-950" aria-hidden="true" />
          <span>Continue with Google ({portalRole === 'admin' ? 'Admin' : portalRole === 'responder' ? 'Responder' : 'User'})</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-sky-900/60" />
          <span className="flex-shrink mx-3 text-xs text-slate-400">or email &amp; password</span>
          <div className="flex-grow border-t border-sky-900/60" />
        </div>

        <div className="flex border-b border-sky-900/60 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setAuthError(null);
            }}
            className={`pb-2.5 px-4 border-b-2 transition-colors cursor-pointer ${
              mode === 'signin'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setAuthError(null);
            }}
            className={`pb-2.5 px-4 border-b-2 transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Register Account
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-300">Full Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Organization / Unit</span>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder={portalRole === 'responder' ? 'Fire / NDRF / District' : 'Resident / Ward'}
                    className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Monitored Region</span>
                  <input
                    type="text"
                    value={monitoredRegion}
                    onChange={(e) => setMonitoredRegion(e.target.value)}
                    placeholder="e.g., Western Ghats"
                    className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-300">SMS Phone (Optional)</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
                />
              </label>
            </>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Email Address</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.com"
              className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Password</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#081326] border border-sky-800/60 rounded-lg"
            />
          </label>

          {authError && (
            <div className="p-3 bg-red-950/60 border border-red-700/60 rounded-lg text-xs text-red-200">
              {authError}
            </div>
          )}

          {authInfo && (
            <div className="p-3 bg-emerald-950/60 border border-emerald-700/60 rounded-lg text-xs text-emerald-200 flex items-center gap-2">
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{authInfo}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy
              ? 'Processing...'
              : mode === 'signin'
              ? 'Sign In with Email'
              : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
