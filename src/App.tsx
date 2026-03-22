import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  auth, db, OperationType, handleFirestoreError, messagingPromise, getToken, onMessage 
} from './firebase';
import { 
  signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged,
  RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult,
  linkWithPhoneNumber, PhoneAuthProvider
} from 'firebase/auth';
import { 
  doc, getDoc, setDoc, collection, query, where, onSnapshot, 
  updateDoc, increment, serverTimestamp, addDoc, getDocs, orderBy, limit,
  writeBatch, deleteDoc, runTransaction
} from 'firebase/firestore';
import { 
  Search, MapPin, Clock, Users, LogOut, ChevronRight, 
  CheckCircle2, AlertCircle, Building2, UserCircle, Plus,
  TrendingUp, Settings, LayoutDashboard, History, Bell,
  ArrowRight, ArrowLeft, Upload, CreditCard, ShieldCheck,
  Stethoscope, Landmark, ShoppingBag, Wrench, QrCode,
  Scan, X, User, Info, Star, ChevronLeft, MoreVertical,
  Trash2, Lock, Link, FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatDistanceToNow, format } from 'date-fns';
import { QRCodeSVG } from 'qrcode.react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { UserProfile, Organisation, Queue, QueueUser, Service, KYCDetails, UserRole, ApprovalStatus } from './types';

declare global {
  interface Window {
    recaptchaVerifier: RecaptchaVerifier | undefined;
  }
}

// --- Utility ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- UI Components ---
const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'accent', size?: 'sm' | 'md' | 'lg' }>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    const variants = {
      primary: 'bg-teal-600 text-white hover:bg-teal-700 shadow-lg shadow-teal-200/50',
      secondary: 'bg-orange-500 text-white hover:bg-orange-600 shadow-lg shadow-orange-200/50',
      accent: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-200/50',
      outline: 'border-2 border-gray-200 bg-transparent hover:bg-gray-50 text-gray-700',
      ghost: 'bg-transparent hover:bg-gray-100 text-gray-600',
      danger: 'bg-rose-500 text-white hover:bg-rose-600 shadow-lg shadow-rose-200/50',
    };
    const sizes = {
      sm: 'px-3 py-1.5 text-xs',
      md: 'px-5 py-3 text-sm',
      lg: 'px-8 py-4 text-base font-bold',
    };
    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center rounded-2xl font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-12 w-full rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm ring-offset-white file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all',
        className
      )}
      {...props}
    />
  )
);

const Card = ({ className, children, onClick, key }: { className?: string; children: React.ReactNode; onClick?: () => void; key?: React.Key }) => (
  <motion.div 
    key={key}
    whileHover={onClick ? { y: -4, scale: 1.01 } : {}}
    whileTap={onClick ? { scale: 0.98 } : {}}
    onClick={onClick}
    className={cn(
      'rounded-[2.5rem] border border-gray-100 bg-white p-6 shadow-xl shadow-gray-200/40', 
      onClick && 'cursor-pointer transition-all', 
      className
    )}
  >
    {children}
  </motion.div>
);

// --- Main App ---
export default function App() {
  const [user, setUser] = useState(auth.currentUser);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleSelection, setRoleSelection] = useState<UserRole | null>(null);

  const [notifications, setNotifications] = useState<any[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const docRef = doc(db, 'users', u.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as UserProfile;
          setProfile(data);
          
          // FCM Registration
          try {
            const messaging = await messagingPromise;
            if (messaging) {
              const permission = await Notification.requestPermission();
              if (permission === 'granted') {
                const token = await getToken(messaging, { 
                  vapidKey: 'BId_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3_6-3'
                });
                if (token && data.fcmToken !== token) {
                  await updateDoc(docRef, { fcmToken: token });
                }
              }
            }
          } catch (err) {
            console.error('FCM Error:', err);
          }
        }

        // Listen for notifications
        const nQuery = query(
          collection(db, 'notifications'),
          where('userId', '==', u.uid),
          orderBy('createdAt', 'desc'),
          limit(20)
        );
        const unsubNotifications = onSnapshot(nQuery, (snap) => {
          setNotifications(snap.docs.map(d => ({ id: d.id, ...d.data() })));
          
          // Show local notification for new ones if supported
          snap.docChanges().forEach((change) => {
            if (change.type === "added" && !loading) {
              const n = change.doc.data();
              if (Notification.permission === "granted") {
                new Notification(n.title, { body: n.body });
              }
            }
          });
        });

        return () => {
          unsubNotifications();
        };
      } else {
        setProfile(null);
        setNotifications([]);
      }
      setLoading(false);
    });

    // Foreground messages
    let unsubMessaging: (() => void) | undefined;
    messagingPromise.then(messaging => {
      if (messaging) {
        unsubMessaging = onMessage(messaging, (payload) => {
          console.log('Message received. ', payload);
          // You can show a toast here
          if (payload.notification) {
            alert(`${payload.notification.title}: ${payload.notification.body}`);
          }
        });
      }
    });

    return () => {
      unsubscribe();
      if (unsubMessaging) unsubMessaging();
    };
  }, []);

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed', error);
    }
  };

  const handleRoleSelect = async (role: UserRole, username: string, phoneNumber: string) => {
    if (!user) return;
    const newProfile: UserProfile = {
      uid: user.uid,
      name: username || user.displayName || 'Anonymous',
      email: user.email || '',
      phoneNumber: phoneNumber || user.phoneNumber || '',
      role,
      status: role === 'owner' ? 'pending' : 'active',
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid), newProfile);
      setProfile(newProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  if (!profile) {
    return <RoleSelectionScreen onSelect={handleRoleSelect} />;
  }

  if (profile.role === 'admin') {
    return <AdminPanel profile={profile} />;
  }

  if (profile.role === 'owner') {
    return <OwnerFlow profile={profile} />;
  }

  return <UserDashboard profile={profile} notifications={notifications} />;
}

// --- Screens ---

function LoginScreen({ onLogin }: { onLogin: () => void }) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!window.recaptchaVerifier) {
      try {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
          callback: () => {
            console.log('Recaptcha resolved');
          }
        });
      } catch (err) {
        console.error('Recaptcha init error:', err);
      }
    }
    return () => {
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear();
        window.recaptchaVerifier = undefined;
      }
    };
  }, []);

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const verifier = window.recaptchaVerifier;
      if (!verifier) throw new Error('Recaptcha not initialized');
      const result = await signInWithPhoneNumber(auth, phoneNumber, verifier);
      setConfirmationResult(result);
    } catch (err: any) {
      console.error('Phone login error:', err);
      setError(err.message || 'Failed to send OTP');
      // Reset recaptcha if it fails
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear();
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (confirmationResult) {
        await confirmationResult.confirm(verificationCode);
      }
    } catch (err: any) {
      console.error('OTP verification error:', err);
      setError(err.message || 'Invalid OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-white">
      <div id="recaptcha-container" />
      {/* Background Decorative Elements */}
      <div className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-orange-100/50 blur-3xl" />
      <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-teal-100/50 blur-3xl" />
      
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative z-10 w-full max-w-md px-8 text-center"
      >
        <div className="mb-12 flex justify-center">
          <motion.div 
            animate={{ 
              rotate: [0, 10, -10, 0],
              scale: [1, 1.1, 1]
            }}
            transition={{ duration: 4, repeat: Infinity }}
            className="flex h-28 w-28 items-center justify-center rounded-[2.5rem] bg-gradient-to-br from-orange-500 to-rose-600 shadow-2xl shadow-orange-200"
          >
            <Users className="h-14 w-14 text-white" />
          </motion.div>
        </div>
        
        <h1 className="mb-4 text-6xl font-black tracking-tighter text-gray-900">
          Queue<span className="text-orange-500">Less</span>
        </h1>
        <p className="mb-8 text-xl font-medium text-gray-500">
          Skip the wait. <br />Experience the <span className="text-teal-600">freedom</span>.
        </p>
        
        <div className="space-y-4">
          {!confirmationResult ? (
            <>
              <Button onClick={onLogin} className="w-full py-5 text-lg" variant="primary">
                <img src="https://www.google.com/favicon.ico" className="mr-3 h-6 w-6" alt="Google" />
                Continue with Google
              </Button>
              
              <div className="flex items-center gap-4 py-4">
                <div className="h-px flex-1 bg-gray-100" />
                <span className="text-xs font-bold uppercase tracking-widest text-gray-300">or</span>
                <div className="h-px flex-1 bg-gray-100" />
              </div>

              <form onSubmit={handlePhoneSubmit} className="space-y-4">
                <Input 
                  type="tel" 
                  placeholder="+1234567890" 
                  value={phoneNumber} 
                  onChange={e => setPhoneNumber(e.target.value)}
                  required
                />
                <Button type="submit" className="w-full py-5 text-lg" variant="secondary" disabled={loading}>
                  {loading ? 'Sending...' : 'Continue with Phone'}
                </Button>
              </form>
            </>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <p className="text-sm text-gray-500">Enter the 6-digit code sent to {phoneNumber}</p>
              <Input 
                type="text" 
                placeholder="Enter OTP" 
                value={verificationCode} 
                onChange={e => setVerificationCode(e.target.value)}
                required
              />
              <Button type="submit" className="w-full py-5 text-lg" variant="primary" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify OTP'}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmationResult(null)} className="w-full">
                Change Phone Number
              </Button>
            </form>
          )}
          
          {error && <p className="text-sm font-bold text-rose-500">{error}</p>}
        </div>

        <p className="mt-12 text-sm text-gray-400">
          By continuing, you agree to our <br />
          <span className="font-bold text-gray-600 underline">Terms of Service</span> & <span className="font-bold text-gray-600 underline">Privacy Policy</span>
        </p>
      </motion.div>
    </div>
  );
}

