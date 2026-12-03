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
import { cn, clearWriteQuotaFlag, isQuotaError, isWriteQuotaExceeded, logAction, markWriteQuotaExceeded } from './lib/utils';
import Modal from './components/Modal';
import { UserProfile, Registration, AdminDirectoryEntry, AdminLevel } from './types';
import { doc, getDoc, getDocFromServer, setDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { APIProvider } from '@vis.gl/react-google-maps';
import { PRIMARY_MASTER_ADMIN, SUPER_ADMINS } from './constants';
import CompanyPremiumShowcase from './components/CompanyPremiumShowcase';
import ThailandSafetyShowcase, {
  THAILAND_HIGHLIGHT_SCENES,
  SelectedTravelDestination,
} from './components/ThailandSafetyShowcase';
import RegistrationPortal from './components/RegistrationPortal';
import AdminAlertBell from './components/AdminAlertBell';
import GoogleTranslateSwitcher from './components/GoogleTranslateSwitcher';
import { setCachedFormsAccessToken } from './lib/googleFormsService';
import heroPremiumFleetPhoto from './assets/images/hero_premium_fleet_1795652644971.jpg';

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

  componentDidCatch(error: any, errorInfo: any) {
    console.error('React ErrorBoundary caught:', error, errorInfo);
  }

  handleError(event: ErrorEvent) {
    if (isQuotaError(event.error || event.message)) {
      event.preventDefault();
      markWriteQuotaExceeded(event.error || event.message);
      return;
    }
    // Never replace the whole UI on non-React window errors (e.g., ResizeObserver, third-party scripts, WebView quirks)
    console.warn('Non-fatal window error:', event.message || event.error);
  }

  handlePromiseRejection(event: PromiseRejectionEvent) {
    if (isQuotaError(event.reason)) {
      event.preventDefault();
      markWriteQuotaExceeded(event.reason);
      return;
    }
    console.warn('Unhandled promise rejection:', event.reason);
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
              <h2 className="text-xl font-bold text-slate-900">Quota Exceeded / โควต้าการเขียนเต็ม</h2>
              <p className="text-slate-600 text-sm">
                การใช้งานฐานข้อมูลเกินขีดจำกัดฟรีรายวันแล้ว (Free daily write quota exceeded) ระบบจะรีเซ็ตโควต้าใหม่ในวันพรุ่งนี้ (เวลา 14:00 น. ตามเวลาไทย / Midnight PT)
              </p>
              <p className="text-slate-400 text-xs">
                See Firestore Spark plan limits under Enterprise edition at{' '}
                <a
                  href="https://firebase.google.com/pricing#cloud-firestore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-indigo-600 hover:text-indigo-700"
                >
                  firebase.google.com/pricing
                </a>{' '}
                or check your{' '}
                <a
                  href="https://console.firebase.google.com/project/gen-lang-client-0138033294/firestore/databases/ai-studio-ba6faefc-accb-4a5d-9fd6-ffd5c80983a0/data?openUpgradeDialog=true"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-indigo-600 hover:text-indigo-700"
                >
                  Firebase Console
                </a>.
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
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button 
                onClick={() => this.setState({ hasError: false, error: null })}
                className="flex-1 py-3 bg-slate-100 text-slate-700 rounded-xl font-bold hover:bg-slate-200 transition-all"
              >
                ลองใหม่
              </button>
              <button 
                onClick={() => window.location.reload()}
                className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all"
              >
                โหลดหน้าใหม่
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type Tab = 'register' | 'admin' | 'driver' | 'docs';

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
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(() => isWriteQuotaExceeded());
  const [isGmpQuotaExceeded, setIsGmpQuotaExceeded] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string>('north');
  const [selectedTravelDestination, setSelectedTravelDestination] = useState<SelectedTravelDestination | null>(null);
  const [passengerPage, setPassengerPage] = useState<'home' | 'tourism' | 'passenger-register' | 'driver-training' | 'booking'>('home');
  const [returnPage, setReturnPage] = useState<'home' | 'tourism'>('home');
  const [pendingAdminAlertAction, setPendingAdminAlertAction] = useState<{
    registration?: Registration;
    action: 'chat' | 'review' | 'drivers';
  } | null>(null);
  const bookingFormRef = React.useRef<HTMLDivElement | null>(null);
  const createdProfileUidsRef = React.useRef<Set<string>>(new Set());
  const activeBackgroundScene =
    THAILAND_HIGHLIGHT_SCENES.find((s) => s.id === selectedSceneId) ||
    THAILAND_HIGHLIGHT_SCENES[0];
  const backgroundImageSrc =
    passengerPage === 'tourism' ? activeBackgroundScene.image : heroPremiumFleetPhoto;
  const backgroundImageAlt =
    passengerPage === 'tourism'
      ? activeBackgroundScene.title
      : 'ATC Transportation Premium Executive Fleet';

  useEffect(() => {
    const handleQuota = () => setIsQuotaExceeded(true);
    const handleGmpQuota = () => setIsGmpQuotaExceeded(true);
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    window.addEventListener('gmp-quota-exceeded', handleGmpQuota);
    return () => {
      window.removeEventListener('firestore-quota-exceeded', handleQuota);
      window.removeEventListener('gmp-quota-exceeded', handleGmpQuota);
    };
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
    const handleUrlChange = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      const page = params.get('page');
      const track = params.get('track');
      if (tab && ['register', 'admin', 'driver', 'docs'].includes(tab)) {
        setActiveTab(tab as Tab);
      }
      if (page === 'home' || page === 'tourism' || page === 'booking') {
        setPassengerPage(page);
      } else if (page === 'passenger-register') {
        setPassengerPage('passenger-register');
      } else if (page === 'driver-training') {
        setPassengerPage('driver-training');
      } else if (page === 'portal') {
        setPassengerPage(track === 'driver' ? 'driver-training' : 'passenger-register');
      } else if (track === 'passenger') {
        setPassengerPage('passenger-register');
      } else if (track === 'driver') {
        setPassengerPage('driver-training');
      }
    };
    const handleSwitchTab = (e: any) => {
      if (e.detail && ['register', 'admin', 'driver', 'docs'].includes(e.detail)) {
        setActiveTab(e.detail as Tab);
      }
    };
    const handleOpenMyTickets = () => {
      setActiveTab('register');
      setPassengerPage('booking');
    };
    handleUrlChange();
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('switch-tab', handleSwitchTab);
    window.addEventListener('open-my-tickets', handleOpenMyTickets);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('switch-tab', handleSwitchTab);
      window.removeEventListener('open-my-tickets', handleOpenMyTickets);
    };
  }, []);

  const showAlert = (title: string, message: string, type: 'danger' | 'info' | 'success' | 'warning' = 'info') => {
    setModal({ isOpen: true, title, message, type });
  };

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;
    let unsubscribeInvite: (() => void) | null = null;
    let unsubscribeAdminDir: (() => void) | null = null;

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
      if (unsubscribeAdminDir) {
        unsubscribeAdminDir();
        unsubscribeAdminDir = null;
      }

      if (currentUser) {
        setIsAuthLoading(true);
        const userEmail = currentUser.email?.toLowerCase().trim() || '';
        const isPrimaryMaster = userEmail === PRIMARY_MASTER_ADMIN;
        const isSuper = SUPER_ADMINS.includes(userEmail);
        const isAutoDriver = AUTO_DRIVER_EMAILS.includes(userEmail);

        // Fail-safe timeout for auth loading
        const authTimeout = setTimeout(() => {
          console.warn("Auth profile loading timed out. Entering degraded mode.");
          setIsAuthLoading(false);
          setUserProfile((prev) => prev || ({
            uid: currentUser.uid,
            email: userEmail,
            name: currentUser.displayName || userEmail.split('@')[0] || 'User',
            role: (isPrimaryMaster || isSuper) ? 'admin' : (isAutoDriver ? 'driver' : 'user'),
            adminLevel: (isPrimaryMaster || isSuper) ? 'master' : undefined,
            approvalStatus: (isPrimaryMaster || isSuper || isAutoDriver) ? 'approved' : 'pending'
          } as any));
        }, 8000);

        const profileRef = doc(db, 'userProfiles', currentUser.uid);

        let currentInviteState: { isInvited: boolean; inviteData: any | null } = {
          isInvited: false,
          inviteData: null,
        };
        let currentDirEntry: AdminDirectoryEntry | null = null;

        const attachProfileListener = () => {
          if (unsubscribeProfile) unsubscribeProfile();

          const { isInvited, inviteData } = currentInviteState;
          const dirEntry = currentDirEntry;

          unsubscribeProfile = onSnapshot(profileRef, (profileDoc) => {
            clearTimeout(authTimeout);
            try {
              if (profileDoc.metadata.hasPendingWrites) return;

              const resolveEffectiveAdmin = (profileData?: UserProfile | null): {
                role: UserProfile['role'];
                adminLevel?: AdminLevel;
                position?: string;
              } => {
                if (isPrimaryMaster) {
                  return {
                    role: 'admin',
                    adminLevel: 'master',
                    position: dirEntry?.position || profileData?.position,
                  };
                }
                if (dirEntry) {
                  if (dirEntry.status === 'active') {
                    return {
                      role: 'admin',
                      adminLevel: dirEntry.adminLevel || 'logistic',
                      position: dirEntry.position || profileData?.position,
                    };
                  }
                  // Explicitly revoked in adminDirectory
                  const fallbackRole: UserProfile['role'] =
                    (isInvited || isAutoDriver)
                      ? 'driver'
                      : profileData?.role === 'driver'
                      ? 'driver'
                      : 'user';
                  return { role: fallbackRole, adminLevel: undefined, position: profileData?.position };
                }
                if (profileData) {
                  if (profileData.role === 'admin') {
                    return {
                      role: 'admin',
                      adminLevel: profileData.adminLevel || 'master',
                      position: profileData.position,
                    };
                  }
                  if (profileData.role === 'driver' || isInvited || isAutoDriver) {
                    return { role: 'driver', position: profileData.position };
                  }
                  return { role: 'user', position: profileData.position };
                }
                // Brand-new profile (no profile doc and no adminDirectory entry yet)
                if (isSuper) {
                  return { role: 'admin', adminLevel: 'master' };
                }
                if (isInvited || isAutoDriver) {
                  return { role: 'driver' };
                }
                return { role: 'user' };
              };

              if (profileDoc.exists()) {
                const data = profileDoc.data() as UserProfile;
                const resolved = resolveEffectiveAdmin(data);
                const effectiveProfile: UserProfile = {
                  ...data,
                  role: resolved.role,
                  adminLevel: resolved.adminLevel,
                  position: resolved.position ?? data.position,
                };

                if (resolved.role === 'admin') {
                  effectiveProfile.approvalStatus = 'approved';
                  effectiveProfile.driverId = currentUser.uid;
                } else if (resolved.role === 'driver' && (isInvited || isAutoDriver)) {
                  effectiveProfile.approvalStatus = 'approved';
                  effectiveProfile.driverId = currentUser.uid;
                  effectiveProfile.name = inviteData?.name || data.name || currentUser.displayName || userEmail.split('@')[0];
                  effectiveProfile.phoneNumber = inviteData?.phone || data.phoneNumber;
                  effectiveProfile.isInvited = true;
                }

                setUserProfile(effectiveProfile);
                setIsAuthLoading(false);
              } else {
                const resolved = resolveEffectiveAdmin(null);
                const newProfile: any = {
                  uid: currentUser.uid,
                  email: userEmail,
                  name: (isInvited ? inviteData?.name : (currentUser.displayName || userEmail.split('@')[0])) || 'User',
                  role: resolved.role,
                };
                if (resolved.adminLevel) newProfile.adminLevel = resolved.adminLevel;
                if (resolved.position) newProfile.position = resolved.position;
                if (resolved.role === 'admin' || isInvited || isAutoDriver) {
                  newProfile.approvalStatus = 'approved';
                  newProfile.driverId = currentUser.uid;
                }
                if (isInvited || isAutoDriver) newProfile.isInvited = true;
                if (isInvited && inviteData?.phone) newProfile.phoneNumber = inviteData.phone;

                setUserProfile(newProfile);
                setIsAuthLoading(false);

                // Create user profile document once for brand-new users
                if (!isWriteQuotaExceeded() && !createdProfileUidsRef.current.has(currentUser.uid)) {
                  createdProfileUidsRef.current.add(currentUser.uid);
                  setDoc(profileRef, newProfile, { merge: true }).catch((err) => {
                    if (isQuotaError(err)) {
                      markWriteQuotaExceeded(err);
                      setIsQuotaExceeded(true);
                    } else {
                      console.warn('Initial profile creation warning:', err);
                    }
                  });
                }
              }
            } catch (err: any) {
              console.error("Internal profile error:", err);
              setIsAuthLoading(false);
              if (isQuotaError(err)) {
                markWriteQuotaExceeded(err);
              }
            }
          }, (err: any) => {
            clearTimeout(authTimeout);
            console.error("Profile error:", err);
            setIsAuthLoading(false);
            if (isQuotaError(err)) {
              markWriteQuotaExceeded(err);
            }
          });
        };

        if (!userEmail) {
          attachProfileListener();
        } else {
          let inviteResolved = false;
          let dirResolved = false;
          const maybeAttach = () => {
            if (inviteResolved && dirResolved) {
              attachProfileListener();
            }
          };

          const inviteRef = doc(db, 'invitedDrivers', userEmail);
          unsubscribeInvite = onSnapshot(inviteRef, (inviteDoc) => {
            currentInviteState = {
              isInvited: inviteDoc.exists(),
              inviteData: inviteDoc.exists() ? inviteDoc.data() : null,
            };
            inviteResolved = true;
            maybeAttach();
          }, (err: any) => {
            console.warn("Invite list warning:", err);
            if (isQuotaError(err)) markWriteQuotaExceeded(err);
            currentInviteState = { isInvited: false, inviteData: null };
            inviteResolved = true;
            maybeAttach();
          });

          const adminDirRef = doc(db, 'adminDirectory', userEmail);
          unsubscribeAdminDir = onSnapshot(adminDirRef, (dirDoc) => {
            currentDirEntry = dirDoc.exists() ? (dirDoc.data() as AdminDirectoryEntry) : null;
            dirResolved = true;
            maybeAttach();
          }, (err: any) => {
            console.warn("Admin directory lookup warning:", err);
            if (isQuotaError(err)) markWriteQuotaExceeded(err);
            currentDirEntry = null;
            dirResolved = true;
            maybeAttach();
          });
        }
      } else {
        setUserProfile(null);
        setIsAuthLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) (unsubscribeProfile as () => void)();
      if (unsubscribeInvite) (unsubscribeInvite as () => void)();
      if (unsubscribeAdminDir) (unsubscribeAdminDir as () => void)();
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
        const testDoc = doc(db, 'pickupPoints', 'connection-test');
        await getDocFromServer(testDoc).catch(() => {}); // Just a ping
        console.log('Firestore: Connectivity Active');
      } catch (err) {
        console.warn('Firestore: Connectivity Warning', err);
      }
    };
    checkConnection();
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
      
      if (errorCode === 'auth/popup-blocked' || errorCode === 'auth/operation-not-supported-in-this-environment') {
        showAlert(
          'Popup Blocked', 
          'เบราว์เซอร์ของคุณบล็อกหน้าต่างเข้าสู่ระบบ (เช่น เปิดผ่านแอป LINE/Facebook) กรุณาเปิดลิงก์ในเบราว์เซอร์ Chrome / Safari หรืออนุญาตป๊อปอัพ แล้วลองใหม่อีกครั้ง', 
          'warning'
        );
      } else if (errorCode === 'auth/unauthorized-domain') {
        showAlert(
          'Unauthorized Domain',
          `โดเมนนี้ (${window.location.hostname}) ยังไม่ได้รับการอนุญาตใน Firebase Console โปรดเปิดแอปในหน้าต่างใหม่ (Open in New Tab) หรือเพิ่มโดเมนใน Firebase Console Authorized domains`,
          'danger'
        );
      } else if (errorCode === 'auth/cancelled-popup-request') {
        showAlert(
          'Login Interrupted',
          'การเชื่อมต่อถูกขัดจังหวะ กรุณาลองคลิก Sign In อีกครั้ง หรือเปิดใช้งานผ่านเบราว์เซอร์ Chrome / Safari',
          'warning'
        );
      } else if (errorCode !== 'auth/popup-closed-by-user') {
        const tip = errorCode === 'auth/network-request-failed' ? 'โปรดตรวจสอบการเชื่อมต่ออินเทอร์เน็ต (Check internet connection)' : 'ลองเปิดแอปในเบราว์เซอร์ Chrome หรือ Safari';
        showAlert('Login Failed', `ไม่สามารถเข้าสู่ระบบได้: ${errorMessage} [Code: ${errorCode}]\n\n${tip}`, 'danger');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      setCachedFormsAccessToken(null);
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
  const isPrimaryMaster = userEmail === PRIMARY_MASTER_ADMIN;
  const isAdmin = Boolean(user && (isPrimaryMaster || userProfile?.role === 'admin'));
  const isMasterAdmin = Boolean(
    user &&
      (isPrimaryMaster ||
        (userProfile?.role === 'admin' && (userProfile?.adminLevel || 'master') === 'master'))
  );
  const effectiveAdminLevel: AdminLevel = isMasterAdmin ? 'master' : 'logistic';
  const isDriver = Boolean(
    isMasterAdmin || (userProfile?.role === 'driver' && userProfile?.approvalStatus === 'approved')
  );
  const isPendingApproval = userProfile?.approvalStatus === 'pending' && !isMasterAdmin;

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
        email: userEmail || user.email?.toLowerCase() || '',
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

  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <ErrorBoundary>
      <APIProvider
        apiKey={googleMapsApiKey}
        language="th"
        region="TH"
        libraries={['places', 'marker', 'routes']}
        onError={(err) => console.warn('Google Maps load warning:', err)}
      >
      <NotificationManager />
      <div className="min-h-screen relative font-sans text-slate-900 overflow-x-hidden">
      {/* Backdrop Image */}
      <div className="fixed inset-0 -z-10 pointer-events-none select-none overflow-hidden bg-slate-900">
        <img
          src={backgroundImageSrc}
          alt={backgroundImageAlt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center transition-opacity duration-500 scale-[1.01]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/55 via-slate-900/40 to-slate-100/90" />
        <div className="absolute inset-0 backdrop-blur-[1.5px]" />
      </div>

      {isGmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {/* Header */}
      <header className="bg-white/90 backdrop-blur-md border-b border-white/60 sticky top-0 z-[60] shadow-sm">
        {isQuotaExceeded && (
          <div className="bg-red-600 text-white px-4 py-2 text-center text-xs font-black uppercase tracking-widest animate-pulse">
            Database Quota Limit Reached - Using Read-Only Capacity (โควต้าการเขียนเต็ม - ใช้งานได้เฉพาะการอ่าน)
          </div>
        )}
        <div className="max-w-[1800px] mx-auto px-3 sm:px-6 lg:px-10 h-16 sm:h-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-200 shrink-0">
              <MapPin className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-base sm:text-xl tracking-tight text-indigo-900 leading-none truncate">ATC Transportation</h1>
              <p className="text-[9px] sm:text-[10px] font-bold text-indigo-500 uppercase tracking-[0.15em] sm:tracking-[0.2em] mt-0.5 sm:mt-1 truncate">local Thai guide &amp; travel support</p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-2xl">
            {tabs.filter(t => {
              if (isMasterAdmin) return true;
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

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <GoogleTranslateSwitcher />
            {user && isAdmin && (
              <AdminAlertBell
                userEmail={user.email}
                adminLevel={effectiveAdminLevel}
                isQuotaExceeded={isQuotaExceeded}
                onOpenTicketAction={(reg, action) => {
                  setActiveTab('admin');
                  setPendingAdminAlertAction({ registration: reg, action });
                }}
                onOpenApplications={
                  isMasterAdmin
                    ? () => {
                        setActiveTab('admin');
                        setPendingAdminAlertAction({ action: 'drivers' });
                      }
                    : undefined
                }
              />
            )}
            {user ? (
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="flex items-center gap-2 bg-indigo-50 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full border border-indigo-100">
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
                className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs sm:text-sm font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 disabled:opacity-50 whitespace-nowrap"
              >
                {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                {isLoggingIn ? 'Signing In...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Nav */}
      <nav className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-white/80 backdrop-blur-xl border border-slate-200 p-1.5 rounded-3xl shadow-2xl flex items-center gap-1">
        {tabs.filter(t => {
          if (isMasterAdmin) return true;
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
      <main className="max-w-[1800px] mx-auto px-3 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col items-center">
        {isQuotaExceeded && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl mb-8 p-6 bg-red-600 text-white rounded-3xl flex items-start sm:items-center gap-6 shadow-2xl shadow-red-200"
          >
            <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center shrink-0">
              <AlertCircle className="w-10 h-10" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-xl font-black uppercase tracking-tight">Write Quota Exceeded / โควต้าการเขียนเต็ม</h3>
              <p className="text-sm font-bold text-red-100">
                ขณะนี้ปริมาณการเขียนข้อมูลถึงขีดจำกัดฟรีรายวันแล้ว (Free daily write units reached). ท่านยังสามารถดูข้อมูลเดิมได้ แต่จะไม่สามารถลงทะเบียนใหม่หรือแก้ไขข้อมูลได้ในขณะนี้ ระบบจะรีเซ็ตในวันพรุ่งนี้เวลา 14:00 น. (Midnight PT)
              </p>
              <p className="text-xs text-red-100/90 font-medium flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Read-only mode active. Limits details:</span>
                <a
                  href="https://firebase.google.com/pricing#cloud-firestore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-bold text-white hover:text-red-100"
                >
                  Firestore Pricing (Spark Plan)
                </a>
                <span>·</span>
                <a
                  href="https://console.firebase.google.com/project/gen-lang-client-0138033294/firestore/databases/ai-studio-ba6faefc-accb-4a5d-9fd6-ffd5c80983a0/data?openUpgradeDialog=true"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-bold text-white hover:text-red-100"
                >
                  Open Firebase Console
                </a>
                <button
                  type="button"
                  onClick={() => {
                    clearWriteQuotaFlag();
                    window.location.reload();
                  }}
                  className="ml-auto px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white font-bold transition-colors"
                >
                  ตรวจสอบโควต้าอีกครั้ง (Retry)
                </button>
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
              className="w-full flex flex-col items-center space-y-4"
            >
              {/* Clean Navigation Switcher */}
              <div className="w-full max-w-2xl lg:max-w-6xl flex flex-wrap items-center justify-between gap-2 p-1.5 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/80 shadow-sm">
                <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setPassengerPage('home')}
                    className={cn(
                      'flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0',
                      passengerPage === 'home'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    )}
                  >
                    หน้าแรก · บริการรถพรีเมี่ยม &amp; ความปลอดภัย
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassengerPage('tourism')}
                    className={cn(
                      'flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0',
                      passengerPage === 'tourism'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    )}
                  >
                    หน้า 2 · ข้อมูลท่องเที่ยวในประเทศ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassengerPage('passenger-register')}
                    className={cn(
                      'flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                      passengerPage === 'passenger-register'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    )}
                  >
                    ผู้โดยสารระหว่างประเทศ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassengerPage('driver-training')}
                    className={cn(
                      'flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                      passengerPage === 'driver-training'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    )}
                  >
                    ลงทะเบียนอบรมคนขับรถ
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReturnPage(passengerPage === 'tourism' ? 'tourism' : 'home');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      bookingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  className={cn(
                    'w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0',
                    passengerPage === 'booking'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  )}
                >
                  จองตั๋วเพื่อนัดหมาย / ตั๋วของฉัน
                </button>
              </div>

              {passengerPage === 'home' && (
                <CompanyPremiumShowcase
                  currentUser={user}
                  isAdmin={isAdmin}
                  onSignIn={handleSignIn}
                  onBookNow={(destination) => {
                    setSelectedTravelDestination(destination ?? null);
                    setReturnPage('home');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      bookingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  onExploreTourism={() => {
                    setPassengerPage('tourism');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onViewTickets={() => {
                    setReturnPage('home');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      window.dispatchEvent(new CustomEvent('open-my-tickets'));
                    }, 100);
                  }}
                  onOpenRegistrationPortal={(track) => {
                    setPassengerPage(track === 'driver' ? 'driver-training' : 'passenger-register');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}

              {passengerPage === 'tourism' && (
                <ThailandSafetyShowcase
                  selectedSceneId={selectedSceneId}
                  onSelectScene={setSelectedSceneId}
                  onBackToHome={() => {
                    setPassengerPage('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onStartBooking={(destination) => {
                    if (destination) {
                      setSelectedTravelDestination(destination);
                    }
                    setReturnPage('tourism');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      bookingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  onViewTickets={() => {
                    setReturnPage('tourism');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      window.dispatchEvent(new CustomEvent('open-my-tickets'));
                    }, 100);
                  }}
                />
              )}

              {(passengerPage === 'passenger-register' || passengerPage === 'driver-training') && (
                <RegistrationPortal
                  currentUser={user}
                  userProfile={userProfile}
                  initialTrack={passengerPage === 'driver-training' ? 'driver' : 'passenger'}
                  onSignIn={handleSignIn}
                  onProceedToBooking={() => {
                    setReturnPage('home');
                    setPassengerPage('booking');
                    setTimeout(() => {
                      bookingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  onBackToHome={() => {
                    setPassengerPage('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onMemberUpdated={(updated) => setUserProfile(updated)}
                  isQuotaExceeded={isQuotaExceeded}
                />
              )}

              {passengerPage === 'booking' && (
                <div ref={bookingFormRef} className="w-full flex justify-center">
                  <RegistrationForm
                    isQuotaExceeded={isQuotaExceeded}
                    initialTravelDestination={selectedTravelDestination}
                    backButtonLabel={
                      returnPage === 'tourism'
                        ? '← กลับหน้า 2 (ข้อมูลท่องเที่ยวในประเทศ)'
                        : '← กลับหน้าแรก (แนะนำบริษัทและความปลอดภัย)'
                    }
                    onBackToShowcase={() => setPassengerPage(returnPage)}
                  />
                </div>
              )}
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
                <AdminDashboard
                  isQuotaExceeded={isQuotaExceeded}
                  adminLevel={effectiveAdminLevel}
                  userProfile={userProfile}
                  pendingAlertAction={pendingAdminAlertAction}
                  onClearPendingAlertAction={() => setPendingAdminAlertAction(null)}
                />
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
      <footer className="py-8 pb-28 md:py-10 bg-white/80 backdrop-blur-sm border-t border-slate-200/70 text-center px-4">
        <p className="text-slate-600 text-xs sm:text-sm font-medium leading-relaxed">
          &copy; 2026 ATC Transportation · แหล่งข้อมูลการท่องเที่ยวแห่งประเทศไทย (ททท.) และบริการดูแลการเดินทางทั่วไทยอย่างสะดวกสบายและปลอดภัย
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
    </APIProvider>
    </ErrorBoundary>
  );
}
