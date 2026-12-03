import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  CreditCard, 
  QrCode, 
  MapPin, 
  Navigation, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Share2, 
  Copy, 
  Calendar, 
  ArrowRight, 
  Sparkles, 
  User, 
  Phone, 
  Building, 
  Save, 
  Download,
  AlertCircle,
  Lock,
  LogIn,
  ShieldCheck,
  CheckCircle,
  Loader2
} from 'lucide-react';
import { FrequentLocation, MemberProfile, PickupPoint, DestinationBase, UserProfile } from '../types';
import { DESTINATIONS } from '../constants';
import { db } from '../firebase';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { applyForMembership, formatMemberCode } from '../lib/membershipManager';

interface MembershipPageProps {
  currentUser: any;
  userProfile: UserProfile | null;
  pickupPoints: PickupPoint[];
  destinations: DestinationBase[];
  onSelectFrequentRoute?: (route: FrequentLocation) => void;
  onNavigateToBooking?: () => void;
  onSignIn?: () => void;
  onMemberProfileUpdated?: (updated: UserProfile) => void;
  isQuotaExceeded?: boolean;
}

export default function MembershipPage({
  currentUser,
  userProfile,
  pickupPoints,
  destinations,
  onSelectFrequentRoute,
  onNavigateToBooking,
  onSignIn,
  onMemberProfileUpdated,
  isQuotaExceeded
}: MembershipPageProps) {
  // Membership check
  const [isMember, setIsMember] = useState(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);

  // Application form state (for logged in users who haven't applied yet)
  const [appFullName, setAppFullName] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appEmpId, setAppEmpId] = useState('');
  const [appDepartment, setAppDepartment] = useState('Operations');
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  // Member Profile state
  const [memberCode, setMemberCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('');
  const [frequentLocations, setFrequentLocations] = useState<FrequentLocation[]>([]);

  // QR Code state
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [isSavedToast, setIsSavedToast] = useState(false);
  const [welcomeToast, setWelcomeToast] = useState<string | null>(null);

  // New location form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newPickup, setNewPickup] = useState('');
  const [newDest, setNewDest] = useState(destinations[0]?.name || DESTINATIONS[0].name);
  const [newScope, setNewScope] = useState<'in_city' | 'outside_city'>('in_city');
  const [newNotes, setNewNotes] = useState('');

  // 1. Evaluate membership status on mount or when currentUser/userProfile changes
  useEffect(() => {
    if (!currentUser) {
      setIsMember(false);
      setIsLoadingProfile(false);
      return;
    }

    // Pre-fill application form with whatever info is known
    setAppFullName(userProfile?.name || currentUser.displayName || '');
    setAppPhone(userProfile?.phoneNumber || '');
    setAppEmpId(userProfile?.employeeId || '');
    setAppDepartment(userProfile?.department || 'Operations');

    // Check localStorage cache first
    const cachedStr = localStorage.getItem(`atc_member_${currentUser.uid}`);
    let cachedProfile: MemberProfile | null = null;
    if (cachedStr) {
      try {
        cachedProfile = JSON.parse(cachedStr);
      } catch (e) {
        console.warn("Failed to parse cached member", e);
      }
    }

    const hasMemberCode = cachedProfile?.memberCode?.startsWith('ATC-Member') ||
      userProfile?.memberCode?.startsWith('ATC-Member') ||
      (userProfile as any)?.isMember;

    if (hasMemberCode) {
      setIsMember(true);
      const code = cachedProfile?.memberCode || userProfile?.memberCode || 'ATC-Member #001';
      const name = cachedProfile?.fullName || userProfile?.name || currentUser.displayName || '';
      const phone = cachedProfile?.phoneNumber || userProfile?.phoneNumber || '';
      const empId = cachedProfile?.employeeId || userProfile?.employeeId || '';
      const dept = cachedProfile?.department || userProfile?.department || 'Operations';
      const locations = cachedProfile?.frequentLocations || userProfile?.frequentLocations || [];

      setMemberCode(code);
      setFullName(name);
      setPhoneNumber(phone);
      setEmployeeId(empId);
      setDepartment(dept);
      setFrequentLocations(locations);
      setIsLoadingProfile(false);
      return;
    }

    // Try fetching from Firestore
    if (!isQuotaExceeded) {
      const memberDocRef = doc(db, 'members', currentUser.uid);
      getDoc(memberDocRef).then(snap => {
        if (snap.exists()) {
          const data = snap.data() as MemberProfile;
          if (data.memberCode && data.memberCode.startsWith('ATC-Member')) {
            setIsMember(true);
            setMemberCode(data.memberCode);
            setFullName(data.fullName || currentUser.displayName || '');
            setPhoneNumber(data.phoneNumber || '');
            setEmployeeId(data.employeeId || '');
            setDepartment(data.department || 'Operations');
            setFrequentLocations(data.frequentLocations || []);
            // Cache locally
            localStorage.setItem(`atc_member_${currentUser.uid}`, JSON.stringify(data));
          } else {
            setIsMember(false);
          }
        } else {
          setIsMember(false);
        }
      }).catch(err => {
        console.warn("Could not check member doc in Firestore", err);
        setIsMember(false);
      }).finally(() => {
        setIsLoadingProfile(false);
      });
    } else {
      setIsLoadingProfile(false);
    }
  }, [currentUser, userProfile, isQuotaExceeded]);

  // Generate QR code whenever member data changes
  useEffect(() => {
    if (!memberCode) return;
    const memberUrl = new URL(window.location.origin);
    memberUrl.searchParams.set('tab', 'register');
    memberUrl.searchParams.set('member', memberCode);
    if (fullName) memberUrl.searchParams.set('name', fullName);
    if (phoneNumber) memberUrl.searchParams.set('phone', phoneNumber);

    QRCode.toDataURL(memberUrl.toString(), {
      width: 280,
      margin: 2,
      color: {
        dark: '#1e1b4b',
        light: '#ffffff'
      }
    })
      .then(url => setQrDataUrl(url))
      .catch(err => console.warn('QR Code generation error', err));
  }, [memberCode, fullName, phoneNumber]);

  // Handle application submission
  const handleApplyMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!appFullName.trim()) {
      setApplyError('กรุณากรอกชื่อ-นามสกุล');
      return;
    }
    if (!appPhone.trim()) {
      setApplyError('กรุณากรอกเบอร์โทรศัพท์ติดต่อ');
      return;
    }

    setIsApplying(true);
    setApplyError(null);

    try {
      const created = await applyForMembership({
        uid: currentUser.uid,
        email: currentUser.email || '',
        fullName: appFullName.trim(),
        phoneNumber: appPhone.trim(),
        employeeId: appEmpId.trim(),
        department: appDepartment.trim() || 'Operations',
        initialFrequentLocations: [
          {
            id: `loc-${Date.now()}-1`,
            label: 'จุดประจำ 1: ฐาน HIB Base',
            pickupPoint: pickupPoints[0]?.name || 'หน้า ม.อ. (PSU Gate)',
            destination: 'SLB HIB base',
            tripScope: 'in_city',
            notes: 'เดินทางไปปฏิบัติงาน'
          }
        ]
      });

      setMemberCode(created.memberCode);
      setFullName(created.fullName);
      setPhoneNumber(created.phoneNumber);
      setEmployeeId(created.employeeId || '');
      setDepartment(created.department || 'Operations');
      setFrequentLocations(created.frequentLocations || []);
      setIsMember(true);

      if (onMemberProfileUpdated && userProfile) {
        onMemberProfileUpdated({
          ...userProfile,
          memberCode: created.memberCode,
          name: created.fullName,
          phoneNumber: created.phoneNumber,
          employeeId: created.employeeId,
          department: created.department,
          frequentLocations: created.frequentLocations
        });
      }

      setWelcomeToast(`ยินดีต้อนรับสมาชิกใหม่! รหัสสมาชิกของคุณคือ ${created.memberCode}`);
      setTimeout(() => setWelcomeToast(null), 5000);
    } catch (err: any) {
      console.error("Failed to apply for membership", err);
      setApplyError('ไม่สามารถสมัครสมาชิกได้ในขณะนี้ โปรดลองใหม่อีกครั้ง');
    } finally {
      setIsApplying(false);
    }
  };

  // Save profile edits
  const handleSaveProfile = async () => {
    if (!currentUser) return;
    const profileToSave: MemberProfile = {
      uid: currentUser.uid,
      memberCode,
      fullName,
      phoneNumber,
      employeeId,
      department,
      frequentLocations,
      updatedAt: new Date().toISOString()
    };

    localStorage.setItem(`atc_member_${currentUser.uid}`, JSON.stringify(profileToSave));

    if (!isQuotaExceeded) {
      try {
        await setDoc(doc(db, 'members', currentUser.uid), profileToSave, { merge: true });
        await setDoc(doc(db, 'userProfiles', currentUser.uid), {
          memberCode,
          name: fullName,
          phoneNumber,
          employeeId,
          department,
          frequentLocations
        }, { merge: true });
      } catch (err) {
        console.warn("Could not sync membership to Firestore", err);
      }
    }

    setIsSavedToast(true);
    setTimeout(() => setIsSavedToast(false), 3000);
  };

  // Add new frequent location
  const handleAddFrequentLocation = () => {
    if (!newLabel || !newPickup || !newDest) {
      alert("กรุณากรอกชื่อจุดและเลือกจุดรับ/จุดหมายให้ครบถ้วน");
      return;
    }

    const newLocation: FrequentLocation = {
      id: `loc-${Date.now()}`,
      label: newLabel,
      pickupPoint: newPickup,
      destination: newDest,
      tripScope: newScope,
      notes: newNotes
    };

    const updated = [...frequentLocations, newLocation];
    setFrequentLocations(updated);
    setNewLabel('');
    setNewNotes('');
    setShowAddForm(false);

    if (currentUser) {
      const profileToSave: MemberProfile = {
        uid: currentUser.uid,
        memberCode,
        fullName,
        phoneNumber,
        employeeId,
        department,
        frequentLocations: updated,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(`atc_member_${currentUser.uid}`, JSON.stringify(profileToSave));

      if (!isQuotaExceeded) {
        setDoc(doc(db, 'members', currentUser.uid), { frequentLocations: updated }, { merge: true }).catch(err => {
          console.warn("Error updating frequent locations in Firestore", err);
        });
      }
    }

    setIsSavedToast(true);
    setTimeout(() => setIsSavedToast(false), 3000);
  };

  // Delete frequent location
  const handleDeleteLocation = (id: string) => {
    const updated = frequentLocations.filter(loc => loc.id !== id);
    setFrequentLocations(updated);

    if (currentUser) {
      const profileToSave: MemberProfile = {
        uid: currentUser.uid,
        memberCode,
        fullName,
        phoneNumber,
        employeeId,
        department,
        frequentLocations: updated,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(`atc_member_${currentUser.uid}`, JSON.stringify(profileToSave));

      if (!isQuotaExceeded) {
        setDoc(doc(db, 'members', currentUser.uid), { frequentLocations: updated }, { merge: true }).catch(err => {
          console.warn("Error deleting frequent location in Firestore", err);
        });
      }
    }
  };

  // Copy registration link
  const handleCopyLink = () => {
    const memberUrl = new URL(window.location.origin);
    memberUrl.searchParams.set('tab', 'register');
    if (memberCode) memberUrl.searchParams.set('member', memberCode);
    if (fullName) memberUrl.searchParams.set('name', fullName);
    if (phoneNumber) memberUrl.searchParams.set('phone', phoneNumber);

    navigator.clipboard.writeText(memberUrl.toString());
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  // Download QR code
  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${memberCode || 'ATC-Member'}-qrcode.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // ==========================================
  // CASE 1: USER NOT LOGGED IN (ACCESS GATE)
  // ==========================================
  if (!currentUser) {
    return (
      <div className="w-full max-w-3xl mx-auto py-12 px-4">
        <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-2xl border border-slate-100 text-center space-y-8">
          <div className="w-24 h-24 bg-amber-50 rounded-3xl flex items-center justify-center mx-auto text-amber-600 border border-amber-200 shadow-inner">
            <Lock className="w-12 h-12" />
          </div>

          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black uppercase tracking-wider">
              <CreditCard className="w-3.5 h-3.5" /> ATC Transportation VIP Membership
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              เฉพาะสมาชิกที่เข้าสู่ระบบและสมัครสมาชิกแล้วเท่านั้น
            </h2>
            <p className="text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
              แท็บนี้สงวนสิทธิ์เฉพาะผู้โดยสารที่เป็นสมาชิก ATC Member โดยผู้สมัครคนแรกจะได้รับรหัส <strong>ATC-Member #001</strong> และเรียงลำดับไปเรื่อยๆ เพื่อรับบัตรสมาชิก QR Code และสิทธิ์บันทึกจุดเดินทางประจำ
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-xl mx-auto text-left">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-xs font-black text-indigo-600">01. ลำดับนับจริง</span>
              <p className="text-[11px] text-slate-600 font-medium">เข้าสู่ระบบก่อนได้รหัส ATC-Member #001 เรียงลำดับต่อเนื่อง ไม่สุ่มเลข</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-xs font-black text-indigo-600">02. สแกน QR Code</span>
              <p className="text-[11px] text-slate-600 font-medium">สแกนเปิดฟอร์มจองรถ กรอกชื่อ-เบอร์โทรให้อัตโนมัติใน 1 วินาที</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-xs font-black text-indigo-600">03. จุดประจำ 1-Click</span>
              <p className="text-[11px] text-slate-600 font-medium">กดเลือกจุดรับ-จุดหมายประจำได้ทันที ไม่ต้องพิมพ์ค้นหาทุกครั้ง</p>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            {onSignIn ? (
              <button
                onClick={onSignIn}
                className="w-full sm:w-auto px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-base shadow-xl shadow-indigo-100 flex items-center justify-center gap-3 transition-all hover:scale-105 active:scale-95"
              >
                <LogIn className="w-5 h-5" />
                เข้าสู่ระบบด้วย Google เพื่อเปิดหน้าสมาชิก
              </button>
            ) : (
              <p className="text-xs text-slate-400">โปรดคลิกปุ่ม Sign In ที่มุมบนขวาเพื่อเข้าสู่ระบบ</p>
            )}

            {onNavigateToBooking && (
              <button
                onClick={onNavigateToBooking}
                className="w-full sm:w-auto px-6 py-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold text-sm transition-all"
              >
                กลับไปหน้าลงทะเบียนทั่วไป (เลือกพิกัดเอง)
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================
  // CASE 2: LOGGED IN BUT NOT YET APPLIED FOR MEMBERSHIP
  // ==========================================================
  if (!isMember && !isLoadingProfile) {
    return (
      <div className="w-full max-w-3xl mx-auto py-10 px-4">
        <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-2xl border border-slate-100 space-y-8">
          <div className="text-center space-y-3">
            <div className="w-20 h-20 bg-indigo-50 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto border border-indigo-100 shadow-sm">
              <CreditCard className="w-10 h-10" />
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-black">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> เข้าสู่ระบบสำเร็จแล้ว • พร้อมสมัครสมาชิก
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              สมัครสมาชิก ATC Transportation Member
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              กรอกข้อมูลเพื่อเปิดใช้งานบัตรสมาชิกดิจิทัล ผู้ที่สมัครก่อนจะได้รับรหัสเรียงลำดับ เช่น <strong>ATC-Member #001</strong> และท่านถัดไปจะเป็น <strong>ATC-Member #002</strong>
            </p>
          </div>

          {applyError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-3 text-red-700 text-xs font-bold">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{applyError}</span>
            </div>
          )}

          <form onSubmit={handleApplyMembership} className="space-y-6 max-w-lg mx-auto">
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-600 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-indigo-600" /> ชื่อ-นามสกุล (Full Name) *
              </label>
              <input
                type="text"
                required
                value={appFullName}
                onChange={(e) => setAppFullName(e.target.value)}
                placeholder="เช่น สมชาย ใจดี (Somchai Jaidee)"
                className="w-full px-5 py-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-slate-600 uppercase tracking-wider flex items-center gap-2">
                <Phone className="w-4 h-4 text-indigo-600" /> เบอร์โทรศัพท์ติดต่อ (Phone Number) *
              </label>
              <input
                type="tel"
                required
                value={appPhone}
                onChange={(e) => setAppPhone(e.target.value)}
                placeholder="เช่น 081-234-5678"
                className="w-full px-5 py-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-600 uppercase tracking-wider flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-indigo-600" /> รหัสพนักงาน (Staff ID)
                </label>
                <input
                  type="text"
                  value={appEmpId}
                  onChange={(e) => setAppEmpId(e.target.value)}
                  placeholder="เช่น SLB-1082"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-xs"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-600 uppercase tracking-wider flex items-center gap-2">
                  <Building className="w-4 h-4 text-indigo-600" /> แผนก / สังกัด
                </label>
                <input
                  type="text"
                  value={appDepartment}
                  onChange={(e) => setAppDepartment(e.target.value)}
                  placeholder="เช่น Operations, Logistics"
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-xs"
                />
              </div>
            </div>

            <div className="p-4 bg-indigo-50/80 rounded-2xl border border-indigo-200/80 text-xs text-indigo-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-600" /> สิทธิประโยชน์สมาชิกที่จะได้รับทันที:
              </p>
              <ul className="list-disc list-inside text-indigo-800 text-[11px] space-y-0.5 pl-1">
                <li>รับรหัสสมาชิกลำดับถาวร (เช่น ATC-Member #001)</li>
                <li>บัตรสมาชิกดิจิทัลพร้อม QR Code สแกนกรอกข้อมูลอัตโนมัติ</li>
                <li>เปิดใช้งานปุ่มลัดจองจุดเดินทางประจำ 1-Click ทันที</li>
              </ul>
            </div>

            <button
              type="submit"
              disabled={isApplying}
              className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-base shadow-xl shadow-indigo-100 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {isApplying ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> กำลังสร้างรหัสสมาชิก...
                </>
              ) : (
                <>
                  <CheckCircle className="w-5 h-5" /> ยืนยันการสมัครสมาชิก (Activate Membership)
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================================
  // CASE 3: ACTIVE ATC MEMBER (FULL MEMBERSHIP PAGE)
  // ==========================================================
  return (
    <div className="w-full max-w-5xl mx-auto py-8 space-y-8">
      {/* Welcome / Success Toast */}
      {welcomeToast && (
        <div className="p-4 bg-emerald-600 text-white rounded-2xl shadow-xl flex items-center justify-between gap-3 animate-bounce">
          <div className="flex items-center gap-3">
            <CheckCircle className="w-6 h-6 shrink-0" />
            <span className="font-black text-sm">{welcomeToast}</span>
          </div>
          <button onClick={() => setWelcomeToast(null)} className="text-emerald-100 hover:text-white text-xs font-bold">
            ปิด
          </button>
        </div>
      )}

      {isSavedToast && (
        <div className="p-4 bg-indigo-600 text-white rounded-2xl shadow-xl flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="font-bold text-sm">บันทึกข้อมูลสมาชิกและจุดเดินทางประจำเรียบร้อยแล้ว</span>
        </div>
      )}

      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black uppercase tracking-wider mb-2">
            <CreditCard className="w-3.5 h-3.5" /> ATC Transportation VIP Member Card
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            บัตรสมาชิก & จุดเดินทางประจำ
            <span className="text-xs px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg border border-amber-200 font-mono font-black">
              {memberCode}
            </span>
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            สแกน QR Code หรือกดปุ่ม 1-Click เส้นทางประจำเพื่อจองรถได้ทันทีโดยไม่ต้องกรอกข้อมูลใหม่
          </p>
        </div>

        {onNavigateToBooking && (
          <button
            onClick={onNavigateToBooking}
            className="self-start md:self-auto px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-xs shadow-lg shadow-indigo-100 flex items-center gap-2 transition-all hover:scale-105 active:scale-95"
          >
            <Calendar className="w-4 h-4" /> ไปหน้าจองรถ (Book Transport)
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Digital Member Card & QR Code */}
        <div className="lg:col-span-5 space-y-6">
          {/* Digital VIP Membership Card */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-950 p-6 sm:p-8 text-white shadow-2xl border border-indigo-700/50">
            {/* Background metallic glow */}
            <div className="absolute -right-16 -top-16 w-56 h-56 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -left-16 -bottom-16 w-56 h-56 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-6">
              {/* Card Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
                    <Sparkles className="w-5 h-5 text-amber-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black tracking-widest uppercase text-white">ATC TRANSPORTATION</h3>
                    <p className="text-[10px] text-indigo-200 tracking-wider">OFFICIAL VIP MEMBER CARD</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-amber-400 text-indigo-950 text-[10px] font-black uppercase tracking-wider shadow-sm">
                  ACTIVE
                </span>
              </div>

              {/* Member Code Badge */}
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-widest text-indigo-300 font-bold">MEMBER ID (รหัสสมาชิก)</p>
                <p className="text-2xl sm:text-3xl font-mono font-black tracking-wider text-amber-300 drop-shadow-sm">
                  {memberCode}
                </p>
              </div>

              {/* Passenger Info Grid */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
                <div className="space-y-0.5">
                  <p className="text-[10px] text-indigo-300 uppercase tracking-wider">Passenger Name</p>
                  <p className="text-xs font-black text-white truncate">{fullName || 'ผู้โดยสารสมาชิก'}</p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[10px] text-indigo-300 uppercase tracking-wider">Contact Phone</p>
                  <p className="text-xs font-mono font-bold text-white">{phoneNumber || '-'}</p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[10px] text-indigo-300 uppercase tracking-wider">Staff ID</p>
                  <p className="text-xs font-mono font-bold text-white">{employeeId || '-'}</p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[10px] text-indigo-300 uppercase tracking-wider">Department</p>
                  <p className="text-xs font-bold text-white truncate">{department || 'Operations'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* QR Code Container */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-100 text-center space-y-5">
            <div className="space-y-1">
              <h4 className="text-base font-black text-slate-900 flex items-center justify-center gap-2">
                <QrCode className="w-5 h-5 text-indigo-600" /> QR Code ประจำตัวของคุณ
              </h4>
              <p className="text-xs text-slate-500">
                สแกนด้วยกล้องมือถือเพื่อเปิดหน้าจองรถพร้อมกรอกข้อมูลสมาชิกให้อัตโนมัติ
              </p>
            </div>

            {/* QR Code Display */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 inline-block shadow-inner">
              {qrDataUrl ? (
                <img 
                  src={qrDataUrl} 
                  alt={`QR Code for ${memberCode}`}
                  className="w-52 h-52 sm:w-60 sm:h-60 mx-auto object-contain rounded-xl"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
            </div>

            {/* QR Actions */}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleDownloadQr}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-4 h-4" /> บันทึกภาพ QR
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                {isCopied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {isCopied ? 'คัดลอกลิงก์แล้ว!' : 'คัดลอกลิงก์ส่วนตัว'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Profile Form & Frequent Locations */}
        <div className="lg:col-span-7 space-y-6">
          {/* Member Personal Information Form */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-100 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <User className="w-5 h-5 text-indigo-600" /> ข้อมูลสมาชิกประจำตัว (Personnel Info)
              </h3>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-100 flex items-center gap-1.5 transition-all"
              >
                <Save className="w-3.5 h-3.5" /> บันทึกข้อมูล
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500">ชื่อ-นามสกุล (Full Name)</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold"
                  placeholder="เช่น สมชาย ใจดี"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500">เบอร์โทรศัพท์ (Phone Number)</label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold font-mono"
                  placeholder="เช่น 081-234-5678"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500">รหัสพนักงาน (Staff ID)</label>
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold font-mono"
                  placeholder="เช่น SLB-1082"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500">แผนก / สังกัด (Department)</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold"
                  placeholder="เช่น Operations, Logistics"
                />
              </div>
            </div>
          </div>

          {/* Frequent Locations Management */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-100 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-indigo-600" /> จุดเดินทางประจำ (Frequent Locations)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  บันทึกเส้นทางที่คุณเดินทางบ่อย ไม่ต้องเลือกหรือพิมพ์ใหม่อีกต่อไป
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-black flex items-center gap-1.5 self-start sm:self-auto transition-colors"
              >
                <Plus className="w-4 h-4" /> {showAddForm ? 'ปิดแบบฟอร์ม' : 'เพิ่มจุดเดินทางประจำ'}
              </button>
            </div>

            {/* Add New Frequent Location Form */}
            {showAddForm && (
              <div className="p-5 bg-indigo-50/60 rounded-2xl border border-indigo-200/80 space-y-4 animate-in fade-in duration-200">
                <h4 className="text-xs font-black uppercase text-indigo-950 tracking-wider flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-indigo-600" /> เพิ่มจุดเดินทางประจำใหม่
                </h4>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600">ตั้งชื่อจุดประจำ (Label / Shortcut Name)</label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="เช่น บ้านไปทำงานกะเช้า, ฐาน HIB ไปสนามบิน..."
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600">จุดรับ (Pickup Point)</label>
                    <select
                      value={newPickup}
                      onChange={(e) => setNewPickup(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold"
                    >
                      <option value="">เลือกจุดรับ...</option>
                      {pickupPoints.map(point => (
                        <option key={point.id} value={point.name}>{point.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600">จุดหมาย (Destination)</label>
                    <select
                      value={newDest}
                      onChange={(e) => setNewDest(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-bold"
                    >
                      {(destinations.length > 0 ? destinations : DESTINATIONS).map(dest => (
                        <option key={dest.name} value={dest.name}>{dest.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={handleAddFrequentLocation}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> บันทึกจุดเดินทางนี้
                  </button>
                </div>
              </div>
            )}

            {/* List of Frequent Locations */}
            <div className="space-y-3.5">
              {frequentLocations.length === 0 ? (
                <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                  <MapPin className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-500">ยังไม่มีจุดเดินทางประจำที่บันทึกไว้</p>
                  <button
                    onClick={() => setShowAddForm(true)}
                    className="text-xs font-black text-indigo-600 hover:underline"
                  >
                    + เพิ่มสถานที่ที่คุณเดินทางบ่อยแห่งแรก
                  </button>
                </div>
              ) : (
                frequentLocations.map((loc, idx) => (
                  <div
                    key={loc.id || idx}
                    className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 bg-white hover:border-indigo-300 hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-black flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{loc.label}</h4>
                        {loc.tripScope === 'outside_city' ? (
                          <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md border border-amber-200">
                            นอกเมือง (24h)
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md border border-indigo-100">
                            ในเมือง
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs font-medium text-slate-600 flex-wrap pl-8 sm:pl-0">
                        <span className="text-slate-700 font-bold flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-indigo-500" /> {loc.pickupPoint}
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span className="text-indigo-900 font-bold flex items-center gap-1">
                          <Navigation className="w-3.5 h-3.5 text-red-500" /> {loc.destination}
                        </span>
                      </div>

                      {loc.notes && (
                        <p className="text-[11px] text-slate-400 italic pl-8 sm:pl-0">
                          หมายเหตุ: {loc.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {onSelectFrequentRoute && (
                        <button
                          onClick={() => onSelectFrequentRoute(loc)}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-100 flex items-center gap-1.5 transition-all hover:scale-105 active:scale-95"
                          title="จองเส้นทางนี้ทันที"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" /> จองจุดนี้ทันที
                        </button>
                      )}

                      <button
                        onClick={() => handleDeleteLocation(loc.id)}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                        title="ลบจุดนี้"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Usage Tip */}
            <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="text-xs text-indigo-900 space-y-1">
                <p className="font-bold">สิทธิพิเศษสำหรับสมาชิก ATC Member:</p>
                <p className="text-indigo-700 leading-relaxed font-medium">
                  เมื่อคุณกด <strong>"จองจุดนี้ทันที"</strong> หรือสแกน <strong>QR Code</strong> ประจำตัว ระบบจะกรอกชื่อผู้โดยสาร เบอร์โทร จุดรับ และจุดหมายปลายทางให้คุณโดยอัตโนมัติในทันที ไม่ต้องพิมพ์หรือค้นหาข้อมูลใหม่อีกต่อไป
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