function RoleSelectionScreen({ onSelect }: { onSelect: (role: UserRole, username: string, phoneNumber: string) => void }) {
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState(auth.currentUser?.phoneNumber || '');
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white p-8">
      <div className="w-full max-w-md">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-12"
        >
          <h2 className="text-4xl font-black tracking-tight text-gray-900 mb-4">Complete Your Profile</h2>
          <p className="text-gray-500">Tell us a bit more about yourself</p>
        </motion.div>

        <div className="space-y-6">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Username</label>
            <Input 
              placeholder="e.g. johndoe" 
              value={username} 
              onChange={e => setUsername(e.target.value)} 
            />
          </div>
          
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Phone Number</label>
            <Input 
              placeholder="+1234567890" 
              value={phoneNumber} 
              onChange={e => setPhoneNumber(e.target.value)} 
              readOnly={!!auth.currentUser?.phoneNumber}
            />
          </div>

          <div className="grid gap-6 pt-6">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (!username) return setError('Username is required');
                onSelect('user', username, phoneNumber);
              }}
              className="group relative flex flex-col items-center gap-4 rounded-[3rem] border-2 border-gray-50 bg-white p-10 text-center transition-all hover:border-teal-500 hover:shadow-2xl hover:shadow-teal-100"
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-[1.5rem] bg-teal-50 text-teal-600 group-hover:bg-teal-600 group-hover:text-white transition-all duration-500">
                <UserCircle className="h-10 w-10" />
              </div>
              <div>
                <h3 className="text-2xl font-black text-gray-900 mb-1">Customer</h3>
                <p className="text-sm text-gray-500">Join queues remotely, track status live, and save hours of waiting.</p>
              </div>
            </motion.button>
            
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (!username) return setError('Username is required');
                onSelect('owner', username, phoneNumber);
              }}
              className="group relative flex flex-col items-center gap-4 rounded-[3rem] border-2 border-gray-50 bg-white p-10 text-center transition-all hover:border-orange-500 hover:shadow-2xl hover:shadow-orange-100"
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-[1.5rem] bg-orange-50 text-orange-600 group-hover:bg-orange-600 group-hover:text-white transition-all duration-500">
                <Building2 className="h-10 w-10" />
              </div>
              <div>
                <h3 className="text-2xl font-black text-gray-900 mb-1">Business Owner</h3>
                <p className="text-sm text-gray-500">Manage your organisation, streamline queues, and delight your customers.</p>
              </div>
            </motion.button>
          </div>
          {error && <p className="text-center text-sm font-bold text-rose-500">{error}</p>}
        </div>
      </div>
    </div>
  );
}

function QRScannerModal({ onScan, onClose }: { onScan: (data: string) => void; onClose: () => void }) {
  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      "reader",
      { fps: 10, qrbox: { width: 250, height: 250 } },
      /* verbose= */ false
    );

    scanner.render((decodedText) => {
      scanner.clear();
      onScan(decodedText);
    }, (error) => {
      // console.warn(error);
    });

    return () => {
      scanner.clear().catch(e => console.error("Failed to clear scanner", e));
    };
  }, [onScan]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex flex-col bg-black"
    >
      <div className="flex items-center justify-between p-6 text-white">
        <h2 className="text-xl font-bold">Scan QR Code</h2>
        <button onClick={onClose} className="rounded-full bg-white/10 p-2">
          <X className="h-6 w-6" />
        </button>
      </div>
      
      <div className="flex flex-1 items-center justify-center p-6">
        <div id="reader" className="w-full overflow-hidden rounded-3xl bg-white/5" />
      </div>

      <div className="p-12 text-center text-white">
        <p className="text-sm text-gray-400">Align the QR code within the frame to scan</p>
      </div>
    </motion.div>
  );
}

// --- Owner Flow ---

function OwnerFlow({ profile }: { profile: UserProfile }) {
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'organisations'), where('ownerId', '==', profile.uid));
    return onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setOrganisation({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Organisation);
      }
      setLoading(false);
    });
  }, [profile.uid]);

  if (loading) return null;

  if (!organisation) {
    return <OwnerOnboarding profile={profile} />;
  }

  if (organisation.approvalStatus === 'pending') {
    return <PendingApprovalScreen organisation={organisation} />;
  }

  return <OwnerDashboard organisation={organisation} />;
}

