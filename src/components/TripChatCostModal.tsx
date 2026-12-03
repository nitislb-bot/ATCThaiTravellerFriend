import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import {
  Banknote,
  Calendar,
  Car,
  CheckCircle,
  Clock,
  Edit2,
  History,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquare,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import { Registration, TripMessage } from '../types';
import { cn, handleFirestoreError, isQuotaError, isWriteQuotaExceeded, logAction, markWriteQuotaExceeded, OperationType } from '../lib/utils';

interface TripChatCostModalProps {
  isOpen: boolean;
  onClose: () => void;
  registration: Registration | null;
  mode: 'user' | 'admin';
  onOpenEdit?: (reg: Registration) => void;
}

export default function TripChatCostModal({
  isOpen,
  onClose,
  registration,
  mode,
  onOpenEdit,
}: TripChatCostModalProps) {
  const [liveReg, setLiveReg] = useState<Registration | null>(registration);
  const [messages, setMessages] = useState<TripMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [messageText, setMessageText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  // Admin quote inputs
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [savingQuote, setSavingQuote] = useState(false);
  const [confirmingCost, setConfirmingCost] = useState(false);
  const [showHistoryTimeline, setShowHistoryTimeline] = useState(false);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(() => isWriteQuotaExceeded());
  const [chatErrorMsg, setChatErrorMsg] = useState<string | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<{
    dataUrl: string;
    name: string;
  } | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [previewImageSrc, setPreviewImageSrc] = useState<{
    src: string;
    name?: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onQuota = () => {
      setIsQuotaExceeded(true);
      setSendingMessage(false);
      setSavingQuote(false);
      setConfirmingCost(false);
      setChatErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มสำหรับวันนี้แล้ว สามารถอ่านข้อความได้ตามปกติ แต่ยังไม่สามารถส่งข้อมูลใหม่ได้จนกว่าระบบจะรีเซ็ต');
    };
    window.addEventListener('firestore-quota-exceeded', onQuota);
    return () => window.removeEventListener('firestore-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    setLiveReg(registration);
    setChatErrorMsg(null);
    setPendingAttachment(null);
    setPreviewImageSrc(null);
    setIsQuotaExceeded(isWriteQuotaExceeded());
    if (registration?.estimatedCost !== undefined && registration?.estimatedCost !== null) {
      setQuoteAmount(String(registration.estimatedCost));
    } else {
      setQuoteAmount('');
    }
    setQuoteNotes(registration?.costNotes || '');
  }, [registration, isOpen]);

  useEffect(() => {
    if (!isOpen || !registration?.id) return;
    setMessages([]);

    const regRef = doc(db, 'registrations', registration.id);
    const unsubReg = onSnapshot(
      regRef,
      (snap) => {
        if (snap.exists()) {
          const updated = { id: snap.id, ...snap.data() } as Registration;
          setLiveReg(updated);
          if (updated.estimatedCost !== undefined && updated.estimatedCost !== null) {
            setQuoteAmount((prev) => prev || String(updated.estimatedCost));
          }
        }
      },
      (err) => {
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
        } else {
          console.warn('Registration listener error:', err);
        }
      }
    );

    setLoadingMessages(true);
    const msgsQuery = query(
      collection(db, 'registrations', registration.id, 'messages'),
      orderBy('createdAt', 'asc')
    );

    const unsubMsgs = onSnapshot(
      msgsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as TripMessage[];
        setMessages(list);
        setLoadingMessages(false);
      },
      (err) => {
        setLoadingMessages(false);
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
        } else {
          console.warn('Trip messages listener error:', err);
        }
      }
    );

    return () => {
      unsubReg();
      unsubMsgs();
    };
  }, [isOpen, registration?.id]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [messages.length, isOpen]);

  if (!isOpen || !liveReg || !liveReg.id) return null;

  const currentUser = auth.currentUser;
  const effectiveCostStatus = liveReg.costStatus || 'unquoted';
  const canUserEdit =
    mode === 'user' &&
    onOpenEdit &&
    ['pending', 'verified', 'acknowledged', 'driver_rejected'].includes(liveReg.status);

  const formatTimestamp = (ts: any) => {
    if (!ts) return '-';
    try {
      const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
      return format(date, 'dd MMM yyyy HH:mm', { locale: th });
    } catch {
      return '-';
    }
  };

  const compressImageFile = async (file: File): Promise<{ dataUrl: string; name: string }> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
        el.src = objectUrl;
      });

      const attemptCompress = (maxSide: number, quality: number): string => {
        const ratio = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 1) * ratio));
        const targetH = Math.max(1, Math.round((img.height || 1) * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        return canvas.toDataURL('image/jpeg', quality);
      };

      const attempts: [number, number][] = [
        [960, 0.78],
        [840, 0.65],
        [720, 0.55],
        [560, 0.45],
      ];

      let bestDataUrl = '';
      for (const [maxSide, quality] of attempts) {
        bestDataUrl = attemptCompress(maxSide, quality);
        if (bestDataUrl.length <= 300000) {
          break;
        }
      }

      if (!bestDataUrl || bestDataUrl.length > 340000) {
        throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินไป กรุณาเลือกรูปที่มีขนาดเล็กลง');
      }

      return {
        dataUrl: bestDataUrl,
        name: (file.name || 'confirmation-image.jpg').slice(0, 140),
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleAttachmentFile = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setChatErrorMsg('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP) สำหรับแนบยืนยันข้อมูล');
      return;
    }
    setIsPreparingImage(true);
    setChatErrorMsg(null);
    try {
      const compressed = await compressImageFile(file);
      setPendingAttachment(compressed);
    } catch (err: any) {
      setChatErrorMsg(err?.message || 'ไม่สามารถแนบรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsPreparingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const pastedFile = items[i].getAsFile();
        if (pastedFile) {
          e.preventDefault();
          void handleAttachmentFile(pastedFile);
          break;
        }
      }
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = messageText.trim();
    if ((!trimmed && !pendingAttachment) || !currentUser || !liveReg.id || sendingMessage) return;
    if (isQuotaExceeded || isWriteQuotaExceeded()) {
      setIsQuotaExceeded(true);
      setChatErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มสำหรับวันนี้แล้ว สามารถอ่านข้อความได้ตามปกติ แต่ยังไม่สามารถส่งข้อความใหม่ได้จนกว่าระบบจะรีเซ็ต');
      return;
    }

    setSendingMessage(true);
    setChatErrorMsg(null);
    try {
      const senderName =
        mode === 'admin'
          ? currentUser.displayName || 'Admin Logistics'
          : liveReg.fullName || currentUser.displayName || 'Passenger';
      const finalText = (trimmed || 'แนบรูปภาพเพื่อยืนยันข้อมูล').slice(0, 1000);

      const messageDoc: Record<string, any> = {
        registrationId: liveReg.id,
        registrationUid: liveReg.uid,
        senderUid: currentUser.uid,
        senderName: senderName.slice(0, 100),
        senderEmail: currentUser.email || null,
        senderRole: mode,
        text: finalText,
        messageType: 'text',
        createdAt: serverTimestamp(),
      };

      if (pendingAttachment) {
        messageDoc.attachmentDataUrl = pendingAttachment.dataUrl;
        messageDoc.attachmentName = pendingAttachment.name;
      }

      await addDoc(collection(db, 'registrations', liveReg.id, 'messages'), messageDoc);

      const previewPrefix = mode === 'admin' ? '[Admin] ' : '[Passenger] ';
      const previewBody = pendingAttachment
        ? trimmed
          ? `[แนบรูปภาพ] ${trimmed}`
          : '[แนบรูปภาพเพื่อยืนยันข้อมูล]'
        : trimmed;

      const updatePayload: Record<string, any> = {
        lastChatMessage: `${previewPrefix}${previewBody}`.slice(0, 280),
        lastChatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // When user discusses a quoted price in chat, mark costStatus as negotiating
      if (mode === 'user' && liveReg.costStatus === 'quoted') {
        updatePayload.costStatus = 'negotiating';
      }

      await updateDoc(doc(db, 'registrations', liveReg.id), updatePayload);
      setMessageText('');
      setPendingAttachment(null);
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceeded(true);
        setChatErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มสำหรับวันนี้แล้ว สามารถอ่านข้อความได้ตามปกติ แต่ยังไม่สามารถส่งข้อความใหม่ได้');
      } else {
        setChatErrorMsg('ไม่สามารถส่งข้อความได้ กรุณาลองใหม่อีกครั้ง');
        console.error('Send chat message failed:', err);
      }
    } finally {
      setSendingMessage(false);
    }
  };

  const handleSendCostQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode !== 'admin' || !currentUser || !liveReg.id || savingQuote) return;
    if (isQuotaExceeded || isWriteQuotaExceeded()) {
      setIsQuotaExceeded(true);
      setChatErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถเสนอราคาได้ในขณะนี้');
      return;
    }
    const parsedCost = parseFloat(quoteAmount);
    if (isNaN(parsedCost) || parsedCost < 0) return;

    setSavingQuote(true);
    setChatErrorMsg(null);
    try {
      const adminName = currentUser.displayName || currentUser.email || 'Admin Logistics';
      const cleanNotes = quoteNotes.trim().slice(0, 500);
      const summaryMsg = cleanNotes
        ? `เสนอค่าเดินทาง ฿${parsedCost.toLocaleString()} (${cleanNotes})`
        : `เสนอค่าเดินทาง ฿${parsedCost.toLocaleString()}`;

      await updateDoc(doc(db, 'registrations', liveReg.id), {
        estimatedCost: parsedCost,
        costNotes: cleanNotes || null,
        costStatus: 'quoted',
        costQuotedBy: adminName.slice(0, 100),
        costQuotedAt: serverTimestamp(),
        costConfirmedByUser: false,
        lastChatMessage: `[Admin] ${summaryMsg}`.slice(0, 280),
        lastChatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'registrations', liveReg.id, 'messages'), {
        registrationId: liveReg.id,
        registrationUid: liveReg.uid,
        senderUid: currentUser.uid,
        senderName: adminName.slice(0, 100),
        senderEmail: currentUser.email || null,
        senderRole: 'admin',
        text: summaryMsg.slice(0, 1000),
        messageType: 'cost_quote',
        quotedCost: parsedCost,
        createdAt: serverTimestamp(),
      });

      logAction(
        'Quote Transportation Cost',
        `registrations/${liveReg.id}`,
        `Quoted ฿${parsedCost} (${cleanNotes || 'no notes'})`,
        liveReg.fullName
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceeded(true);
        setChatErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถเสนอราคาได้ในขณะนี้');
      } else {
        setChatErrorMsg('ไม่สามารถบันทึกราคาได้ กรุณาลองใหม่อีกครั้ง');
        console.error('Send cost quote failed:', err);
      }
    } finally {
      setSavingQuote(false);
    }
  };

  const handleConfirmCostByUser = async () => {
    const activeUser = auth.currentUser;
    if (mode !== 'user' || !liveReg.id || confirmingCost) {
      return;
    }
    if (!activeUser) {
      setChatErrorMsg('กรุณาเข้าสู่ระบบด้วยบัญชีผู้โดยสารใหม่อีกครั้งก่อนยืนยันราคา');
      return;
    }
    const numericCost = Number(liveReg.estimatedCost);
    if (
      liveReg.estimatedCost === undefined ||
      liveReg.estimatedCost === null ||
      Number.isNaN(numericCost) ||
      numericCost < 0
    ) {
      setChatErrorMsg('ยังไม่มีข้อมูลราคาค่าเดินทางจากผู้ดูแลระบบ');
      return;
    }
    if (isQuotaExceeded || isWriteQuotaExceeded()) {
      setIsQuotaExceeded(true);
      setChatErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถกดยืนยันราคาได้ในขณะนี้');
      return;
    }

    setConfirmingCost(true);
    setChatErrorMsg(null);
    try {
      const userName = (liveReg.fullName || activeUser.displayName || 'Passenger').trim() || 'Passenger';
      const confirmMsg = `ยืนยันค่าเดินทาง ฿${numericCost.toLocaleString()} เรียบร้อยแล้ว (Confirmed Transportation Cost)`;

      await updateDoc(doc(db, 'registrations', liveReg.id), {
        costStatus: 'confirmed',
        costConfirmedByUser: true,
        costConfirmedAt: serverTimestamp(),
        lastChatMessage: `[Passenger] ${confirmMsg}`.slice(0, 280),
        lastChatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setLiveReg((prev) =>
        prev
          ? {
              ...prev,
              costStatus: 'confirmed',
              costConfirmedByUser: true,
              lastChatMessage: `[Passenger] ${confirmMsg}`.slice(0, 280),
            }
          : prev
      );

      try {
        await addDoc(collection(db, 'registrations', liveReg.id, 'messages'), {
          registrationId: liveReg.id,
          registrationUid: liveReg.uid,
          senderUid: activeUser.uid,
          senderName: userName.slice(0, 100),
          senderEmail: activeUser.email || null,
          senderRole: 'user',
          text: confirmMsg,
          messageType: 'cost_confirm',
          quotedCost: numericCost,
          createdAt: serverTimestamp(),
        });
      } catch (msgErr) {
        console.warn('Cost confirmed on ticket, but chat log message insert failed:', msgErr);
      }

      logAction(
        'Confirm Transportation Cost',
        `registrations/${liveReg.id}`,
        `Passenger confirmed cost ฿${numericCost}`,
        userName
      );
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceeded(true);
        setChatErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถกดยืนยันราคาได้ในขณะนี้');
      } else if (String(err?.code || err?.message || '').includes('permission-denied') || String(err?.message || '').includes('permissions')) {
        setChatErrorMsg('ไม่สามารถยืนยันราคาได้: สิทธิ์การอัปเดตไม่ตรงกัน กรุณารีเฟรชหน้าเว็บหรือเข้าสู่ระบบด้วยบัญชีผู้จอง');
        console.error('Confirm cost permission error:', err);
      } else {
        setChatErrorMsg('ไม่สามารถยืนยันราคาได้ กรุณาลองใหม่อีกครั้ง');
        console.error('Confirm cost failed:', err);
      }
    } finally {
      setConfirmingCost(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9998] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <MessageSquare className="w-5 h-5 text-indigo-200 shrink-0" />
                <h3 className="text-base sm:text-lg font-black truncate">
                  แชทสอบถาม & ยืนยันค่าเดินทาง
                </h3>
                <span className="text-[10px] font-mono bg-white/15 px-2 py-0.5 rounded-md border border-white/20">
                  #{liveReg.id.substring(0, 8).toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-indigo-100 mt-0.5 truncate">
                {liveReg.fullName} • {liveReg.pickupPoint} → {liveReg.destination}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canUserEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEdit!(liveReg);
                  }}
                  className="px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 border border-white/20 transition-all"
                >
                  <Edit2 className="w-3.5 h-3.5" /> แก้ไขการจอง
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowHistoryTimeline(!showHistoryTimeline)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all',
                  showHistoryTimeline
                    ? 'bg-white text-indigo-700 border-white'
                    : 'bg-white/15 hover:bg-white/25 text-white border-white/20'
                )}
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ประวัติทริป</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-white/15 text-white/80 hover:text-white transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Collapsible Trip History Review Strip */}
          {showHistoryTimeline && (
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 text-xs space-y-2.5 shrink-0 max-h-48 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                  <p className="text-[10px] font-black text-slate-400 uppercase flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-indigo-500" /> เส้นทาง (Route)
                  </p>
                  <p className="font-bold text-slate-800">รับ: {liveReg.pickupPoint}</p>
                  {liveReg.pickupAddress && (
                    <p className="text-[11px] text-slate-500">{liveReg.pickupAddress}</p>
                  )}
                  <p className="font-bold text-indigo-700">ส่ง: {liveReg.destination}</p>
                  {liveReg.destinationAddress && (
                    <p className="text-[11px] text-slate-500">{liveReg.destinationAddress}</p>
                  )}
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                  <p className="text-[10px] font-black text-slate-400 uppercase flex items-center gap-1">
                    <Clock className="w-3 h-3 text-indigo-500" /> ไทม์ไลน์ประวัติ (Timeline)
                  </p>
                  <p className="text-[11px] text-slate-700">
                    <span className="font-bold">วันเดินทาง:</span>{' '}
                    {formatTimestamp(liveReg.travelDate)}
                  </p>
                  <p className="text-[11px] text-slate-700">
                    <span className="font-bold">สร้างคำขอ:</span>{' '}
                    {formatTimestamp(liveReg.createdAt)}
                  </p>
                  {liveReg.acceptedAt && (
                    <p className="text-[11px] text-emerald-700">
                      <span className="font-bold">คนขับรับงาน:</span>{' '}
                      {formatTimestamp(liveReg.acceptedAt)}
                    </p>
                  )}
                  {liveReg.pickedUpAt && (
                    <p className="text-[11px] text-blue-700">
                      <span className="font-bold">รับผู้โดยสารแล้ว:</span>{' '}
                      {formatTimestamp(liveReg.pickedUpAt)}
                    </p>
                  )}
                  {liveReg.completedAt && (
                    <p className="text-[11px] text-slate-800">
                      <span className="font-bold">เสร็จสิ้นทริป:</span>{' '}
                      {formatTimestamp(liveReg.completedAt)}
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase">
                      {liveReg.status}
                    </span>
                    {liveReg.driverName && (
                      <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                        <Car className="w-3 h-3 text-indigo-500" /> {liveReg.driverName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Transportation Cost Negotiation & Confirmation Banner */}
          <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 shrink-0 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={cn(
                    'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                    effectiveCostStatus === 'confirmed'
                      ? 'bg-emerald-100 text-emerald-700'
                      : effectiveCostStatus === 'quoted'
                      ? 'bg-indigo-100 text-indigo-700'
                      : effectiveCostStatus === 'negotiating'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-slate-200 text-slate-600'
                  )}
                >
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      ค่าเดินทาง (Transportation Cost)
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black uppercase',
                        effectiveCostStatus === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-700'
                          : effectiveCostStatus === 'quoted'
                          ? 'bg-indigo-100 text-indigo-700'
                          : effectiveCostStatus === 'negotiating'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-200 text-slate-600'
                      )}
                    >
                      {effectiveCostStatus === 'confirmed'
                        ? 'ยืนยันราคาแล้ว (Confirmed)'
                        : effectiveCostStatus === 'quoted'
                        ? 'รอผู้โดยสารยืนยัน (Quoted)'
                        : effectiveCostStatus === 'negotiating'
                        ? 'กำลังพูดคุยต่อรอง (Discussing)'
                        : 'ยังไม่เสนอราคา (Unquoted)'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5 flex-wrap">
                    <span className="text-lg font-black text-slate-900">
                      {liveReg.estimatedCost !== undefined && liveReg.estimatedCost !== null
                        ? `฿${liveReg.estimatedCost.toLocaleString()}`
                        : 'รอแจ้งราคา / สอบถามผ่านแชท'}
                    </span>
                    {liveReg.costNotes && (
                      <span className="text-xs text-slate-600 font-medium">
                        • {liveReg.costNotes}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {mode === 'user' &&
                liveReg.estimatedCost !== undefined &&
                liveReg.estimatedCost !== null &&
                effectiveCostStatus !== 'confirmed' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => chatInputRef.current?.focus()}
                      className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all"
                    >
                      สอบถาม/ต่อรอง
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCostByUser}
                      disabled={confirmingCost}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-100 transition-all disabled:opacity-50"
                    >
                      {confirmingCost ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle className="w-3.5 h-3.5" />
                      )}
                      ยืนยันค่าเดินทาง ฿{liveReg.estimatedCost.toLocaleString()}
                    </button>
                  </div>
                )}

              {mode === 'user' && effectiveCostStatus === 'confirmed' && (
                <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-1.5 shrink-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  ยืนยันแล้ว {liveReg.costConfirmedAt ? formatTimestamp(liveReg.costConfirmedAt) : ''}
                </div>
              )}
            </div>

            {chatErrorMsg && (
              <div className="px-3.5 py-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold">
                {chatErrorMsg}
              </div>
            )}

            {/* Admin Cost Proposal Form */}
            {mode === 'admin' && (
              <form
                onSubmit={handleSendCostQuote}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200/80"
              >
                <div className="relative sm:w-40">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">
                    ฿
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={quoteAmount}
                    onChange={(e) => setQuoteAmount(e.target.value)}
                    placeholder="ราคา (THB)"
                    className="w-full pl-7 pr-3 py-2 text-xs font-black bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <input
                  type="text"
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  placeholder="หมายเหตุค่าเดินทาง (เช่น รวมทางด่วน, ไป-กลับ...)"
                  className="flex-1 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={savingQuote || !quoteAmount}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-50 shrink-0"
                >
                  {savingQuote ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Banknote className="w-3.5 h-3.5" />
                  )}
                  เสนอราคา / อัปเดตราคา
                </button>
              </form>
            )}
          </div>

          {/* Direct Chat Messages List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-white min-h-[220px]">
            {loadingMessages ? (
              <div className="flex items-center justify-center py-12 text-slate-400 text-xs gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> กำลังโหลดข้อความแชท...
              </div>
            ) : messages.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mx-auto">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-slate-700">
                  ยังไม่มีข้อความสนทนาสำหรับทริปนี้
                </p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {mode === 'admin'
                    ? 'ส่งข้อความถึงผู้โดยสาร หรือกรอกราคาค่าเดินทางด้านบนเพื่อแจ้งให้ผู้โดยสารตรวจสอบและยืนยัน'
                    : 'พิมพ์ข้อความถึงผู้ดูแลระบบ (Admin) เพื่อสอบถามรายละเอียดการเดินทางหรือพูดคุยเรื่องค่าเดินทาง'}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.senderRole === mode;
                const isSystemQuote = msg.messageType === 'cost_quote';
                const isSystemConfirm = msg.messageType === 'cost_confirm';
                const isEditNotice = msg.messageType === 'edit_notice';
                const isPlanProposal = msg.messageType === 'plan_proposal';
                const isPlanApproval = msg.messageType === 'plan_approval';

                if (isSystemQuote || isSystemConfirm || isEditNotice || isPlanProposal || isPlanApproval) {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div
                        className={cn(
                          'max-w-md w-full px-4 py-2.5 rounded-2xl border text-xs flex items-start gap-2.5 shadow-sm',
                          isSystemConfirm || isPlanApproval
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : isSystemQuote || isPlanProposal
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        )}
                      >
                        {isSystemConfirm || isPlanApproval ? (
                          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : isSystemQuote ? (
                          <Banknote className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                        ) : isPlanProposal ? (
                          <MapPin className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                        ) : (
                          <Edit2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-[11px]">{msg.senderName}</span>
                            <span className="text-[10px] opacity-60">
                              {msg.createdAt?.toDate
                                ? format(msg.createdAt.toDate(), 'dd MMM HH:mm')
                                : 'Just now'}
                            </span>
                          </div>
                          <p className="font-semibold mt-0.5">{msg.text}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={cn('flex flex-col', isOwn ? 'items-end' : 'items-start')}
                  >
                    <div className="flex items-center gap-1.5 mb-1 px-1">
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        {msg.senderRole === 'admin' ? (
                          <ShieldCheck className="w-3 h-3 text-indigo-500" />
                        ) : (
                          <User className="w-3 h-3 text-slate-400" />
                        )}
                        {msg.senderName}
                      </span>
                      <span className="text-[10px] text-slate-300">
                        {msg.createdAt?.toDate
                          ? format(msg.createdAt.toDate(), 'HH:mm')
                          : '...'}
                      </span>
                    </div>
                    <div
                      className={cn(
                        'max-w-[82%] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-medium leading-relaxed shadow-sm break-words space-y-2',
                        isOwn
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-slate-100 text-slate-800 border border-slate-200 rounded-bl-sm'
                      )}
                    >
                      {msg.attachmentDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImageSrc({
                              src: msg.attachmentDataUrl!,
                              name: msg.attachmentName,
                            })
                          }
                          className="block rounded-xl overflow-hidden border border-black/10 bg-black/5 hover:opacity-95 transition-opacity text-left"
                        >
                          <img
                            src={msg.attachmentDataUrl}
                            alt={msg.attachmentName || 'รูปภาพแนบยืนยันข้อมูล'}
                            referrerPolicy="no-referrer"
                            className="max-h-56 w-auto max-w-full object-contain rounded-xl"
                          />
                        </button>
                      )}
                      {msg.text && <p>{msg.text}</p>}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {(isQuotaExceeded || chatErrorMsg) && (
            <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-red-700 text-xs font-semibold shrink-0">
              {chatErrorMsg || 'โควต้าการเขียนข้อมูลเต็มสำหรับวันนี้ (Read-Only Mode) สามารถอ่านประวัติแชทได้ตามปกติ'}
            </div>
          )}

          {/* Pending Image Attachment Preview */}
          {pendingAttachment && (
            <div className="px-4 py-2.5 bg-indigo-50/70 border-t border-indigo-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={pendingAttachment.dataUrl}
                  alt={pendingAttachment.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-indigo-200 shrink-0 bg-white"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {pendingAttachment.name}
                  </p>
                  <p className="text-[11px] text-indigo-700">
                    พร้อมแนบรูปภาพยืนยันข้อมูลแล้ว กดส่งข้อความเพื่อยืนยัน
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingAttachment(null)}
                aria-label="ลบรูปภาพที่แนบ"
                className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Hidden File Input placed outside chat form so input:nth-of-type(1) stays the message input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleAttachmentFile(file);
            }}
          />

          {/* Chat Input Footer */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex items-center gap-2 shrink-0"
          >
            <input
              ref={chatInputRef}
              type="text"
              value={messageText}
              disabled={isQuotaExceeded}
              onPaste={handleInputPaste}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder={
                isQuotaExceeded
                  ? 'โควต้าการเขียนเต็มชั่วคราว (Read-Only Mode)...'
                  : mode === 'admin'
                  ? 'พิมพ์ข้อความตอบกลับ หรือแนบรูปภาพ...'
                  : 'พิมพ์ข้อความสอบถาม / แนบรูปยืนยันข้อมูล (สลิป, จุดนัดพบ)...'
              }
              className="flex-1 min-w-0 px-4 py-3 bg-white border border-slate-200 rounded-2xl text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isQuotaExceeded || isPreparingImage}
              title="แนบรูปภาพเพื่อยืนยันข้อมูล"
              className="px-3 py-3 bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200 hover:border-indigo-300 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              {isPreparingImage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">แนบรูป</span>
            </button>
            <button
              type="submit"
              disabled={(!messageText.trim() && !pendingAttachment) || sendingMessage || isPreparingImage || isQuotaExceeded}
              className="px-4 sm:px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-lg shadow-indigo-100 transition-all disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              {sendingMessage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>ส่ง</span>
            </button>
          </form>

          {/* Fullscreen Image Lightbox */}
          {previewImageSrc && (
            <div
              onClick={() => setPreviewImageSrc(null)}
              className="fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative max-w-3xl max-h-[85vh] bg-white rounded-2xl p-2 shadow-2xl flex flex-col gap-2"
              >
                <div className="flex items-center justify-between px-2 pt-1 gap-4">
                  <span className="text-xs font-bold text-slate-700 truncate">
                    {previewImageSrc.name || 'รูปภาพยืนยันข้อมูล'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewImageSrc(null)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                    aria-label="ปิดรูปภาพ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <img
                  src={previewImageSrc.src}
                  alt={previewImageSrc.name || 'รูปภาพยืนยันข้อมูล'}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] w-auto object-contain rounded-xl"
                />
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
