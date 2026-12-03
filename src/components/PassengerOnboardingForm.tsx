import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowRight,
  CalendarCheck,
  Car,
  CheckCircle2,
  Edit2,
  Globe,
  Loader2,
  LogIn,
  Plane,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { db } from '../firebase';
import { PassengerProfile, UserProfile } from '../types';
import { applyForMembership } from '../lib/membershipManager';
import { cn, handleFirestoreError, OperationType } from '../lib/utils';
import passengerVipArrivalPhoto from '../assets/images/passenger_vip_arrival_1796113439183.jpg';

interface PassengerOnboardingFormProps {
  currentUser: any;
  userProfile: UserProfile | null;
  onSignIn: () => void;
  onProceedToBooking: () => void;
  onMemberUpdated?: (updated: UserProfile) => void;
  isQuotaExceeded?: boolean;
}

const SPECIAL_ASSISTANCE_OPTIONS = [
  'ต้องการคาร์ซีทสำหรับเด็ก (Child Safety Seat)',
  'บริการผู้โดยสารวีลแชร์ (Wheelchair Assistance)',
  'สัมภาระขนาดใหญ่ / ถุงกอล์ฟ (Oversized / Golf Bag)',
  'บริการถือป้ายต้อนรับสนามบิน (VIP Airport Meet & Greet)',
  'ต้องการใบเสร็จรับเงิน / ใบกำกับภาษีบริษัท',
];

const AIRPORT_HUB_OPTIONS = [
  'HDY · ท่าอากาศยานหาดใหญ่ (Hat Yai International)',
  'BKK · ท่าอากาศยานสุวรรณภูมิ (Suvarnabhumi)',
  'DMK · ท่าอากาศยานดอนเมือง (Don Mueang)',
  'HKT · ท่าอากาศยานภูเก็ต (Phuket International)',
  'CNX · ท่าอากาศยานเชียงใหม่ (Chiang Mai International)',
  'KBV · ท่าอากาศยานกระบี่ (Krabi International)',
  'Corporate / City Pickup Only',
];

function maskDocumentNumber(docNum: string): string {
  const clean = docNum.trim();
  if (clean.length <= 4) return clean;
  return `${'*'.repeat(Math.max(2, clean.length - 4))}${clean.slice(-4)}`;
}