function OwnerOnboarding({ profile }: { profile: UserProfile }) {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    ownerName: profile.name,
    email: profile.email,
    phone: '',
    orgName: '',
    type: 'Hospital',
    description: '',
    address: '',
    city: '',
    state: '',
    pan: '',
    gst: '',
    bankAccountHolder: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
  });

  const nextStep = () => setStep(s => s + 1);
  const prevStep = () => setStep(s => s - 1);

  const handleSubmit = async () => {
    try {
      const orgRef = await addDoc(collection(db, 'organisations'), {
        ownerId: profile.uid,
        name: formData.orgName,
        type: formData.type,
        description: formData.description,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        approvalStatus: 'pending',
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'kyc', profile.uid), {
        ownerId: profile.uid,
        pan: formData.pan,
        gst: formData.gst,
        bankDetails: {
          accountHolder: formData.bankAccountHolder,
          bankName: formData.bankName,
          accountNumber: formData.accountNumber,
          ifsc: formData.ifsc,
        }
      });

      await setDoc(doc(db, 'queues', orgRef.id), {
        organisationId: orgRef.id,
        currentToken: 0,
        lastToken: 0,
        updatedAt: new Date().toISOString(),
      });

    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'organisations');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <div className="sticky top-0 z-10 bg-white px-6 py-4 shadow-sm">
        <div className="flex items-center gap-4">
          {step > 1 && <button onClick={prevStep}><ArrowLeft className="h-6 w-6" /></button>}
          <h1 className="text-xl font-bold">Onboarding: Step {step}/5</h1>
        </div>
        <div className="mt-4 h-1.5 w-full rounded-full bg-gray-100">
          <motion.div 
            className="h-full rounded-full bg-teal-600"
            initial={{ width: 0 }}
            animate={{ width: `${(step / 5) * 100}%` }}
          />
        </div>
      </div>

      <div className="p-6">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <h2 className="mb-6 text-2xl font-bold">Basic Details</h2>
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Owner Name</label>
                  <Input value={formData.ownerName} readOnly />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Email Address</label>
                  <Input value={formData.email} readOnly />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Phone Number</label>
                  <Input placeholder="Enter mobile number" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} />
                </div>
                <Button onClick={nextStep} className="w-full py-4">Continue</Button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <h2 className="mb-6 text-2xl font-bold">Business Details</h2>
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Organisation Name</label>
                  <Input placeholder="e.g. City Hospital" value={formData.orgName} onChange={e => setFormData({ ...formData, orgName: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Business Type</label>
                  <select 
                    className="h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm focus:ring-2 focus:ring-teal-500"
                    value={formData.type}
                    onChange={e => setFormData({ ...formData, type: e.target.value })}
                  >
                    <option>Hospital</option>
                    <option>Bank</option>
                    <option>Shop</option>
                    <option>Service Center</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">Address</label>
                  <Input placeholder="Full address" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input placeholder="City" value={formData.city} onChange={e => setFormData({ ...formData, city: e.target.value })} />
                  <Input placeholder="State" value={formData.state} onChange={e => setFormData({ ...formData, state: e.target.value })} />
                </div>
                <Button onClick={nextStep} className="w-full py-4">Continue</Button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <h2 className="mb-6 text-2xl font-bold">KYC Details</h2>
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">PAN Card Number</label>
                  <Input placeholder="ABCDE1234F" value={formData.pan} onChange={e => setFormData({ ...formData, pan: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">GST Number (Optional)</label>
                  <Input placeholder="22AAAAA0000A1Z5" value={formData.gst} onChange={e => setFormData({ ...formData, gst: e.target.value })} />
                </div>
                <div className="rounded-xl border-2 border-dashed border-gray-200 p-8 text-center">
                  <Upload className="mx-auto mb-2 h-8 w-8 text-gray-400" />
                  <p className="text-sm text-gray-500">Upload ID Proof (PAN / Aadhaar)</p>
                </div>
                <Button onClick={nextStep} className="w-full py-4">Continue</Button>
              </div>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <h2 className="mb-6 text-2xl font-bold">Bank Details</h2>
              <div className="space-y-4">
                <Input placeholder="Account Holder Name" value={formData.bankAccountHolder} onChange={e => setFormData({ ...formData, bankAccountHolder: e.target.value })} />
                <Input placeholder="Bank Name" value={formData.bankName} onChange={e => setFormData({ ...formData, bankName: e.target.value })} />
                <Input placeholder="Account Number" value={formData.accountNumber} onChange={e => setFormData({ ...formData, accountNumber: e.target.value })} />
                <Input placeholder="IFSC Code" value={formData.ifsc} onChange={e => setFormData({ ...formData, ifsc: e.target.value })} />
                <Button onClick={nextStep} className="w-full py-4">Continue</Button>
              </div>
            </motion.div>
          )}

          {step === 5 && (
            <motion.div key="step5" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <h2 className="mb-6 text-2xl font-bold">Review & Submit</h2>
              <Card className="mb-6 space-y-4">
                <div className="flex justify-between border-b pb-2">
                  <span className="text-gray-500">Business</span>
                  <span className="font-medium">{formData.orgName}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-gray-500">Type</span>
                  <span className="font-medium">{formData.type}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-gray-500">PAN</span>
                  <span className="font-medium uppercase">{formData.pan}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Bank</span>
                  <span className="font-medium">{formData.bankName}</span>
                </div>
              </Card>
              <Button onClick={handleSubmit} className="w-full py-4" variant="secondary">Submit for Approval</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function PendingApprovalScreen({ organisation }: { organisation: Organisation }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-6 text-center">
      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-blue-100 text-blue-600">
        <Clock className="h-10 w-10" />
      </div>
      <h2 className="mb-2 text-2xl font-bold text-gray-900">Application Pending</h2>
      <p className="mb-8 text-gray-600">
        Your application for <span className="font-bold">{organisation.name}</span> is being reviewed by our team. 
        This usually takes 24-48 hours.
      </p>
      <Button variant="outline" onClick={() => signOut(auth)}>Sign Out</Button>
    </div>
  );
}

// --- Owner Dashboard ---

function OwnerDashboard({ organisation }: { organisation: Organisation }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [activeTab, setActiveTab] = useState<'queue' | 'services' | 'analytics'>('queue');
  const [services, setServices] = useState<Service[]>([]);
  const [waitingUsers, setWaitingUsers] = useState<QueueUser[]>([]);
  const [showQR, setShowQR] = useState(false);

  useEffect(() => {
    const qRef = doc(db, 'queues', organisation.id);
    const unsubQueue = onSnapshot(qRef, (snap) => {
      if (snap.exists()) setQueue(snap.data() as Queue);
    });

    const sQuery = query(collection(db, 'services'), where('organisationId', '==', organisation.id));
    const unsubServices = onSnapshot(sQuery, (snap) => {
      setServices(snap.docs.map(d => ({ id: d.id, ...d.data() } as Service)));
    });

    const uQuery = query(
      collection(db, 'queueUsers'), 
      where('organisationId', '==', organisation.id),
      where('status', '==', 'waiting'),
      orderBy('token', 'asc')
    );
    const unsubUsers = onSnapshot(uQuery, (snap) => {
      setWaitingUsers(snap.docs.map(d => ({ id: d.id, ...d.data() } as QueueUser)));
    });

    return () => {
      unsubQueue();
      unsubServices();
      unsubUsers();
    };
  }, [organisation.id]);

  const handleNextToken = async () => {
    if (!queue || !organisation) return;
    try {
      const nextToken = queue.currentToken + 1;
      if (nextToken > queue.lastToken) return;

      await runTransaction(db, async (transaction) => {
        const qRef = doc(db, 'queues', organisation.id);
        const qSnap = await transaction.get(qRef);
        if (!qSnap.exists()) throw new Error("Queue not found");
        
        const currentToken = qSnap.data().currentToken;
        const nextTokenVal = currentToken + 1;

        transaction.update(qRef, {
          currentToken: nextTokenVal,
          updatedAt: new Date().toISOString()
        });

        // Find user with this token and set to serving
        const q = query(
          collection(db, 'queueUsers'), 
          where('organisationId', '==', organisation.id),
          where('token', '==', nextTokenVal)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const userDoc = snap.docs[0];
          transaction.update(doc(db, 'queueUsers', userDoc.id), {
            status: 'serving'
          });

          // Create notification for this user
          const userData = userDoc.data() as QueueUser;
          transaction.set(doc(collection(db, 'notifications')), {
            userId: userData.userId,
            title: "It's your turn!",
            body: `Please proceed to the counter at ${organisation.name}.`,
            createdAt: new Date().toISOString(),
            read: false
          });
        }

        // Find user with next-next token and notify them they are next
        const nextNextToken = nextTokenVal + 1;
        const qNext = query(
          collection(db, 'queueUsers'), 
          where('organisationId', '==', organisation.id),
          where('token', '==', nextNextToken)
        );
        const snapNext = await getDocs(qNext);
        if (!snapNext.empty) {
          const userDataNext = snapNext.docs[0].data() as QueueUser;
          transaction.set(doc(collection(db, 'notifications')), {
            userId: userDataNext.userId,
            title: "You're next!",
            body: `You are now next in line at ${organisation.name}. Please be ready.`,
            createdAt: new Date().toISOString(),
            read: false
          });
        }

        // Find user with previous token and set to completed
        const prevQ = query(
          collection(db, 'queueUsers'), 
          where('organisationId', '==', organisation.id),
          where('token', '==', currentToken)
        );
        const prevSnap = await getDocs(prevQ);
        if (!prevSnap.empty) {
          transaction.update(doc(db, 'queueUsers', prevSnap.docs[0].id), {
            status: 'completed'
          });
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `queues/${organisation.id}`);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <header className="bg-white/80 backdrop-blur-xl px-8 py-8 shadow-sm sticky top-0 z-20">
        <div className="flex items-center justify-between mb-8">
          <div>
            <p className="text-[10px] font-black text-teal-600 uppercase tracking-[0.2em] mb-1">Business Partner</p>
            <h1 className="text-3xl font-black text-gray-900 tracking-tight">{organisation.name}</h1>
          </div>
          <div className="flex gap-3">
            <button 
              onClick={() => setShowQR(true)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-gray-900 transition-all active:scale-90"
            >
              <QrCode className="h-6 w-6" />
            </button>
            <button onClick={() => signOut(auth)} className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 transition-all active:scale-90">
              <LogOut className="h-6 w-6" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 p-1 bg-gray-100 rounded-2xl">
          <button 
            onClick={() => setActiveTab('queue')}
            className={cn(
              "flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
              activeTab === 'queue' ? "bg-white text-teal-600 shadow-sm" : "text-gray-400"
            )}
          >
            Live Queue
          </button>
          <button 
            onClick={() => setActiveTab('services')}
            className={cn(
              "flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
              activeTab === 'services' ? "bg-white text-teal-600 shadow-sm" : "text-gray-400"
            )}
          >
            Services
          </button>
          <button 
            onClick={() => setActiveTab('analytics')}
            className={cn(
              "flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
              activeTab === 'analytics' ? "bg-white text-teal-600 shadow-sm" : "text-gray-400"
            )}
          >
            Stats
          </button>
        </div>
      </header>

      <main className="p-8">
        {activeTab === 'queue' && (
          <div className="space-y-8">
            <Card className="bg-gradient-to-br from-teal-600 to-indigo-700 text-white p-10 text-center relative overflow-hidden border-none shadow-2xl shadow-teal-100">
              <div className="relative z-10">
                <p className="text-teal-100 text-xs font-black uppercase tracking-[0.2em] mb-4">Current Token</p>
                <motion.h2 
                  key={queue?.currentToken}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="text-8xl font-black mb-8"
                >
                  {queue?.currentToken || 0}
                </motion.h2>
                <div className="flex justify-center gap-12 border-t border-white/10 pt-8">
                  <div>
                    <p className="text-teal-200 text-[10px] font-bold uppercase tracking-widest mb-1">Last Issued</p>
                    <p className="text-2xl font-black">{queue?.lastToken || 0}</p>
                  </div>
                  <div>
                    <p className="text-teal-200 text-[10px] font-bold uppercase tracking-widest mb-1">Waiting</p>
                    <p className="text-2xl font-black">{waitingUsers.length}</p>
                  </div>
                </div>
              </div>
              <Users className="absolute -right-8 -bottom-8 h-48 w-48 opacity-10" />
            </Card>

            <Button 
              onClick={handleNextToken} 
              className="w-full py-8 text-xl font-black rounded-[2.5rem] shadow-2xl shadow-teal-200"
              disabled={!queue || queue.currentToken >= queue.lastToken}
            >
              Call Next Token
              <ChevronRight className="ml-2 h-6 w-6" />
            </Button>

            <div>
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-black text-gray-900 flex items-center gap-3">
                  <Users className="h-6 w-6 text-teal-600" />
                  Waiting List
                </h3>
                <span className="text-xs font-bold text-gray-400">{waitingUsers.length} People</span>
              </div>
              <div className="space-y-4">
                {waitingUsers.map((u, i) => (
                  <Card key={u.id} className={cn(
                    "flex items-center justify-between py-5 px-6 border-none shadow-md",
                    i === 0 ? "bg-teal-50 border-l-4 border-l-teal-600" : "bg-white"
                  )}>
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white font-black text-teal-600 shadow-sm">
                        {u.token}
                      </div>
                      <div>
                        <p className="text-sm font-black text-gray-900">Token #{u.token}</p>
                        <p className="text-xs font-medium text-gray-400">{formatDistanceToNow(new Date(u.joinedAt))} ago</p>
                      </div>
                    </div>
                    {i === 0 ? (
                      <span className="rounded-full bg-white px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-teal-700 shadow-sm">
                        Next Up
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-gray-300">#{i + 1} in line</span>
                    )}
                  </Card>
                ))}
                {waitingUsers.length === 0 && (
                  <div className="py-20 text-center">
                    <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-gray-50">
                      <Users className="h-10 w-10 text-gray-200" />
                    </div>
                    <p className="font-bold text-gray-300">No one is waiting right now</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'services' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-3xl font-black text-gray-900">Services</h2>
              <Button size="sm" onClick={() => {
                const name = prompt('Service Name?');
                if (name) {
                  addDoc(collection(db, 'services'), {
                    organisationId: organisation.id,
                    serviceName: name,
                    providerName: 'Staff',
                    details: 'Standard service',
                    timing: '9 AM - 5 PM'
                  });
                }
              }}>
                <Plus className="mr-2 h-5 w-5" /> Add New
              </Button>
            </div>
            <div className="grid gap-4">
              {services.map(s => (
                <Card key={s.id} className="flex items-start justify-between p-6">
                  <div className="flex gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                      <Stethoscope className="h-8 w-8" />
                    </div>
                    <div>
                      <h4 className="text-lg font-black text-gray-900">{s.serviceName}</h4>
                      <p className="text-sm font-medium text-gray-500">{s.providerName}</p>
                      <div className="mt-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-gray-400">
                        <Clock className="h-3 w-3" />
                        {s.timing}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="text-rose-500" onClick={() => deleteDoc(doc(db, 'services', s.id))}>
                    <Trash2 className="h-5 w-5" />
                  </Button>
                </Card>
              ))}
              {services.length === 0 && (
                <div className="py-20 text-center text-gray-300">
                  <Stethoscope className="h-12 w-12 mx-auto mb-4 opacity-20" />
                  <p className="font-bold">No services added yet</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="space-y-8">
            <h2 className="text-3xl font-black text-gray-900">Analytics</h2>
            <div className="grid grid-cols-1 gap-6">
              <Card className="p-8 bg-gradient-to-br from-indigo-600 to-violet-700 text-white border-none shadow-2xl shadow-indigo-200">
                <p className="text-xs font-black uppercase tracking-widest opacity-80 mb-4">Total Tokens Today</p>
                <div className="flex items-end gap-4">
                  <span className="text-6xl font-black">{queue?.lastToken || 0}</span>
                  <span className="text-sm font-bold bg-white/20 px-2 py-1 rounded-lg mb-2">+12%</span>
                </div>
              </Card>
              <div className="grid grid-cols-2 gap-6">
                <Card className="p-6 border-none bg-teal-50">
                  <TrendingUp className="mb-4 h-8 w-8 text-teal-600" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-teal-600/60 mb-1">Avg Wait</p>
                  <p className="text-4xl font-black text-teal-900">12m</p>
                </Card>
                <Card className="p-6 border-none bg-orange-50">
                  <Users className="mb-4 h-8 w-8 text-orange-600" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-orange-600/60 mb-1">Peak Hour</p>
                  <p className="text-4xl font-black text-orange-900">11 AM</p>
                </Card>
              </div>
            </div>
            <Card className="h-64 flex flex-col items-center justify-center text-gray-300 border-dashed border-2 rounded-[2.5rem]">
              <TrendingUp className="h-12 w-12 mb-4 opacity-20" />
              <p className="font-bold">Peak Hours Visualization</p>
              <p className="text-xs">Coming soon in next update</p>
            </Card>
          </div>
        )}
      </main>

      <AnimatePresence>
        {showQR && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-6" onClick={() => setShowQR(false)}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm rounded-[3rem] bg-white p-10 text-center shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-2xl font-black text-gray-900 mb-2">Scan to Join</h3>
              <p className="text-gray-500 mb-8">Display this at your counter</p>
              
              <div className="mx-auto mb-8 flex justify-center rounded-[2.5rem] bg-white p-8 shadow-xl border-8 border-gray-50">
                <QRCodeSVG value={organisation.id} size={200} level="H" includeMargin />
              </div>
              
              <h4 className="text-xl font-black text-gray-900 mb-1">{organisation.name}</h4>
              <p className="text-sm text-gray-400 uppercase tracking-widest font-bold mb-8">{organisation.type}</p>
              
              <Button onClick={() => setShowQR(false)} className="w-full py-5 rounded-2xl font-black uppercase tracking-widest">Close</Button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <nav className="fixed bottom-0 left-0 right-0 border-t bg-white/80 backdrop-blur-xl px-8 py-4 shadow-2xl">
        <div className="flex justify-around">
          <button onClick={() => setActiveTab('queue')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'queue' ? 'text-indigo-600 scale-110' : 'text-gray-300')}>
            <LayoutDashboard className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Queue</span>
          </button>
          <button onClick={() => setActiveTab('services')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'services' ? 'text-indigo-600 scale-110' : 'text-gray-300')}>
            <Settings className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Services</span>
          </button>
          <button onClick={() => setActiveTab('analytics')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'analytics' ? 'text-indigo-600 scale-110' : 'text-gray-300')}>
            <TrendingUp className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Stats</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

// --- User Dashboard ---

function UserDashboard({ profile, notifications }: { profile: UserProfile; notifications: any[] }) {
  const [search, setSearch] = useState('');
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [myQueues, setMyQueues] = useState<QueueUser[]>([]);
  const [selectedOrg, setSelectedOrg] = useState<Organisation | null>(null);
  const [activeTab, setActiveTab] = useState<'home' | 'history' | 'alerts' | 'profile'>('home');
  const [showScanner, setShowScanner] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'organisations'), where('approvalStatus', '==', 'approved'));
    const unsubOrgs = onSnapshot(q, (snap) => {
      setOrganisations(snap.docs.map(d => ({ id: d.id, ...d.data() } as Organisation)));
    });

    const mq = query(
      collection(db, 'queueUsers'), 
      where('userId', '==', profile.uid),
      where('status', 'in', ['waiting', 'next', 'serving'])
    );
    const unsubMyQueues = onSnapshot(mq, (snap) => {
      setMyQueues(snap.docs.map(d => ({ id: d.id, ...d.data() } as QueueUser)));
    });

    return () => {
      unsubOrgs();
      unsubMyQueues();
    };
  }, [profile.uid]);

  const filteredOrgs = organisations.filter(o => 
    o.name.toLowerCase().includes(search.toLowerCase()) || 
    o.type.toLowerCase().includes(search.toLowerCase())
  );

  const handleQRScan = async (orgId: string) => {
    setShowScanner(false);
    try {
      const orgDoc = await getDoc(doc(db, 'organisations', orgId));
      if (!orgDoc.exists()) {
        alert("Organisation not found.");
        return;
      }
      const org = { id: orgDoc.id, ...orgDoc.data() } as Organisation;
      
      // Join Queue Logic
      const queueDoc = await getDoc(doc(db, 'queues', orgId));
      if (!queueDoc.exists()) {
        alert("Queue not found for this organisation.");
        return;
      }
      const queue = queueDoc.data() as Queue;
      const newToken = queue.lastToken + 1;

      // Check if already in queue
      const q = query(
        collection(db, 'queueUsers'), 
        where('userId', '==', profile.uid),
        where('organisationId', '==', orgId),
        where('status', '==', 'waiting')
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        alert("You are already in this queue!");
        setSelectedOrg(org);
        return;
      }

      await runTransaction(db, async (transaction) => {
        const qRef = doc(db, 'queues', orgId);
        const qSnap = await transaction.get(qRef);
        if (!qSnap.exists()) throw new Error("Queue not found");
        const currentLastToken = qSnap.data().lastToken;
        const nextToken = currentLastToken + 1;

        transaction.set(doc(collection(db, 'queueUsers')), {
          userId: profile.uid,
          organisationId: orgId,
          token: nextToken,
          status: 'waiting',
          joinedAt: new Date().toISOString(),
        });

        transaction.update(qRef, {
          lastToken: nextToken,
          updatedAt: new Date().toISOString()
        });
      });

      alert(`Successfully joined ${org.name} queue! Your token is ${newToken}.`);
      setSelectedOrg(org);
    } catch (error) {
      console.error("QR Join Error:", error);
      alert("Failed to join queue. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {activeTab === 'home' && (
        <>
          <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-xl px-8 py-6 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-[10px] font-black text-orange-500 uppercase tracking-[0.2em] mb-1">QueueLess Premium</p>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Hello, {profile.name.split(' ')[0]}!</h1>
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={() => setShowScanner(true)}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-gray-900 transition-all active:scale-90"
                >
                  <Scan className="h-6 w-6" />
                </button>
                <button 
                  onClick={() => setActiveTab('profile')}
                  className="h-12 w-12 overflow-hidden rounded-2xl bg-teal-100 border-2 border-white shadow-md"
                >
                  <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.uid}`} alt="Avatar" />
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <Input 
                placeholder="Search hospitals, banks, shops..." 
                className="pl-14 h-14 bg-gray-50 border-none rounded-2xl text-base"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </header>

          <main className="p-8 space-y-10">
            {myQueues.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-black text-gray-900">Active Queues</h2>
                  <span className="text-xs font-bold text-teal-600">{myQueues.length} Active</span>
                </div>
                <div className="space-y-6">
                  {myQueues.map(mq => (
                    <ActiveQueueCard key={mq.id} queueUser={mq} />
                  ))}
                </div>
              </section>
            )}

            <section>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-black text-gray-900">Nearby Services</h2>
                <button className="text-xs font-bold text-orange-500 uppercase tracking-widest">Explore All</button>
              </div>
              <div className="space-y-6">
                {filteredOrgs.map(org => (
                  <OrganisationCard 
                    key={org.id} 
                    org={org} 
                    onClick={() => setSelectedOrg(org)} 
                  />
                ))}
                {filteredOrgs.length === 0 && (
                  <div className="py-20 text-center">
                    <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-gray-50">
                      <Building2 className="h-12 w-12 text-gray-200" />
                    </div>
                    <p className="font-bold text-gray-300">No organisations found nearby</p>
                  </div>
                )}
              </div>
            </section>
          </main>
        </>
      )}

      {activeTab === 'history' && <HistoryTab profile={profile} />}
      {activeTab === 'alerts' && <AlertsTab profile={profile} notifications={notifications} />}
      {activeTab === 'profile' && <ProfileTab profile={profile} />}

      <AnimatePresence>
        {selectedOrg && (
          <OrganisationDetail 
            org={selectedOrg} 
            userId={profile.uid}
            onClose={() => setSelectedOrg(null)} 
          />
        )}
        {showScanner && (
          <QRScannerModal 
            onScan={handleQRScan} 
            onClose={() => setShowScanner(false)} 
          />
        )}
      </AnimatePresence>

      <nav className="fixed bottom-0 left-0 right-0 border-t bg-white/80 backdrop-blur-xl px-8 py-4 shadow-2xl">
        <div className="flex justify-around">
          <button onClick={() => setActiveTab('home')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'home' ? 'text-teal-600 scale-110' : 'text-gray-300')}>
            <LayoutDashboard className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Home</span>
          </button>
          <button onClick={() => setActiveTab('history')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'history' ? 'text-teal-600 scale-110' : 'text-gray-300')}>
            <History className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">History</span>
          </button>
          <button onClick={() => setActiveTab('alerts')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'alerts' ? 'text-teal-600 scale-110' : 'text-gray-300')}>
            <Bell className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Alerts</span>
          </button>
          <button onClick={() => setActiveTab('profile')} className={cn('flex flex-col items-center gap-1 transition-all', activeTab === 'profile' ? 'text-teal-600 scale-110' : 'text-gray-300')}>
            <User className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

function HistoryTab({ profile }: { profile: UserProfile }) {
  const [history, setHistory] = useState<QueueUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, 'queueUsers'), 
      where('userId', '==', profile.uid),
      where('status', 'in', ['completed', 'cancelled']),
      orderBy('joinedAt', 'desc'),
      limit(20)
    );
    return onSnapshot(q, (snap) => {
      setHistory(snap.docs.map(d => ({ id: d.id, ...d.data() } as QueueUser)));
      setLoading(false);
    });
  }, [profile.uid]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-8">
      <h2 className="text-3xl font-black text-gray-900 mb-8">Queue History</h2>
      {loading ? (
        <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" /></div>
      ) : (
        <div className="space-y-4">
          {history.map(h => (
            <Card key={h.id} className="flex items-center justify-between py-4 px-6">
              <div className="flex items-center gap-4">
                <div className={cn(
                  "flex h-12 w-12 items-center justify-center rounded-2xl font-black",
                  h.status === 'completed' ? "bg-green-50 text-green-600" : "bg-rose-50 text-rose-600"
                )}>
                  {h.token}
                </div>
                <div>
                  <p className="text-sm font-black text-gray-900">Token #{h.token}</p>
                  <p className="text-xs font-medium text-gray-400">{format(new Date(h.joinedAt), 'MMM d, yyyy')}</p>
                </div>
              </div>
              <span className={cn(
                "text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full",
                h.status === 'completed' ? "bg-green-100 text-green-700" : "bg-rose-100 text-rose-700"
              )}>
                {h.status}
              </span>
            </Card>
          ))}
          {history.length === 0 && (
            <div className="py-20 text-center text-gray-300">
              <History className="h-12 w-12 mx-auto mb-4 opacity-20" />
              <p className="font-bold">No history yet</p>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}

function AlertsTab({ profile, notifications }: { profile: UserProfile; notifications: any[] }) {
  const markAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (err) {
      console.error('Error marking notification as read:', err);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-8">
      <h2 className="text-3xl font-black text-gray-900 mb-8">Notifications</h2>
      <div className="space-y-4">
        {notifications.map(n => (
          <Card 
            key={n.id} 
            onClick={() => !n.read && markAsRead(n.id)}
            className={cn(
              "flex gap-4 items-start border-l-4 transition-all cursor-pointer",
              n.read ? "border-l-gray-200 opacity-60" : "border-l-orange-500 hover:bg-orange-50/50"
            )}
          >
            <div className="h-10 w-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-600 shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-start">
                <h4 className="font-black text-gray-900 text-sm">{n.title}</h4>
                {!n.read && <div className="h-2 w-2 rounded-full bg-orange-500 mt-1.5" />}
              </div>
              <p className="text-xs text-gray-500 mt-1">{n.body}</p>
              <p className="text-[10px] text-gray-300 mt-2 font-bold uppercase tracking-widest">
                {formatDistanceToNow(new Date(n.createdAt))} ago
              </p>
            </div>
          </Card>
        ))}
        {notifications.length === 0 && (
          <Card className="flex gap-4 items-start border-l-4 border-l-orange-500">
            <div className="h-10 w-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-600 shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-black text-gray-900 text-sm">Welcome to QueueLess!</h4>
              <p className="text-xs text-gray-500 mt-1">Start skipping queues today. Scan a QR code or search for nearby businesses.</p>
              <p className="text-[10px] text-gray-300 mt-2 font-bold uppercase tracking-widest">Just now</p>
            </div>
          </Card>
        )}
      </div>
    </motion.div>
  );
}

function ProfileTab({ profile }: { profile: UserProfile }) {
  const [view, setView] = useState<'main' | 'edit' | 'privacy' | 'notifications' | 'tos' | 'privacy-policy'>('main');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const updateProfile = async (data: Partial<UserProfile>) => {
    setLoading(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), data);
      setSuccess('Updated successfully!');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      console.error('Update error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (view === 'edit') {
    return (
      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="p-8 pb-32">
        <div className="flex items-center gap-4 mb-8">
          <button onClick={() => setView('main')} className="h-10 w-10 rounded-xl bg-gray-50 flex items-center justify-center">
            <ChevronRight className="h-5 w-5 rotate-180" />
          </button>
          <h2 className="text-2xl font-black text-gray-900">Edit Profile</h2>
        </div>
        <form className="space-y-6" onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          updateProfile({
            name: formData.get('name') as string,
            email: formData.get('email') as string,
            phoneNumber: formData.get('phone') as string,
          });
        }}>
          <div>
            <label className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2 block">Full Name</label>
            <Input name="name" defaultValue={profile.name} placeholder="Your Name" />
          </div>
          <div>
            <label className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2 block">Email Address</label>
            <Input name="email" defaultValue={profile.email} placeholder="Email" type="email" />
          </div>
          <div>
            <label className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2 block">Phone Number</label>
            <Input name="phone" defaultValue={profile.phoneNumber} placeholder="Phone Number" />
          </div>
          <Button type="submit" className="w-full py-4" disabled={loading}>
            {loading ? 'Saving...' : 'Save Changes'}
          </Button>
          {success && <p className="text-center text-teal-600 font-bold text-sm">{success}</p>}
        </form>
      </motion.div>
    );
  }

  if (view === 'privacy') {
    return (
      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="p-8 pb-32">
        <div className="flex items-center gap-4 mb-8">
          <button onClick={() => setView('main')} className="h-10 w-10 rounded-xl bg-gray-50 flex items-center justify-center">
            <ChevronRight className="h-5 w-5 rotate-180" />
          </button>
          <h2 className="text-2xl font-black text-gray-900">Privacy & Security</h2>
        </div>
        <div className="space-y-6">
          <section>
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-4">Password</h3>
            <Card className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <Lock className="h-5 w-5 text-gray-400" />
                <div>
                  <p className="font-bold text-gray-700">Change Password</p>
                  <p className="text-xs text-gray-400">Last changed 3 months ago</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => alert("Password reset email sent!")}>Reset</Button>
            </Card>
          </section>
          <section>
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-4">Linked Accounts</h3>
            <div className="space-y-3">
              <Card className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <img src="https://www.google.com/favicon.ico" className="h-5 w-5" alt="Google" />
                  <span className="font-bold text-gray-700">Google</span>
                </div>
                <span className="text-xs font-bold text-teal-600">Connected</span>
              </Card>
              <Card className="p-4 flex items-center justify-between opacity-50">
                <div className="flex items-center gap-4">
                  <Link className="h-5 w-5 text-gray-400" />
                  <span className="font-bold text-gray-700">Apple ID</span>
                </div>
                <Button variant="ghost" size="sm">Connect</Button>
              </Card>
            </div>
          </section>
        </div>
      </motion.div>
    );
  }

  if (view === 'notifications') {
    const prefs = profile.notificationPreferences || { push: true, email: true, sms: false };
    return (
      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="p-8 pb-32">
        <div className="flex items-center gap-4 mb-8">
          <button onClick={() => setView('main')} className="h-10 w-10 rounded-xl bg-gray-50 flex items-center justify-center">
            <ChevronRight className="h-5 w-5 rotate-180" />
          </button>
          <h2 className="text-2xl font-black text-gray-900">Notifications</h2>
        </div>
        <div className="space-y-4">
          {[
            { id: 'push', label: 'Push Notifications', desc: 'Get real-time alerts on your device' },
            { id: 'email', label: 'Email Alerts', desc: 'Receive queue updates via email' },
            { id: 'sms', label: 'SMS Notifications', desc: 'Get text messages for your turn' },
          ].map((item) => (
            <Card key={item.id} className="p-6 flex items-center justify-between">
              <div>
                <p className="font-bold text-gray-700">{item.label}</p>
                <p className="text-xs text-gray-400">{item.desc}</p>
              </div>
              <button 
                onClick={() => updateProfile({
                  notificationPreferences: {
                    ...prefs,
                    [item.id]: !prefs[item.id as keyof typeof prefs]
                  }
                })}
                className={cn(
                  "h-6 w-11 rounded-full transition-colors relative",
                  prefs[item.id as keyof typeof prefs] ? "bg-teal-600" : "bg-gray-200"
                )}
              >
                <div className={cn(
                  "absolute top-1 h-4 w-4 rounded-full bg-white transition-all",
                  prefs[item.id as keyof typeof prefs] ? "left-6" : "left-1"
                )} />
              </button>
            </Card>
          ))}
        </div>
      </motion.div>
    );
  }

  if (view === 'tos' || view === 'privacy-policy') {
    return (
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="p-8 pb-32">
        <div className="flex items-center gap-4 mb-8">
          <button onClick={() => setView('main')} className="h-10 w-10 rounded-xl bg-gray-50 flex items-center justify-center">
            <ChevronRight className="h-5 w-5 rotate-180" />
          </button>
          <h2 className="text-2xl font-black text-gray-900">
            {view === 'tos' ? 'Terms of Service' : 'Privacy Policy'}
          </h2>
        </div>
        <div className="prose prose-sm text-gray-500 space-y-4">
          {view === 'tos' ? (
            <>
              <p className="font-bold text-gray-900">1. Acceptance of Terms</p>
              <p>By using QueueLess, you agree to these terms. We provide a platform for queue management and remote joining.</p>
              <p className="font-bold text-gray-900">2. User Conduct</p>
              <p>Users must provide accurate information and not abuse the queue system. Multiple fake bookings may lead to account suspension.</p>
              <p className="font-bold text-gray-900">3. Service Availability</p>
              <p>We strive for 99.9% uptime but are not liable for missed turns due to technical issues or network connectivity.</p>
            </>
          ) : (
            <>
              <p className="font-bold text-gray-900">1. Data Collection</p>
              <p>We collect your name, email, and phone number to provide queue services. Location data is used only to show nearby businesses.</p>
              <p className="font-bold text-gray-900">2. Data Usage</p>
              <p>Your data is shared with the specific business you join a queue for. We never sell your personal information to third parties.</p>
              <p className="font-bold text-gray-900">3. Security</p>
              <p>We use industry-standard encryption to protect your data. You can request data deletion at any time through account settings.</p>
            </>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-8 pb-32">
      <div className="flex flex-col items-center mb-12">
        <div className="relative mb-6">
          <div className="h-32 w-32 rounded-[2.5rem] bg-teal-100 border-4 border-white shadow-2xl overflow-hidden">
            <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.uid}`} alt="Avatar" />
          </div>
          <button className="absolute -bottom-2 -right-2 h-10 w-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-lg border-2 border-white">
            <Settings className="h-5 w-5" />
          </button>
        </div>
        <h2 className="text-3xl font-black text-gray-900">{profile.name}</h2>
        <p className="text-gray-500 font-medium">{profile.email}</p>
        <div className="mt-4 flex gap-2">
          <span className="px-3 py-1 bg-teal-50 text-teal-600 text-[10px] font-black uppercase tracking-widest rounded-full">
            {profile.role}
          </span>
          <span className="px-3 py-1 bg-green-50 text-green-600 text-[10px] font-black uppercase tracking-widest rounded-full">
            Verified
          </span>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] px-2">Account Settings</h3>
        <Card onClick={() => setView('edit')} className="flex items-center justify-between py-4 px-6 cursor-pointer hover:bg-gray-50 transition-colors">
          <div className="flex items-center gap-4">
            <User className="h-5 w-5 text-gray-400" />
            <span className="font-bold text-gray-700">Edit Profile</span>
          </div>
          <ChevronRight className="h-5 w-5 text-gray-300" />
        </Card>
        <Card onClick={() => setView('privacy')} className="flex items-center justify-between py-4 px-6 cursor-pointer hover:bg-gray-50 transition-colors">
          <div className="flex items-center gap-4">
            <ShieldCheck className="h-5 w-5 text-gray-400" />
            <span className="font-bold text-gray-700">Privacy & Security</span>
          </div>
          <ChevronRight className="h-5 w-5 text-gray-300" />
        </Card>
        <Card onClick={() => setView('notifications')} className="flex items-center justify-between py-4 px-6 cursor-pointer hover:bg-gray-50 transition-colors">
          <div className="flex items-center gap-4">
            <Bell className="h-5 w-5 text-gray-400" />
            <span className="font-bold text-gray-700">Notification Settings</span>
          </div>
          <ChevronRight className="h-5 w-5 text-gray-300" />
        </Card>

        <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] px-2 pt-6">Support & Legal</h3>
        <Card onClick={() => setView('tos')} className="flex items-center justify-between py-4 px-6 cursor-pointer hover:bg-gray-50 transition-colors">
          <div className="flex items-center gap-4">
            <FileText className="h-5 w-5 text-gray-400" />
            <span className="font-bold text-gray-700">Terms of Service</span>
          </div>
          <ChevronRight className="h-5 w-5 text-gray-300" />
        </Card>
        <Card onClick={() => setView('privacy-policy')} className="flex items-center justify-between py-4 px-6 cursor-pointer hover:bg-gray-50 transition-colors">
          <div className="flex items-center gap-4">
            <ShieldCheck className="h-5 w-5 text-gray-400" />
            <span className="font-bold text-gray-700">Privacy Policy</span>
          </div>
          <ChevronRight className="h-5 w-5 text-gray-300" />
        </Card>
        
        <div className="pt-8">
          <Button variant="danger" className="w-full py-4" onClick={() => signOut(auth)}>
            <LogOut className="mr-2 h-5 w-5" />
            Sign Out
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

function ActiveQueueCard({ queueUser }: { queueUser: QueueUser; key?: React.Key }) {
  const [org, setOrg] = useState<Organisation | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);

  useEffect(() => {
    getDoc(doc(db, 'organisations', queueUser.organisationId)).then(s => {
      if (s.exists()) setOrg(s.data() as Organisation);
    });
    return onSnapshot(doc(db, 'queues', queueUser.organisationId), (s) => {
      if (s.exists()) setQueue(s.data() as Queue);
    });
  }, [queueUser.organisationId]);

  if (!org || !queue) return null;

  const peopleAhead = queueUser.token - queue.currentToken;

  return (
    <Card className="bg-teal-600 text-white p-6 relative overflow-hidden">
      <div className="relative z-10">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="text-lg font-bold">{org.name}</h3>
            <p className="text-teal-100 text-xs">{org.address}</p>
          </div>
          <div className="bg-white/20 rounded-lg px-3 py-1 text-xs font-bold">
            Token #{queueUser.token}
          </div>
        </div>
        
        <div className="flex items-end justify-between">
          <div>
            <p className="text-teal-100 text-[10px] uppercase tracking-wider font-bold mb-1">Status</p>
            <p className="text-2xl font-black">
              {peopleAhead <= 0 ? "Your Turn!" : `${peopleAhead} People Ahead`}
            </p>
          </div>
          <div className="text-right">
            <p className="text-teal-100 text-[10px] uppercase tracking-wider font-bold mb-1">Est. Wait</p>
            <p className="text-xl font-bold">{Math.max(0, peopleAhead * 5)} mins</p>
          </div>
        </div>
      </div>
      <div className="absolute -right-4 -bottom-4 opacity-10">
        <Users className="h-32 w-32" />
      </div>
    </Card>
  );
}

function OrganisationCard({ org, onClick }: { org: Organisation; onClick: () => void; key?: React.Key }) {
  const [queue, setQueue] = useState<Queue | null>(null);

  useEffect(() => {
    return onSnapshot(doc(db, 'queues', org.id), (s) => {
      if (s.exists()) setQueue(s.data() as Queue);
    });
  }, [org.id]);

  const getIcon = () => {
    switch (org.type) {
      case 'Hospital': return <Stethoscope className="h-6 w-6" />;
      case 'Bank': return <Landmark className="h-6 w-6" />;
      case 'Shop': return <ShoppingBag className="h-6 w-6" />;
      default: return <Wrench className="h-6 w-6" />;
    }
  };

  return (
    <Card className="flex gap-4 p-4 cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gray-50 text-gray-400">
        {getIcon()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between mb-1">
          <h3 className="font-bold text-gray-900 truncate">{org.name}</h3>
          <span className="text-[10px] font-bold text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full uppercase">
            {org.type}
          </span>
        </div>
        <p className="text-xs text-gray-500 mb-3 flex items-center gap-1">
          <MapPin className="h-3 w-3" /> {org.city} • 1.2 km
        </p>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-gray-400" />
            <span className="text-xs font-medium text-gray-700">
              {queue ? queue.lastToken - queue.currentToken : 0} waiting
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-gray-400" />
            <span className="text-xs font-medium text-gray-700">
              ~{queue ? (queue.lastToken - queue.currentToken) * 5 : 0}m wait
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}

function OrganisationDetail({ org, userId, onClose }: { org: Organisation; userId: string; onClose: () => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [isJoining, setIsJoining] = useState(false);

  useEffect(() => {
    const unsubQueue = onSnapshot(doc(db, 'queues', org.id), (s) => {
      if (s.exists()) setQueue(s.data() as Queue);
    });
    const sQuery = query(collection(db, 'services'), where('organisationId', '==', org.id));
    const unsubServices = onSnapshot(sQuery, (snap) => {
      setServices(snap.docs.map(d => ({ id: d.id, ...d.data() } as Service)));
    });
    return () => {
      unsubQueue();
      unsubServices();
    };
  }, [org.id]);

  const handleJoinQueue = async () => {
    if (!queue) return;
    setIsJoining(true);
    try {
      const newToken = queue.lastToken + 1;
      
      // Check if already in queue
      const q = query(
        collection(db, 'queueUsers'), 
        where('userId', '==', userId),
        where('organisationId', '==', org.id),
        where('status', '==', 'waiting')
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        alert("You are already in this queue!");
        setIsJoining(false);
        return;
      }

      await addDoc(collection(db, 'queueUsers'), {
        userId,
        organisationId: org.id,
        token: newToken,
        status: 'waiting',
        joinedAt: new Date().toISOString(),
      });

      await updateDoc(doc(db, 'queues', org.id), {
        lastToken: newToken,
        updatedAt: new Date().toISOString()
      });

      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'queueUsers');
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div 
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        className="w-full bg-white rounded-t-[32px] max-h-[90vh] overflow-y-auto p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="mx-auto mb-6 h-1.5 w-12 rounded-full bg-gray-200" />
        
        <div className="mb-6">
          <div className="flex items-start justify-between mb-2">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">{org.name}</h2>
              <p className="text-gray-500">{org.address}, {org.city}</p>
            </div>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-600 uppercase">
              {org.type}
            </span>
          </div>
          <p className="text-sm text-gray-600 leading-relaxed">{org.description}</p>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-8">
          <Card className="bg-gray-50 border-none p-4 text-center">
            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Current Token</p>
            <p className="text-3xl font-black text-gray-900">{queue?.currentToken || 0}</p>
          </Card>
          <Card className="bg-gray-50 border-none p-4 text-center">
            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Queue Length</p>
            <p className="text-3xl font-black text-gray-900">
              {queue ? queue.lastToken - queue.currentToken : 0}
            </p>
          </Card>
        </div>

        <div className="mb-8">
          <h3 className="text-lg font-bold mb-4">Services Available</h3>
          <div className="space-y-3">
            {services.map(s => (
              <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl border border-gray-100">
                <div className="h-10 w-10 rounded-full bg-teal-50 flex items-center justify-center text-teal-600">
                  <UserCircle className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-bold text-sm">{s.serviceName}</p>
                  <p className="text-xs text-gray-500">{s.providerName} • {s.timing}</p>
                </div>
              </div>
            ))}
            {services.length === 0 && <p className="text-sm text-gray-400 italic">No specific services listed</p>}
          </div>
        </div>

        <Button 
          onClick={handleJoinQueue} 
          className="w-full py-5 text-lg font-bold rounded-2xl shadow-xl shadow-teal-100"
          disabled={isJoining || !queue}
        >
          {isJoining ? "Joining..." : "Join Queue Now"}
        </Button>
      </motion.div>
    </motion.div>
  );
}

// --- Admin Panel ---

function AdminPanel({ profile }: { profile: UserProfile }) {
  const [pendingOrgs, setPendingOrgs] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'organisations'), where('approvalStatus', '==', 'pending'));
    return onSnapshot(q, (snap) => {
      setPendingOrgs(snap.docs.map(d => ({ id: d.id, ...d.data() } as Organisation)));
      setLoading(false);
    });
  }, []);

  const handleAction = async (orgId: string, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'organisations', orgId), { approvalStatus: status });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organisations/${orgId}`);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <header className="flex items-center justify-between mb-12">
        <div>
          <p className="text-[10px] font-black text-rose-600 uppercase tracking-[0.2em] mb-1">System Control</p>
          <h1 className="text-4xl font-black text-gray-900 tracking-tight">Admin Panel</h1>
        </div>
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => window.location.reload()}>
            <TrendingUp className="mr-2 h-5 w-5" /> Refresh
          </Button>
          <Button variant="ghost" onClick={() => signOut(auth)}>
            <LogOut className="mr-2 h-5 w-5" /> Sign Out
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-xl font-black text-gray-900">Pending Approvals</h2>
          <span className="px-3 py-1 bg-orange-100 text-orange-700 text-[10px] font-black uppercase tracking-widest rounded-full">
            {pendingOrgs.length} Requests
          </span>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><div className="h-12 w-12 animate-spin rounded-full border-4 border-rose-600 border-t-transparent" /></div>
        ) : (
          <div className="space-y-6">
            {pendingOrgs.map(org => (
              <Card key={org.id} className="p-8 border-none shadow-xl shadow-gray-100">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
                  <div className="space-y-4 flex-1">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-2xl bg-gray-50 flex items-center justify-center text-gray-400">
                        <Building2 className="h-6 w-6" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-black text-gray-900">{org.name}</h3>
                        <p className="text-sm font-bold text-orange-500 uppercase tracking-widest">{org.type}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest mb-1">Owner</p>
                        <p className="font-black text-gray-700">{org.ownerName}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest mb-1">Location</p>
                        <p className="font-black text-gray-700">{org.city}, {org.state}</p>
                      </div>
                    </div>
                    <div>
                      <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest mb-1">Description</p>
                      <p className="text-gray-600 leading-relaxed">{org.description}</p>
                    </div>
                  </div>
                  <div className="flex flex-row md:flex-col gap-3 shrink-0">
                    <Button 
                      className="bg-green-600 hover:bg-green-700 px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs"
                      onClick={() => handleAction(org.id, 'approved')}
                    >
                      Approve
                    </Button>
                    <Button 
                      variant="danger" 
                      className="px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs"
                      onClick={() => handleAction(org.id, 'rejected')}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
            {pendingOrgs.length === 0 && (
              <div className="py-32 text-center bg-white rounded-[3rem] shadow-sm border-2 border-dashed border-gray-100">
                <ShieldCheck className="h-20 w-20 text-gray-100 mx-auto mb-6" />
                <p className="text-xl font-black text-gray-300">All caught up! No pending requests.</p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
