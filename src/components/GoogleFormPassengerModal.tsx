import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CreatedGoogleFormResult,
  createInternationalPassengerGoogleForm,
  fetchGoogleFormResponses,
  getCachedFormsAccessToken,
  GoogleFormResponseEntry,
  googleSignInForForms,
  initGoogleFormsAuth,
} from '../lib/googleFormsService';
import { cn } from '../lib/utils';

interface GoogleFormPassengerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_FORM_TITLE =
  'ATC Transportation — ลงทะเบียนผู้โดยสารระหว่างประเทศ (Passenger Registration)';

export default function GoogleFormPassengerModal({
  isOpen,
  onClose,
}: GoogleFormPassengerModalProps) {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getCachedFormsAccessToken()
  );
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getCachedFormsAccessToken());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isConfirmingCreate, setIsConfirmingCreate] = useState(true);
  const [formTitle, setFormTitle] = useState(DEFAULT_FORM_TITLE);
  const [createdForm, setCreatedForm] = useState<CreatedGoogleFormResult | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<'form' | 'web' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Responses inspection state
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);
  const [responses, setResponses] = useState<GoogleFormResponseEntry[] | null>(null);
  const [existingFormInput, setExistingFormInput] = useState('');

  useEffect(() => {
    const unsub = initGoogleFormsAuth(
      (_user, token) => {
        setAccessToken(token);
        setNeedsAuth(false);
      },
      () => {
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (isOpen) {
      const token = getCachedFormsAccessToken();
      setAccessToken(token);
      setNeedsAuth(!token);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!createdForm?.responderUri) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(createdForm.responderUri, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [createdForm?.responderUri]);

  if (!isOpen) return null;

  const handleGoogleConnect = async () => {
    setErrorMsg(null);
    setIsConnecting(true);
    try {
      const result = await googleSignInForForms();
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        setErrorMsg(
          'เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ กรุณาอนุญาตป๊อปอัพหรือเปิดหน้าต่างใหม่ (Open in new tab)'
        );
      } else if (code !== 'auth/popup-closed-by-user') {
        setErrorMsg(err?.message || 'ไม่สามารถเชื่อมต่อ Google Forms ได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCreateGoogleForm = async () => {
    if (!accessToken) {
      setNeedsAuth(true);
      return;
    }
    setErrorMsg(null);
    setIsCreating(true);
    try {
      const result = await createInternationalPassengerGoogleForm(accessToken, formTitle);
      setCreatedForm(result);
      setIsConfirmingCreate(false);
      setResponses(null);
    } catch (err: any) {
      const msg = err?.message || 'เกิดข้อผิดพลาดในการสร้าง Google Form';
      if (
        msg.toLowerCase().includes('unauthenticated') ||
        msg.toLowerCase().includes('invalid authentication') ||
        msg.includes('401')
      ) {
        setNeedsAuth(true);
        setAccessToken(null);
        setErrorMsg('สิทธิ์การเชื่อมต่อหมดอายุ กรุณากด Sign in with Google เพื่อรับสิทธิ์ใหม่อีกครั้ง');
      } else if (msg.toLowerCase().includes('insufficient') || msg.includes('403')) {
        setNeedsAuth(true);
        setErrorMsg(
          'บัญชียังไม่ได้อนุญาตสิทธิ์สร้าง Google Forms กรุณากด Sign in with Google และติ๊กเลือกอนุญาต Google Forms'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleLoadResponses = async (targetIdOrUrl?: string) => {
    const target = (targetIdOrUrl || createdForm?.formId || existingFormInput).trim();
    if (!target) {
      setErrorMsg('กรุณาระบุ Form ID หรือลิงก์ Google Form');
      return;
    }
    if (!accessToken) {
      setNeedsAuth(true);
      return;
    }
    setErrorMsg(null);
    setIsLoadingResponses(true);
    try {
      const data = await fetchGoogleFormResponses(accessToken, target);
      setResponses(data.responses);
      if (!createdForm) {
        setCreatedForm({
          formId: target,
          title: data.formTitle,
          responderUri: data.responderUri,
          editUrl: data.editUrl,
          questionCount: 23,
        });
        setIsConfirmingCreate(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'ไม่สามารถดึงข้อมูลคำตอบจาก Google Form ได้');
    } finally {
      setIsLoadingResponses(false);
    }
  };

  const copyLink = async (url: string, type: 'form' | 'web') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (typeof navigator.share === 'function') {
        await navigator.share({ title: formTitle, url });
      }
      setCopiedUrl(type);
      setTimeout(() => setCopiedUrl((prev) => (prev === type ? null : prev)), 2500);
    } catch {
      // ignore cancelled share
    }
  };

  const webPortalUrl = `${window.location.origin}/?tab=register&page=passenger-register`;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="สร้าง Google Form ลงทะเบียนผู้โดยสาร"
    >
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4 bg-gradient-to-r from-indigo-50/80 via-white to-white">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-100">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider">
                Google Forms Integration
              </p>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
                สร้าง Google Form ลงทะเบียนผู้โดยสาร
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                สร้างแบบฟอร์มมาตรฐานการบินระหว่างประเทศบนบัญชี Google ของคุณทันที เพื่อให้ผู้โดยสารกรอกผ่านลิงก์หรือสแกน QR Code ได้สะดวก
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Auth Required State */}
          {needsAuth || !accessToken ? (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-sm font-black text-slate-900">
                  ขั้นตอนที่ 1 · เชื่อมต่อบัญชี Google เพื่อสร้าง Google Form
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  กดลงชื่อเข้าใช้ด้วย Google และอนุญาตสิทธิ์ Google Forms เพื่อให้ระบบสร้างแบบฟอร์มลงทะเบียนผู้โดยสาร (23 ช่องข้อมูลครบ 4 หมวด) และดึงคำตอบจากผู้โดยสารได้โดยตรง
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={isConnecting}
                  className="inline-flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                >
                  {isConnecting ? (
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  ) : (
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="w-5 h-5 block shrink-0"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  )}
                  <span>{isConnecting ? 'กำลังเชื่อมต่อ...' : 'Sign in with Google'}</span>
                </button>
              </div>
            </div>
          ) : !createdForm || isConfirmingCreate ? (
            /* Confirmation Dialog Step Before Creating Google Form */
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                  <ShieldCheck className="w-4 h-4" />
                  <span>ยืนยันรายละเอียดก่อนสร้างไฟล์ Google Form ใหม่ในบัญชีของคุณ</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    ชื่อหัวข้อ Google Form
                  </label>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="font-bold text-slate-900">01. ข้อมูลผู้โดยสาร (8 ข้อ)</p>
                    <p className="text-slate-500 mt-0.5">
                      Title, ชื่อ-นามสกุล EN/TH, วันเกิด, เพศ, สัญชาติ
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="font-bold text-slate-900">02. เอกสารเดินทาง (4 ข้อ)</p>
                    <p className="text-slate-500 mt-0.5">
                      Passport/ID, หมายเลข, ประเทศผู้ออก, วันหมดอายุ
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="font-bold text-slate-900">03. ติดต่อ &amp; ฉุกเฉิน (5 ข้อ)</p>
                    <p className="text-slate-500 mt-0.5">
                      มือถือ, อีเมล, LINE/WhatsApp, ผู้ติดต่อฉุกเฉิน
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="font-bold text-slate-900">04. บริการรถ &amp; คำยินยอม (6 ข้อ)</p>
                    <p className="text-slate-500 mt-0.5">
                      ระดับรถ, สนามบิน, อุปกรณ์พิเศษ, คำรับรองข้อมูล
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateGoogleForm}
                    disabled={isCreating}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 shadow-md shadow-indigo-100 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>กำลังสร้าง Google Form...</span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-4 h-4" />
                        <span>ยืนยันสร้าง Google Form</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Load existing Google Form ID option */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <p className="text-xs font-bold text-slate-700">
                  หรือวางลิงก์ / Form ID ที่เคยสร้างไว้แล้วเพื่อดูคำตอบและ QR Code:
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={existingFormInput}
                    onChange={(e) => setExistingFormInput(e.target.value)}
                    placeholder="วาง https://docs.google.com/forms/d/... หรือ Form ID"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleLoadResponses()}
                    disabled={isLoadingResponses}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {isLoadingResponses ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>เปิดดูฟอร์มและคำตอบ</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Created Form Result + QR Code + Share + Responses */
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-black text-emerald-950">
                    พร้อมใช้งานแล้ว: {createdForm.title}
                  </p>
                  <p className="text-xs text-emerald-800">
                    สร้างคำถามครบ {createdForm.questionCount} ข้อ เรียบร้อย สามารถส่งลิงก์ด้านล่างให้ผู้โดยสารกรอกผ่าน Google Forms ได้ทันที
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-8 space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      ลิงก์สำหรับผู้โดยสารกรอกข้อมูล (Responder URL)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={createdForm.responderUri}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono text-slate-700 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyLink(createdForm.responderUri, 'form')}
                        className={cn(
                          'px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                          copiedUrl === 'form'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                        )}
                      >
                        {copiedUrl === 'form' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>คัดลอกแล้ว!</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>คัดลอกลิงก์</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={createdForm.responderUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>เปิดหน้า Google Form</span>
                    </a>

                    <a
                      href={createdForm.editUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>แก้ไขฟอร์มใน Google Forms</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleLoadResponses(createdForm.formId)}
                      disabled={isLoadingResponses}
                      className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isLoadingResponses ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>ดึงคำตอบผู้โดยสาร</span>
                    </button>
                  </div>
                </div>

                {/* Scannable QR Code */}
                <div className="sm:col-span-4 flex flex-col items-center justify-center p-3 rounded-2xl border border-slate-200 bg-slate-50">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="QR Code สำหรับเปิด Google Form ลงทะเบียนผู้โดยสาร"
                      className="w-32 h-32 rounded-lg border border-white shadow-sm"
                    />
                  ) : (
                    <QrCode className="w-16 h-16 text-slate-300" />
                  )}
                  <span className="text-[11px] font-bold text-slate-600 mt-1.5 text-center">
                    สแกนเพื่อกรอก Google Form
                  </span>
                </div>
              </div>

              {/* Submitted Responses Panel */}
              {responses !== null && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-slate-900">
                      คำตอบจากผู้โดยสารใน Google Form ({responses.length} รายการ)
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsConfirmingCreate(true);
                        setResponses(null);
                      }}
                      className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                    >
                      + สร้างฟอร์มใหม่อีกชุด
                    </button>
                  </div>

                  {responses.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      ยังไม่มีผู้โดยสารส่งข้อมูลเข้ามาใน Google Form นี้
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                      {responses.map((resp, idx) => (
                        <div
                          key={resp.responseId}
                          className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                            <span className="font-black text-slate-900">
                              ผู้โดยสาร #{idx + 1}{' '}
                              {resp.respondentEmail ? `(${resp.respondentEmail})` : ''}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {resp.submittedAt
                                ? new Date(resp.submittedAt).toLocaleString('th-TH')
                                : ''}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {resp.answers.slice(0, 8).map((ans, aIdx) => (
                              <div key={aIdx} className="truncate">
                                <span className="text-slate-500">{ans.questionTitle}: </span>
                                <strong className="text-slate-800">{ans.value || '-'}</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsConfirmingCreate(true);
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  ← สร้าง Google Form ใหม่อีกชุด
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          )}

          {/* Secondary Fallback Share Link for Built-In Web Form */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>หรือแชร์ลิงก์หน้าเว็บลงทะเบียนโดยตรงในระบบ:</span>
            <button
              type="button"
              onClick={() => copyLink(webPortalUrl, 'web')}
              className="font-bold text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedUrl === 'web' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">คัดลอกลิงก์หน้าเว็บแล้ว!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์เว็บพอร์ทัล</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