export default function PassengerOnboardingForm({
  currentUser,
  userProfile,
  onSignIn,
  onProceedToBooking,
  onMemberUpdated,
  isQuotaExceeded,
}: PassengerOnboardingFormProps) {
  const [imgError, setImgError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(true);
  const [savedProfile, setSavedProfile] = useState<PassengerProfile | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // International Airline-Style Passenger Form State
  const [title, setTitle] = useState<'Mr.' | 'Mrs.' | 'Ms.' | 'Dr.'>('Mr.');
  const [firstNameEn, setFirstNameEn] = useState('');
  const [middleNameEn, setMiddleNameEn] = useState('');
  const [lastNameEn, setLastNameEn] = useState('');
  const [thaiFullName, setThaiFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Prefer not to say'>('Male');
  const [nationality, setNationality] = useState('Thai');

  const [documentType, setDocumentType] = useState<'Passport' | 'National ID'>('Passport');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuingCountry, setIssuingCountry] = useState('Thailand');
  const [documentExpiryDate, setDocumentExpiryDate] = useState('');

  const [phoneNumber, setPhoneNumber] = useState('');
  const [alternateContact, setAlternateContact] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactRelation, setEmergencyContactRelation] = useState('Family / Spouse');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');

  const [preferredVehicleClass, setPreferredVehicleClass] = useState<
    'Executive Sedan' | 'VIP Cabin Van' | 'Multi-Drop Charter'
  >('VIP Cabin Van');
  const [frequentAirport, setFrequentAirport] = useState(AIRPORT_HUB_OPTIONS[0]);
  const [organizationName, setOrganizationName] = useState('');
  const [specialAssistance, setSpecialAssistance] = useState<string[]>([]);
  const [travelNotes, setTravelNotes] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setSavedProfile(null);
      setIsEditing(true);
      return;
    }

    setThaiFullName((prev) => prev || userProfile?.name || currentUser.displayName || '');
    setPhoneNumber((prev) => prev || userProfile?.phoneNumber || '');

    let cancelled = false;
    const loadProfile = async () => {
      setIsLoading(true);
      try {
        const snap = await getDoc(doc(db, 'passengerProfiles', currentUser.uid));
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as PassengerProfile;
          setSavedProfile(data);
          setTitle(data.title || 'Mr.');
          setFirstNameEn(data.firstNameEn || '');
          setMiddleNameEn(data.middleNameEn || '');
          setLastNameEn(data.lastNameEn || '');
          setThaiFullName(data.thaiFullName || '');
          setDateOfBirth(data.dateOfBirth || '');
          setGender(data.gender || 'Male');
          setNationality(data.nationality || 'Thai');
          setDocumentType(data.documentType || 'Passport');
          setDocumentNumber(data.documentNumber || '');
          setIssuingCountry(data.issuingCountry || 'Thailand');
          setDocumentExpiryDate(data.documentExpiryDate || '');
          setPhoneNumber(data.phoneNumber || '');
          setAlternateContact(data.alternateContact || '');
          setEmergencyContactName(data.emergencyContactName || '');
          setEmergencyContactRelation(data.emergencyContactRelation || 'Family / Spouse');
          setEmergencyContactPhone(data.emergencyContactPhone || '');
          setPreferredVehicleClass(data.preferredVehicleClass || 'VIP Cabin Van');
          setFrequentAirport(data.frequentAirport || AIRPORT_HUB_OPTIONS[0]);
          setOrganizationName(data.organizationName || '');
          setSpecialAssistance(data.specialAssistance || []);
          setTravelNotes(data.travelNotes || '');
          setConsentAccepted(Boolean(data.consentAccepted));
          setIsEditing(false);
        }
      } catch (err) {
        console.warn('Could not load passenger profile:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [currentUser, userProfile]);

  const toggleAssistance = (item: string) => {
    setSpecialAssistance((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaveNotice(null);

    if (!currentUser) {
      onSignIn();
      return;
    }
    if (isQuotaExceeded) {
      setFormError('โควต้าการบันทึกข้อมูลของระบบเต็มสำหรับวันนี้ กรุณาลองใหม่วันพรุ่งนี้');
      return;
    }

    if (!firstNameEn.trim() || !lastNameEn.trim() || !thaiFullName.trim()) {
      setFormError('กรุณากรอกชื่อ-นามสกุลทั้งภาษาอังกฤษ (ตาม Passport/ID) และภาษาไทยให้ครบถ้วน');
      return;
    }
    if (!dateOfBirth || !documentNumber.trim() || !documentExpiryDate) {
      setFormError('กรุณากรอกวันเกิด หมายเลขหนังสือเดินทาง/บัตรประชาชน และวันหมดอายุเอกสาร');
      return;
    }
    const todayIso = new Date().toISOString().split('T')[0];
    if (documentExpiryDate < todayIso) {
      setFormError('เอกสารยืนยันตัวตนหมดอายุแล้ว กรุณาตรวจสอบวันหมดอายุใหม่อีกครั้ง');
      return;
    }
    if (!phoneNumber.trim() || phoneNumber.trim().length < 8) {
      setFormError('กรุณากรอกเบอร์โทรศัพท์ติดต่อที่ถูกต้อง');
      return;
    }
    if (!emergencyContactName.trim() || !emergencyContactPhone.trim()) {
      setFormError('กรุณากรอกชื่อและเบอร์โทรผู้ติดต่อฉุกเฉิน');
      return;
    }
    if (!consentAccepted) {
      setFormError('กรุณายืนยันความถูกต้องของข้อมูลส่วนบุคคลและนโยบายความปลอดภัยก่อนลงทะเบียน');
      return;
    }

    setIsSaving(true);
    try {
      const memberRecord = await applyForMembership({
        uid: currentUser.uid,
        email: currentUser.email || '',
        fullName: thaiFullName.trim(),
        phoneNumber: phoneNumber.trim(),
        employeeId: organizationName.trim() ? organizationName.trim().slice(0, 32) : '',
        department: 'Passenger Service',
      });

      const payload: PassengerProfile = {
        uid: currentUser.uid,
        email: currentUser.email || '',
        title,
        firstNameEn: firstNameEn.trim().toUpperCase(),
        ...(middleNameEn.trim() ? { middleNameEn: middleNameEn.trim().toUpperCase() } : {}),
        lastNameEn: lastNameEn.trim().toUpperCase(),
        thaiFullName: thaiFullName.trim(),
        dateOfBirth,
        gender,
        nationality: nationality.trim(),
        documentType,
        documentNumber: documentNumber.trim().toUpperCase(),
        issuingCountry: issuingCountry.trim() || 'Thailand',
        documentExpiryDate,
        phoneNumber: phoneNumber.trim(),
        ...(alternateContact.trim() ? { alternateContact: alternateContact.trim() } : {}),
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactRelation: emergencyContactRelation.trim() || 'Family',
        emergencyContactPhone: emergencyContactPhone.trim(),
        preferredVehicleClass,
        frequentAirport,
        ...(organizationName.trim() ? { organizationName: organizationName.trim() } : {}),
        specialAssistance,
        ...(travelNotes.trim() ? { travelNotes: travelNotes.trim() } : {}),
        memberCode: memberRecord.memberCode,
        consentAccepted: true,
        createdAt: savedProfile?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'passengerProfiles', currentUser.uid), payload, { merge: true });

      setSavedProfile(payload);
      setIsEditing(false);
      setSaveNotice(`ลงทะเบียนผู้โดยสารสำเร็จ · รหัสสมาชิก ${memberRecord.memberCode}`);

      if (onMemberUpdated && userProfile) {
        onMemberUpdated({
          ...userProfile,
          memberCode: memberRecord.memberCode,
          name: thaiFullName.trim(),
          phoneNumber: phoneNumber.trim(),
        });
      }
    } catch (err) {
      console.error('Failed to save passenger profile:', err);
      setFormError('ไม่สามารถบันทึกข้อมูลลงทะเบียนผู้โดยสารได้ กรุณาลองใหม่อีกครั้ง');
      try {
        handleFirestoreError(err, OperationType.WRITE, `passengerProfiles/${currentUser.uid}`);
      } catch {
        // handled by formError UI
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Service Briefing Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[220px] bg-slate-900">
            {!imgError ? (
              <img
                src={passengerVipArrivalPhoto}
                alt="ATC Transportation VIP Airport Chauffeur Service"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 to-indigo-950 flex items-center justify-center">
                <Plane className="w-12 h-12 text-indigo-300" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white space-y-1">
              <p className="text-xs font-semibold text-amber-300">
                Passenger Onboarding · International Travel Standard
              </p>
              <p className="text-base font-bold leading-snug">
                ลงทะเบียนโปรไฟล์ผู้โดยสารครั้งเดียว ใช้จองตั๋วได้รวดเร็วเหมือนสายการบิน
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span className="font-bold text-indigo-700">บริการสำหรับผู้โดยสาร ATC Transportation</span>
                <span aria-hidden="true">·</span>
                <span>รับ-ส่งสนามบิน</span>
                <span aria-hidden="true">·</span>
                <span>เดินทางธุรกิจ</span>
                <span aria-hidden="true">·</span>
                <span>ท่องเที่ยวทั่วไทย</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight text-balance">
                ข้อมูลส่วนบุคคลสำหรับจองตั๋วเดินทาง (มาตรฐานการบินระหว่างประเทศ)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                กรอกข้อมูลผู้โดยสารตามหนังสือเดินทางหรือบัตรประชาชน ข้อมูลติดต่อฉุกเฉิน และความต้องการพิเศษล่วงหน้า เพื่อให้ทีม <strong>ATC Transportation</strong> จัดสรรรถพรีเมี่ยม ป้ายต้อนรับสนามบิน และการประกันภัยการเดินทางได้อย่างแม่นยำและปลอดภัยสูงสุด
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-xs">
              <div className="space-y-1">
                <p className="font-bold text-slate-900">01. ยืนยันตัวตน &amp; ประกันภัย</p>
                <p className="text-slate-600">ใช้ข้อมูลตรงเอกสารเดินทางเพื่อคุ้มครองสิทธิ์ผู้โดยสารทุกเที่ยววิ่ง</p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-slate-900">02. จองตั๋วอัตโนมัติรวดเร็ว</p>
                <p className="text-slate-600">ดึงชื่อ เบอร์โทร และประเภทรถที่ชอบไปใช้หน้าจองตั๋วทันที</p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-slate-900">03. รหัสสมาชิกดิจิทัล</p>
                <p className="text-slate-600">รับรหัส ATC-Member เพื่อติดตามตั๋ว แผนที่ GPS และเสนอราคา</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Auth Gate Notice if not signed in */}
      {!currentUser && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-amber-950">
              กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนบันทึกข้อมูลลงทะเบียนผู้โดยสาร
            </p>
            <p className="text-xs text-amber-800">
              ข้อมูลหนังสือเดินทางและเบอร์ติดต่อฉุกเฉินของคุณจะถูกจัดเก็บแบบส่วนตัวเฉพาะเจ้าของบัญชีและผู้ดูแลระบบเท่านั้น
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>เข้าสู่ระบบด้วย Google</span>
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
          <p className="text-sm font-medium text-slate-600">กำลังโหลดข้อมูลโปรไฟล์ผู้โดยสาร...</p>
        </div>
      ) : savedProfile && !isEditing ? (
        /* Registered Digital Passenger Boarding Profile View */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300 font-semibold">
                <UserCheck className="w-4 h-4" />
                <span>ลงทะเบียนผู้โดยสารสำเร็จ</span>
                {savedProfile.memberCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-white">{savedProfile.memberCode}</span>
                  </>
                )}
              </div>
              <h4 className="text-xl sm:text-2xl font-black tracking-tight">
                {savedProfile.title} {savedProfile.firstNameEn}{' '}
                {savedProfile.middleNameEn ? `${savedProfile.middleNameEn} ` : ''}
                {savedProfile.lastNameEn}
              </h4>
              <p className="text-sm text-slate-300">{savedProfile.thaiFullName}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>แก้ไขข้อมูลผู้โดยสาร</span>
              </button>
              <button
                type="button"
                onClick={onProceedToBooking}
                className="px-5 py-2.5 bg-indigo-500 hover:bg-indigo-400 text-white rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <CalendarCheck className="w-4 h-4" />
                <span>ไปจองตั๋วเดินทางทันที</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {saveNotice && (
            <div className="px-6 py-3 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-500">เอกสารเดินทางระหว่างประเทศ</p>
              <div className="space-y-1.5">
                <p className="text-slate-600 text-xs">
                  ประเภทเอกสาร: <strong className="text-slate-900">{savedProfile.documentType}</strong>
                </p>
                <p className="text-slate-600 text-xs font-mono tabular-nums">
                  หมายเลข: <strong className="text-slate-900">{maskDocumentNumber(savedProfile.documentNumber)}</strong>
                </p>
                <p className="text-slate-600 text-xs">
                  สัญชาติ / ผู้ออก: <strong className="text-slate-900">{savedProfile.nationality} ({savedProfile.issuingCountry})</strong>
                </p>
                <p className="text-slate-600 text-xs font-mono tabular-nums">
                  วันเกิด: <strong className="text-slate-900">{savedProfile.dateOfBirth}</strong> · หมดอายุ:{' '}
                  <strong className="text-slate-900">{savedProfile.documentExpiryDate}</strong>
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-500">ข้อมูลติดต่อ &amp; ฉุกเฉิน</p>
              <div className="space-y-1.5">
                <p className="text-slate-600 text-xs">
                  โทรศัพท์: <strong className="text-slate-900 font-mono tabular-nums">{savedProfile.phoneNumber}</strong>
                </p>
                <p className="text-slate-600 text-xs">
                  อีเมล: <strong className="text-slate-900">{savedProfile.email}</strong>
                </p>
                {savedProfile.alternateContact && (
                  <p className="text-slate-600 text-xs">
                    LINE / WhatsApp: <strong className="text-slate-900">{savedProfile.alternateContact}</strong>
                  </p>
                )}
                <p className="text-slate-600 text-xs">
                  ผู้ติดต่อฉุกเฉิน:{' '}
                  <strong className="text-slate-900">
                    {savedProfile.emergencyContactName} ({savedProfile.emergencyContactRelation}) · {savedProfile.emergencyContactPhone}
                  </strong>
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-500">การตั้งค่าการเดินทางที่ต้องการ</p>
              <div className="space-y-1.5">
                <p className="text-slate-600 text-xs">
                  ประเภทรถหลัก: <strong className="text-indigo-700">{savedProfile.preferredVehicleClass}</strong>
                </p>
                <p className="text-slate-600 text-xs">
                  สนามบิน / ศูนย์บริการประจำ: <strong className="text-slate-900">{savedProfile.frequentAirport}</strong>
                </p>
                {savedProfile.organizationName && (
                  <p className="text-slate-600 text-xs">
                    องค์กร / บริษัท: <strong className="text-slate-900">{savedProfile.organizationName}</strong>
                  </p>
                )}
                {savedProfile.specialAssistance && savedProfile.specialAssistance.length > 0 && (
                  <p className="text-slate-600 text-xs">
                    คำขอพิเศษ: <strong className="text-slate-900">{savedProfile.specialAssistance.join(' · ')}</strong>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* International Airline-Style Passenger Registration Form */
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-8"
        >
          {formError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {formError}
            </div>
          )}

          {/* Section 01: Identity as Shown on Passport */}
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-base sm:text-lg font-black text-slate-900">
                  01. ข้อมูลผู้โดยสารตามเอกสารเดินทาง (Passenger Details — As on Passport / ID)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  กรุณากรอกชื่อภาษาอังกฤษให้ตรงกับหนังสือเดินทางหรือบัตรประชาชนเพื่อความถูกต้องในการออกตั๋วและประกันภัย
                </p>
              </div>
              <Globe className="w-5 h-5 text-indigo-600 shrink-0 hidden sm:block" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">คำนำหน้า (Title) *</label>
                <select
                  value={title}
                  onChange={(e) => setTitle(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="Mr.">Mr.</option>
                  <option value="Mrs.">Mrs.</option>
                  <option value="Ms.">Ms.</option>
                  <option value="Dr.">Dr.</option>
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ชื่อจริงภาษาอังกฤษ (First / Given Name) *</label>
                <input
                  type="text"
                  required
                  value={firstNameEn}
                  onChange={(e) => setFirstNameEn(e.target.value)}
                  placeholder="e.g. SOMCHAI"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold uppercase text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ชื่อกลาง (Middle)</label>
                <input
                  type="text"
                  value={middleNameEn}
                  onChange={(e) => setMiddleNameEn(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold uppercase text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">นามสกุลภาษาอังกฤษ (Last / Surname) *</label>
                <input
                  type="text"
                  required
                  value={lastNameEn}
                  onChange={(e) => setLastNameEn(e.target.value)}
                  placeholder="e.g. JAIDEE"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold uppercase text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ชื่อ-นามสกุล ภาษาไทย (สำหรับป้ายรับ/ตั๋วในประเทศ) *</label>
                <input
                  type="text"
                  required
                  value={thaiFullName}
                  onChange={(e) => setThaiFullName(e.target.value)}
                  placeholder="เช่น นายสมชาย ใจดี"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">วันเดือนปีเกิด (Date of Birth) *</label>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  max={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">เพศ (Gender)</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="Male">ชาย (Male)</option>
                  <option value="Female">หญิง (Female)</option>
                  <option value="Prefer not to say">ไม่ระบุ</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">สัญชาติ (Nationality) *</label>
                <input
                  type="text"
                  required
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  placeholder="Thai / Other"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 02: Travel Document */}
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h4 className="text-base sm:text-lg font-black text-slate-900">
                02. ข้อมูลเอกสารยืนยันตัวตน (Passport / National ID Information)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ประเภทเอกสาร (Document Type) *</label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="Passport">หนังสือเดินทาง (Passport)</option>
                  <option value="National ID">บัตรประชาชน (National ID)</option>
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  {documentType === 'Passport' ? 'หมายเลขหนังสือเดินทาง (Passport No.) *' : 'เลขบัตรประจำตัวประชาชน (ID No.) *'}
                </label>
                <input
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder={documentType === 'Passport' ? 'e.g. AA1234567' : '1-XXXX-XXXXX-XX-X'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold uppercase text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ประเทศผู้ออกเอกสาร (Issuing Country) *</label>
                <input
                  type="text"
                  required
                  value={issuingCountry}
                  onChange={(e) => setIssuingCountry(e.target.value)}
                  placeholder="Thailand"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">วันหมดอายุ (Expiry) *</label>
                <input
                  type="date"
                  required
                  value={documentExpiryDate}
                  onChange={(e) => setDocumentExpiryDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 03: Contact & Emergency Details */}
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h4 className="text-base sm:text-lg font-black text-slate-900">
                03. ข้อมูลติดต่อและผู้ติดต่อกรณีฉุกเฉิน (Contact &amp; Emergency Details)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">เบอร์โทรศัพท์มือถือ (Mobile Phone) *</label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0812345678 / +66..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">อีเมลติดต่อ (Email)</label>
                <input
                  type="email"
                  readOnly={Boolean(currentUser?.email)}
                  value={currentUser?.email || ''}
                  placeholder="ลงชื่อเข้าใช้ด้วย Google เพื่อเชื่อมอีเมล"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-600 outline-none"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">LINE ID / WhatsApp (ถ้ามี)</label>
                <input
                  type="text"
                  value={alternateContact}
                  onChange={(e) => setAlternateContact(e.target.value)}
                  placeholder="@lineid หรือเบอร์ WhatsApp"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ชื่อผู้ติดต่อฉุกเฉิน (Emergency Contact Name) *</label>
                <input
                  type="text"
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="ชื่อ-นามสกุล ญาติหรือผู้ประสานงาน"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ความสัมพันธ์ (Relationship)</label>
                <input
                  type="text"
                  value={emergencyContactRelation}
                  onChange={(e) => setEmergencyContactRelation(e.target.value)}
                  placeholder="Spouse / Parent / Colleague"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">เบอร์โทรผู้ติดต่อฉุกเฉิน (Emergency Phone) *</label>
                <input
                  type="tel"
                  required
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="08X-XXX-XXXX"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 04: Flight / Mobility Service Preferences */}
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-base sm:text-lg font-black text-slate-900">
                04. ความต้องการด้านบริการรถรับ-ส่งและคำขอพิเศษ (Service &amp; Special Assistance)
              </h4>
              <Car className="w-5 h-5 text-indigo-600 shrink-0 hidden sm:block" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ระดับรถที่ต้องการใช้งานประจำ</label>
                <select
                  value={preferredVehicleClass}
                  onChange={(e) => setPreferredVehicleClass(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="Executive Sedan">Executive Sedan (1–3 ท่าน)</option>
                  <option value="VIP Cabin Van">VIP Cabin Van (4–10 ท่าน)</option>
                  <option value="Multi-Drop Charter">Multi-Drop Charter (11–32 ท่าน)</option>
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">สนามบิน / ศูนย์รับ-ส่งที่ใช้บ่อย</label>
                <select
                  value={frequentAirport}
                  onChange={(e) => setFrequentAirport(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  {AIRPORT_HUB_OPTIONS.map((hub) => (
                    <option key={hub} value={hub}>
                      {hub}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">บริษัท / หน่วยงาน / รหัสพนักงาน (ถ้ามี)</label>
                <input
                  type="text"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="เช่น SLB / Corporate Account"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">ความช่วยเหลือและอุปกรณ์พิเศษ (Special Requests)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {SPECIAL_ASSISTANCE_OPTIONS.map((item) => {
                  const checked = specialAssistance.includes(item);
                  return (
                    <label
                      key={item}
                      className={cn(
                        'flex items-start gap-2.5 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors',
                        checked
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                          : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAssistance(item)}
                        className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">หมายเหตุเพิ่มเติมสำหรับการเดินทาง (Travel Preferences)</label>
              <textarea
                rows={2}
                value={travelNotes}
                onChange={(e) => setTravelNotes(e.target.value)}
                placeholder="เช่น อุณหภูมิแอร์ที่ชอบ จุดนัดพบประจำ หรือข้อมูลเที่ยวบินระหว่างประเทศที่ต้องการให้รอรับ..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          </div>

          {/* Consent & Submit */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <label className="flex items-start gap-3 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                ข้าพเจ้ายืนยันว่าข้อมูลส่วนบุคคลและเอกสารเดินทางข้างต้นเป็นความจริง และยินยอมให้{' '}
                <strong>ATC Transportation</strong> ใช้ข้อมูลเพื่อการยืนยันตัวตน การประกันภัยผู้โดยสาร และการประสานงานนัดหมายรับ-ส่งตามมาตรฐานความปลอดภัย
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {savedProfile && (
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}

              <button
                type="submit"
                disabled={isSaving}
                className="ml-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black inline-flex items-center gap-2 shadow-md shadow-indigo-200 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>กำลังบันทึกข้อมูลผู้โดยสาร...</span>
                  </>
                ) : currentUser ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>ยืนยันลงทะเบียนผู้โดยสาร ATC Transport</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>เข้าสู่ระบบ Google และบันทึกข้อมูล</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
