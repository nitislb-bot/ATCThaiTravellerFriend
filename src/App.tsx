import React, { useState, useEffect, Component, ReactNode } from 'react';
import { onIdTokenChanged, signInWithPopup, GoogleAuthProvider, User, getAuth } from 'firebase/auth';
import { auth } from './firebase';
import RegistrationForm from './components/RegistrationForm';
import AdminDashboard from './components/AdminDashboard';
import DriverDashboard from './components/DriverDashboard';
import Documentation from './components/Documentation';
import NotificationManager from './components/NotificationManager';
import { ClipboardList, ShieldCheck, BookOpen, LogIn, Loader2, MapPin, Navigation, User as UserIcon, ArrowRight, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, logAction } from './lib/utils';
import Modal from './components/Modal';
import { UserProfile } from './types';
import { doc, getDoc, setDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: any;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
    this.handleError = this.handleError.bind(this);
    this.handlePromiseRejection = this.handlePromiseRejection.bind(this);
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  handleError(event: ErrorEvent) {
    event.preventDefault();
    this.setState({ hasError: true, error: event.error || new Error(event.message) });
  }

  handlePromiseRejection(event: PromiseRejectionEvent) {
    event.preventDefault();
    this.setState({ hasError: true, error: event.reason });
  }

  componentDidMount() {
    window.addEventListener('error', this.handleError);
    window.addEventListener('unhandledrejection', this.handlePromiseRejection);
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.handleError);
    window.removeEventListener('unhandledrejection', this.handlePromiseRejection);
  }

  render() {
    if (this.state.hasError) {
      let errorMessage = "เกิดข้อผิดพลาดบางอย่าง กรุณาลองใหม่อีกครั้ง";
      let isQuota = false;
      try {
        const errorMsg = this.state.error?.message || String(this.state.error) || "";
        if (errorMsg.includes('Quota exceeded') || errorMsg.includes('resource-exhausted')) {
          isQuota = true;
        } else {
          const parsed = JSON.parse(errorMsg);
          if (parsed.error && parsed.error.includes('Missing or insufficient permissions')) {
            errorMessage = "คุณไม่มีสิทธิ์เข้าถึงข้อมูลส่วนนี้ (Permission Denied)";
          } else if (parsed.error && (parsed.error.includes('Quota exceeded') || parsed.error.includes('resource-exhausted'))) {
             isQuota = true;
          }
        }
      } catch (e) {
        // Not a JSON error
        const errorMsg = this.state.error?.message || String(this.state.error) || "";
        if (errorMsg.includes('Quota exceeded') || errorMsg.includes('resource-exhausted')) {
          isQuota = true;
        }
      }

      if (isQuota) {
        return (
          <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
            <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-2xl text-center space-y-4 border border-red-100">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto text-red-600">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Quota Exceeded</h2>
              <p className="text-slate-500 text-sm">
                การใช้งานฐานข้อมูลเกินขีดจำกัดที่กำหนดไว้สำหรับวันนี้ (Quota Exceeded) กรุณากลับมาใช้งานใหม่อีกครั้งในวันพรุ่งนี้
              </p>
              <p className="text-slate-400 text-xs">
                Daily read/write quotas have been reached. Limits are reset at midnight Pacific Time.
              </p>
              <button 
                onClick={() => window.location.reload()}
                className="w-full py-3 mt-4 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all"
              >
                โหลดหน้าใหม่
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
          <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-2xl text-center space-y-4 border border-red-100">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto text-red-600">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">เกิดข้อผิดพลาด</h2>
            <p className="text-slate-500 text-sm">{errorMessage}</p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type Tab = 'register' | 'admin' | 'driver' | 'docs';

// Constants for access control
const SUPER_ADMINS = [
  "nitislb@gmail.com", 
  "sirimonsuwanno@gmail.com", 
  "natnicha.b43@gmail.com",
  "natnichab43@gmail.com", // Variation without dot
  "muay280243@gmail.com"
];

const AUTO_DRIVER_EMAILS = [
  "woraphat528@gmail.com", 
  "pumin_fill@hotmail.com",
  "mnisuwrrnxastawuthi@gmail.com"
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('register');
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setIsQuotaExceeded(true);
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    return () => window.removeEventListener('firestore-quota-exceeded', handleQuota);
  }, []);

  const [modal, setModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: 'danger' | 'info' | 'success' | 'warning';
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'info'
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && ['register', 'admin', 'driver', 'docs'].includes(tab)) {
      setActiveTab(tab as Tab);
    }
  }, []);

  const showAlert = (title: string, message: string, type: 'danger' | 'info' | 'success' | 'warning' = 'info') => {
    setModal({ isOpen: true, title, message, type });
  };

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;
    let unsubscribeInvite: (() => void) | null = null;

    const unsubscribeAuth = onIdTokenChanged(auth, async (currentUser) => {
      setUser(currentUser);
      
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      if (unsubscribeInvite) {
        unsubscribeInvite();
        unsubscribeInvite = null;
      }

      if (currentUser) {
        console.log("Auth State Changed: Logged In", {
          email: currentUser.email,
          uid: currentUser.uid,
          emailVerified: currentUser.emailVerified
        });
        setIsAuthLoading(true);
        const userEmail = currentUser.email?.toLowerCase().trim() || '';
        const isSuper = SUPER_ADMINS.includes(userEmail);
        console.log("Access Check (SUPER_ADMINS):", { userEmail, isSuper });
        const isAutoDriver = AUTO_DRIVER_EMAILS.includes(userEmail);

        // Fail-safe timeout for auth loading
        const authTimeout = setTimeout(() => {
          if (isAuthLoading) {
            console.warn("Auth profile loading timed out. Entering degraded mode.");
            setIsAuthLoading(false);
            // If we have no profile yet, but we are a super admin or auto driver by email, 
            // construct a temporary profile for better UX while Firestore retries
            if (!userProfile) {
              setUserProfile({
                uid: currentUser.uid,
                email: userEmail,
                name: currentUser.displayName || userEmail.split('@')[0] || 'User',
                role: isSuper ? 'admin' : (isAutoDriver ? 'driver' : 'user'),
                approvalStatus: (isSuper || isAutoDriver) ? 'approved' : 'pending'
              } as any);
            }
          }
        }, 8000);

        const profileRef = doc(db, 'userProfiles', currentUser.uid);
        const inviteRef = doc(db, 'invitedDrivers', userEmail);

        unsubscribeInvite = onSnapshot(inviteRef, (inviteDoc) => {
          const isInvited = inviteDoc.exists();
          const inviteData = isInvited ? inviteDoc.data() : null;

          if (unsubscribeProfile) unsubscribeProfile();
          
          unsubscribeProfile = onSnapshot(profileRef, async (profileDoc) => {
            clearTimeout(authTimeout);
            try {
              if (profileDoc.metadata.hasPendingWrites) return;
              if (profileDoc.exists()) {
                const data = profileDoc.data() as UserProfile;
                let needsUpdate = false;
                const updatedFields: Partial<UserProfile> = {};

                if (isSuper && (data.role !== 'admin' || data.driverId !== currentUser.uid)) {
                  updatedFields.role = 'admin';
                  updatedFields.approvalStatus = 'approved';
                  updatedFields.driverId = currentUser.uid;
                  if (!data.approvedAt) updatedFields.approvedAt = serverTimestamp();
                  needsUpdate = true;
                } else if ((isInvited || isAutoDriver) && (data.role !== 'driver' || data.driverId !== currentUser.uid)) {
                  updatedFields.role = 'driver';
                  updatedFields.approvalStatus = 'approved';
                  updatedFields.driverId = currentUser.uid;
                  updatedFields.name = inviteData?.name || data.name || currentUser.displayName || userEmail.split('@')[0];
                  updatedFields.phoneNumber = inviteData?.phone || data.phoneNumber;
                  updatedFields.isInvited = true;
                  if (!data.approvedAt) updatedFields.approvedAt = inviteData?.invitedAt || serverTimestamp();
                  needsUpdate = true;
                }

                if (needsUpdate) {
                  try {
                    await setDoc(profileRef, { ...updatedFields, lastActive: serverTimestamp() }, { merge: true });
                  } catch (e: any) {
                    // Suppress noisy UI alerts for background profile sync failures
                    if (e?.message?.includes('Quota exceeded') || String(e).includes('resource-exhausted')) {
                      setIsQuotaExceeded(true);
                    }
                    console.warn("Could not sync profile update (Quota?):", e);
                  }
                }
                
                // Use server-side values primarily for initial state
                setUserProfile(data);
                setIsAuthLoading(false);
              } else {
                const newProfile: any = {
                  uid: currentUser.uid,
                  email: userEmail,
                  name: (isInvited ? inviteData?.name : (currentUser.displayName || userEmail.split('@')[0])) || 'User',
                  role: isSuper ? 'admin' : ((isInvited || isAutoDriver) ? 'driver' : 'user'),
                  lastActive: serverTimestamp()
                };
                if (isSuper || isInvited || isAutoDriver) {
                  newProfile.approvalStatus = 'approved';
                  newProfile.driverId = currentUser.uid;
                  newProfile.approvedAt = serverTimestamp();
                }
                if (isInvited || isAutoDriver) newProfile.isInvited = true;
                if (isInvited && inviteData?.phone) newProfile.phoneNumber = inviteData.phone;
                
                try {
                  await setDoc(profileRef, newProfile);
                } catch (e: any) {
                  // Suppress noisy UI alerts for background profile creation failures
                  if (e?.message?.includes('Quota exceeded') || String(e).includes('resource-exhausted')) {
                    setIsQuotaExceeded(true);
                  }
                  console.warn("Could not create profile (Quota?):", e);
                }
                setUserProfile(newProfile);
                setIsAuthLoading(false);
              }
            } catch (err: any) {
              console.error("Internal profile error:", err);
              setIsAuthLoading(false);
              if (err?.message?.includes('Quota exceeded') || String(err).includes('resource-exhausted')) {
                window.dispatchEvent(new CustomEvent('firestore-quota-exceeded', { detail: { error: String(err) } }));
              }
            }
          }, (err: any) => {
            clearTimeout(authTimeout);
            console.error("Profile error:", err);
            setIsAuthLoading(false);
            if (err?.message?.includes('Quota exceeded') || String(err).includes('resource-exhausted')) {
              window.dispatchEvent(new CustomEvent('firestore-quota-exceeded', { detail: { error: String(err) } }));
            }
          });
        }, (err: any) => {
          console.error("Invite list error:", err);
          if (unsubscribeProfile) unsubscribeProfile();
          unsubscribeProfile = onSnapshot(profileRef, (pDoc) => {
             clearTimeout(authTimeout);
             if (pDoc.exists()) {
               setUserProfile(pDoc.data() as UserProfile);
             }
             setIsAuthLoading(false);
          });
        });
      } else {
        setUserProfile(null);
        setIsAuthLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) (unsubscribeProfile as () => void)();
      if (unsubscribeInvite) (unsubscribeInvite as () => void)();
    };
  }, []);

  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // System Diagnostics
  useEffect(() => {
    console.log('--- System Diagnostics ---');
    console.log('Host:', window.location.hostname);
    console.log('User Agent:', navigator.userAgent);
    
    // Check Firestore Connectivity
    const checkConnection = async () => {
      try {
        const { doc, getDocFromServer } = await import('firebase/firestore');
        const testDoc = doc(db, 'pickupPoints', 'connection-test');
        await getDocFromServer(testDoc).catch(() => {}); // Just a ping
        console.log('Firestore: Connectivity Active');
      } catch (err) {
        console.warn('Firestore: Connectivity Warning', err);
      }
    };
    checkConnection();
    
    const handleQuotaExceeded = () => {
      setIsQuotaExceeded(true);
    };
    window.addEventListener('firestore-quota-exceeded', handleQuotaExceeded);
    
    return () => {
      window.removeEventListener('firestore-quota-exceeded', handleQuotaExceeded);
    }
  }, []);

  const handleSignIn = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      logAction('Login', 'auth', `User ${result.user.email} signed in successfully`, result.user.displayName || undefined);
    } catch (error: any) {
      console.error('Detailed Login Error:', error);
      const errorCode = error.code || 'unknown';
      const errorMessage = error.message || 'No detailed message provided';
      
      if (errorCode === 'auth/popup-blocked') {
        showAlert(
          'Popup Blocked', 
          'เบราว์เซอร์ของคุณบล็อกหน้าต่างเข้าสู่ระบบ โปรดอนุญาตป๊อปอัพ หรือคลิกปุ่ม "Open in new tab" ที่มุมขวาบนเพื่อใช้งาน (Your browser blocked the login popup. Please allow popups or click "Open in new tab" in the top right corner.)', 
          'warning'
        );
      } else if (errorCode === 'auth/unauthorized-domain') {
        showAlert(
          'Unauthorized Domain',
          `โดเมนนี้ (${window.location.hostname}) ยังไม่ได้รับการอนุญาตใน Firebase Console โปรดเปิดแอปในหน้าต่างใหม่ (Open in New Tab) หรือเพิ่มโดเมนใน Firebase Console Authorized domains (This domain is not authorized in Firebase. Please open in New Tab or add to Authorized domains.)`,
          'danger'
        );
      } else if (errorCode === 'auth/cancelled-popup-request') {
        showAlert(
          'Login Interrupted',
          'การเชื่อมต่อถูกขัดจังหวะ หากคุณเห็นข้อความนี้บ่อยครั้ง โปรดคลิกปุ่ม "Open in New Tab" ที่มุมขวาบนเพื่อความเสถียรสูงสุด (Connection interrupted. If this persists, please click "Open in New Tab" in the top right for better stability.)',
          'warning'
        );
      } else if (errorCode !== 'auth/popup-closed-by-user') {
        const tip = errorCode === 'auth/network-request-failed' ? 'โปรดตรวจสอบการเชื่อมต่ออินเทอร์เน็ต (Check internet connection)' : 'ลองเปิดแอปในแท็บใหม่ (Try opening in a new tab)';
        showAlert('Login Failed', `ไม่สามารถเข้าสู่ระบบได้: ${errorMessage} [Code: ${errorCode}]\n\n${tip}`, 'danger');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      setActiveTab('register');
    } catch (err) {
      console.error("Logout error:", err);
    }
  };

  const tabs = [
    { id: 'register', label: 'ลงทะเบียน', icon: ClipboardList },
    { id: 'driver', label: 'Driver', icon: Navigation },
    { id: 'admin', label: 'Logistics Admin', icon: ShieldCheck },
    { id: 'docs', label: 'คู่มือ AppSheet', icon: BookOpen },
  ];

  const userEmail = user?.email?.toLowerCase().trim() || '';
  const isSuperAdmin = userEmail ? SUPER_ADMINS.includes(userEmail) : false;
  
  if (user && isSuperAdmin) {
    console.log("User identified as Super Admin in UI:", userEmail);
  }

  const isAdmin = userProfile?.role === 'admin' || isSuperAdmin;
  const isDriver = (userProfile?.role === 'driver' && userProfile?.approvalStatus === 'approved') || isSuperAdmin;
  const isPendingApproval = userProfile?.approvalStatus === 'pending' && !isSuperAdmin;

  const handleRegisterAsDriver = async () => {
    if (!user || isQuotaExceeded) return;
    try {
      const driverName = userProfile?.name || user.displayName || user.email?.split('@')[0] || 'Unknown Driver';
      const newProfile: UserProfile = {
        ...userProfile!,
        role: 'driver',
        driverId: user.uid
      };
      
      // Update User Profile
      await setDoc(doc(db, 'userProfiles', user.uid), newProfile);
      
      // Also add to 'drivers' collection so admin can assign
      await setDoc(doc(db, 'drivers', user.uid), {
        name: driverName,
        phone: '000-000-0000', // Placeholder, driver can update later
        status: 'active'
      });

      setUserProfile(newProfile);
      setActiveTab('driver');
      showAlert("Success", "You are now registered as a Driver!", "success");
    } catch (err: any) {
      console.error("Error registering as driver:", err);
      if (String(err).includes('resource-exhausted')) {
        showAlert("Quota Limit", "ไม่สามารถบันทึกข้อมูลได้เนื่องจากโควต้าของวันนี้เต็มแล้ว (Quota limit reached).", "warning");
      } else {
        showAlert("Error", "Failed to register as driver.", "danger");
      }
    }
  };

  return (
    <ErrorBoundary>
      <NotificationManager />
      <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        {isQuotaExceeded && (
          <div className="bg-red-600 text-white px-4 py-2 text-center text-xs font-black uppercase tracking-widest animate-pulse">
            Database Quota Limit Reached - Using Read-Only Capacity (โควต้าการเขียนเต็ม - ใช้งานได้เฉพาะการอ่าน)
          </div>
        )}
        <div className="max-w-[1800px] mx-auto px-6 lg:px-10 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-black text-xl tracking-tight text-indigo-900 leading-none">SBS Transportation support</h1>
              <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-[0.2em] mt-1">Logistics System</p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-2xl">
            {tabs.filter(t => {
              if (isSuperAdmin) return true;
              if (t.id === 'admin') return isAdmin;
              if (t.id === 'driver') return isDriver;
              return true;
            }).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as Tab)}
                className={cn(
                  "flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold transition-all",
                  activeTab === tab.id 
                    ? "bg-white text-indigo-600 shadow-sm" 
                    : "text-slate-500 hover:text-slate-700 hover:bg-slate-200/50"
                )}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 bg-indigo-50 px-3 py-1.5 rounded-full border border-indigo-100 mr-1">
                  <img 
                    src={user.photoURL || ''} 
                    alt={user.displayName || ''} 
                    className="w-7 h-7 rounded-full border border-white shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                  <span className="text-xs font-bold text-indigo-700 hidden sm:block">{user.displayName}</span>
                </div>
                <button 
                  onClick={handleSignOut}
                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                  title="Sign Out"
                >
                  <LogIn className="w-5 h-5 rotate-180" />
                </button>
              </div>
            ) : (
              <button 
                onClick={handleSignIn}
                disabled={isLoggingIn}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 disabled:opacity-50"
              >
                {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                {isLoggingIn ? 'Signing In...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Nav */}
      <nav className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-white/80 backdrop-blur-xl border border-slate-200 p-1.5 rounded-3xl shadow-2xl flex items-center gap-1">
        {tabs.filter(t => {
          if (isSuperAdmin) return true;
          if (t.id === 'admin') return isAdmin;
          if (t.id === 'driver') return isDriver;
          return true;
        }).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as Tab)}
            className={cn(
              "flex flex-col items-center gap-1 px-5 py-2.5 rounded-2xl transition-all",
              activeTab === tab.id 
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-200" 
                : "text-slate-400 hover:text-slate-600"
            )}
          >
            <tab.icon className="w-5 h-5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <main className="max-w-[1800px] mx-auto px-6 lg:px-10 py-8 flex flex-col items-center">
        {isQuotaExceeded && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl mb-8 p-6 bg-red-600 text-white rounded-3xl flex items-center gap-6 shadow-2xl shadow-red-200"
          >
            <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center shrink-0">
              <AlertCircle className="w-10 h-10" />
            </div>
            <div>
              <h3 className="text-xl font-black uppercase tracking-tight">Write Quota Exceeded / โควต้าการเขียนเต็ม</h3>
              <p className="text-sm font-bold text-red-100 mt-1">
                ขณะนี้ปริมาณการใช้งานถึงขีดจำกัดสำหรับวันนี้แล้ว (Write Limit Reached). ท่านยังสามารถดูข้อมูลเดิมได้ แต่จะไม่สามารถลงทะเบียนใหม่หรือแก้ไขข้อมูลได้ในขณะนี้ ระบบจะรีเซ็ตในวันพรุ่งนี้เวลา 14:00 น.
              </p>
              <p className="text-xs text-red-200 mt-2 italic font-medium">
                Daily free-tier write limits reached. Read-only mode active. Resets at midnight PT.
              </p>
            </div>
          </motion.div>
        )}
        
        {!user && !isAuthLoading && !isQuotaExceeded && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-2xl mb-8 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-4 text-amber-800"
          >
            <AlertCircle className="w-6 h-6 shrink-0" />
            <div className="text-xs font-bold leading-relaxed">
              <p>หากปุ่ม Sign In คลิกแล้วไม่ขึ้นหน้าต่างใหม่ โปรดคลิกปุ่ม <span className="bg-amber-200 px-1 rounded text-amber-900 border border-amber-300">Open in new tab</span> ที่มุมบนขวาของหน้าจอ</p>
              <p className="mt-1 opacity-75">(If Sign In popup doesn't appear, please use the "Open in new tab" button in the top right corner.)</p>
            </div>
          </motion.div>
        )}
        <AnimatePresence mode="wait">
          {activeTab === 'register' && (
            <motion.div
              key="register"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full flex justify-center"
            >
              <RegistrationForm isQuotaExceeded={isQuotaExceeded} />
            </motion.div>
          )}

          {activeTab === 'driver' && (
            <motion.div
              key="driver"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full flex flex-col items-center"
            >
              {isAuthLoading ? (
                <div className="flex flex-col items-center justify-center p-20">
                  <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
                  <p className="text-slate-500 font-medium">กำลังตรวจสอบสิทธิ์...</p>
                </div>
              ) : isDriver ? (
                <DriverDashboard profile={userProfile!} isQuotaExceeded={isQuotaExceeded} />
              ) : (
                <div className="max-w-md w-full bg-white p-12 rounded-3xl shadow-2xl border border-slate-100 text-center space-y-6">
                  <div className="w-20 h-20 bg-indigo-100 rounded-3xl flex items-center justify-center mx-auto text-indigo-600">
                    <ShieldCheck className="w-10 h-10" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-black text-slate-900">Access Restricted</h2>
                    <p className="text-slate-500 text-sm">
                      Only authorized drivers can access this dashboard. 
                      Please contact Niti Nopmak to be added to the official driver fleet.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}
          {activeTab === 'admin' && (
            <motion.div
              key="admin"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full flex flex-col items-center"
            >
              {isAuthLoading ? (
                <div className="flex flex-col items-center justify-center p-20">
                  <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
                  <p className="text-slate-500 font-medium">กำลังตรวจสอบสิทธิ์...</p>
                </div>
              ) : isAdmin ? (
                <AdminDashboard isQuotaExceeded={isQuotaExceeded} />
              ) : (
                <div className="max-w-md w-full bg-white p-12 rounded-3xl shadow-2xl border border-slate-100 text-center space-y-6">
                  <div className="w-20 h-20 bg-indigo-100 rounded-3xl flex items-center justify-center mx-auto text-indigo-600">
                    <ShieldCheck className="w-10 h-10" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-black text-slate-900">Admin Only</h2>
                    <p className="text-slate-500">กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบเพื่อเข้าถึงข้อมูลการลงทะเบียน</p>
                  </div>
                  <button 
                    onClick={handleSignIn}
                    disabled={isLoggingIn}
                    className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 flex items-center justify-center gap-3 disabled:opacity-50"
                  >
                    {isLoggingIn ? <Loader2 className="w-6 h-6 animate-spin" /> : <LogIn className="w-6 h-6" />}
                    {isLoggingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'docs' && (
            <motion.div
              key="docs"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full flex justify-center"
            >
              <Documentation />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="py-12 border-t border-slate-200 text-center">
        <p className="text-slate-400 text-sm font-medium">
          &copy; 2026 Base HIB Hatyai Logistics. All rights reserved.
        </p>
      </footer>
      <Modal 
        isOpen={modal.isOpen}
        onClose={() => setModal(prev => ({ ...prev, isOpen: false }))}
        title={modal.title}
        message={modal.message}
        type={modal.type}
        showCancel={false}
      />
    </div>
    </ErrorBoundary>
  );
}
