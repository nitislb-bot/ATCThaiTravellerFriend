import React, { useState } from 'react';
import { ArrowLeft, Check, Plane, Share2, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../types';
import { cn } from '../lib/utils';
import PassengerOnboardingForm from './PassengerOnboardingForm';
import DriverTrainingAcademy from './DriverTrainingAcademy';

export type PortalTrack = 'passenger' | 'driver';

interface RegistrationPortalProps {
  currentUser: any;
  userProfile: UserProfile | null;
  initialTrack?: PortalTrack;
  onSignIn: () => void;
  onProceedToBooking: () => void;
  onBackToHome: () => void;
  onMemberUpdated?: (updated: UserProfile) => void;
  isQuotaExceeded?: boolean;
}

export default function RegistrationPortal({
  currentUser,
  userProfile,
  initialTrack = 'passenger',
  onSignIn,
  onProceedToBooking,
  onBackToHome,
  onMemberUpdated,
  isQuotaExceeded,
}: RegistrationPortalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const isPassenger = initialTrack === 'passenger';

  const handleSharePortalTrack = async () => {
    const sharePage = isPassenger ? 'passenger-register' : 'driver-training';
    const shareUrl = `${window.location.origin}/?tab=register&page=${sharePage}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else if (typeof navigator.share === 'function') {
        await navigator.share({
          title: isPassenger
            ? 'ลงทะเบียนผู้โดยสารระหว่างประเทศ ATC Transportation'
            : 'ลงทะเบียนอบรมคนขับรถ ATC Transportation',
          url: shareUrl,
        });
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // ignore cancelled share dialog
    }
  };

  return (
    <section
      aria-label={
        isPassenger
          ? 'ATC Transportation ลงทะเบียนผู้โดยสารระหว่างประเทศ'
          : 'ATC Transportation ลงทะเบียนอบรมคนขับรถ'
      }
      className="w-full max-w-2xl lg:max-w-6xl my-2 sm:my-4 space-y-6"
    >
      {/* Dedicated Standalone Topic Header */}
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div
              className={cn(
                'flex flex-wrap items-center gap-2 text-xs font-bold',
                isPassenger ? 'text-indigo-700' : 'text-emerald-700'
              )}
            >
              {isPassenger ? <Plane className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
              <span>
                {isPassenger
                  ? 'ATC Transportation · International Passenger Registration'
                  : 'ATC Transportation · Driver Safety & Training Academy'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight text-balance">
              {isPassenger
                ? 'ลงทะเบียนผู้โดยสารระหว่างประเทศ (International Passenger Profile)'
                : 'ลงทะเบียนอบรมพนักงานขับรถ (Driver Training & Assessment)'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
              {isPassenger
                ? 'กรอกข้อมูลส่วนบุคคล หนังสือเดินทาง/บัตรประชาชน ผู้ติดต่อฉุกเฉิน และความต้องการพิเศษในรูปแบบมาตรฐานการบินระหว่างประเทศ เพื่อใช้ในการสมัครสมาชิกและจองตั๋วเดินทางกับ ATC Transportation'
                : 'ลงทะเบียนเข้าร่วมฝึกอบรมพนักงานขับรถทีม ATC Transportation ศึกษาหลักสูตรขับขี่เชิงป้องกัน Defensive Driving 5 เทคนิค การตรวจเช็กสภาพรถ F.L.O.W.E.R.S และข้อกำหนดเวลาขับขี่ 16 ชั่วโมง พร้อมทำแบบประเมินออนไลน์'}
            </p>
          </div>

          <div className="self-start flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSharePortalTrack}
              className={cn(
                'px-3.5 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                copiedLink
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  : isPassenger
                  ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
              )}
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>
                {copiedLink
                  ? 'คัดลอกลิงก์แล้ว!'
                  : isPassenger
                  ? 'แชร์ลิงก์ผู้โดยสารระหว่างประเทศ'
                  : 'แชร์ลิงก์อบรมคนขับรถ'}
              </span>
            </button>

            <button
              type="button"
              onClick={onBackToHome}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>กลับหน้าแรก</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Topic Workspace */}
      {isPassenger ? (
        <PassengerOnboardingForm
          currentUser={currentUser}
          userProfile={userProfile}
          onSignIn={onSignIn}
          onProceedToBooking={onProceedToBooking}
          onMemberUpdated={onMemberUpdated}
          isQuotaExceeded={isQuotaExceeded}
        />
      ) : (
        <DriverTrainingAcademy
          currentUser={currentUser}
          userProfile={userProfile}
          onSignIn={onSignIn}
          isQuotaExceeded={isQuotaExceeded}
        />
      )}
    </section>
  );
}
