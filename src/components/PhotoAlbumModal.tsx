import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Eye,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Save,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import { SUPER_ADMINS } from '../constants';
import { ShowcaseAlbumCategory } from '../types';
import { compressImageToDataUrl } from '../lib/imageUpload';
import {
  cn,
  handleFirestoreError,
  isQuotaError,
  isWriteQuotaExceeded,
  markWriteQuotaExceeded,
  OperationType,
} from '../lib/utils';

export interface AlbumPhotoEntry {
  id: string;
  src: string;
  title: string;
  caption?: string | null;
  sourceType: 'user' | 'google_place' | 'default';
  spotId?: string | null;
  spotName?: string | null;
  uploaderName?: string | null;
  uid?: string | null;
  createdAt?: any;
  attribution?: {
    displayName: string;
    uri: string | null;
  } | null;
  googleMapsUri?: string | null;
}

interface StagedUploadItem {
  localId: string;
  dataUrl: string;
  title: string;
  caption: string;
  spotId: string;
}

interface PhotoAlbumModalProps {
  isOpen: boolean;
  onClose: () => void;
  albumTitle: string;
  albumSubtitle?: string;
  albumCategory: ShowcaseAlbumCategory;
  albumKey: string;
  defaultSpotId?: string | null;
  defaultSpotName?: string | null;
  spotOptions?: { id: string; name: string }[];
  photos: AlbumPhotoEntry[];
  initialIndex?: number;
  initialMode?: 'view' | 'upload';
  currentUser?: User | null;
  isAdmin?: boolean;
  onSignIn?: () => void;
  onUploadedPhoto?: (newPhotoId: string) => void;
}

export default function PhotoAlbumModal({
  isOpen,
  onClose,
  albumTitle,
  albumSubtitle,
  albumCategory,
  albumKey,
  defaultSpotId = null,
  defaultSpotName = null,
  spotOptions,
  photos,
  initialIndex = 0,
  initialMode = 'view',
  currentUser,
  isAdmin = false,
  onUploadedPhoto,
}: PhotoAlbumModalProps) {
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [stagedItems, setStagedItems] = useState<StagedUploadItem[]>([]);
  const [isPreparingFiles, setIsPreparingFiles] = useState(false);
  const [isSavingUpload, setIsSavingUpload] = useState(false);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Admin inline caption editing state for existing uploaded photos
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveUser = currentUser || auth.currentUser;
  const userEmailLower = effectiveUser?.email?.toLowerCase().trim() || '';
  const canManageAlbum = Boolean(
    effectiveUser &&
      (isAdmin || (userEmailLower && SUPER_ADMINS.includes(userEmailLower)))
  );

  const safePhotos = useMemo(() => photos.filter((p) => Boolean(p.src)), [photos]);

  useEffect(() => {
    if (isOpen) {
      const bounded = Math.max(0, Math.min(initialIndex, Math.max(0, safePhotos.length - 1)));
      setActiveIndex(bounded);
      setShowUploadPanel(canManageAlbum && initialMode === 'upload');
      setErrorMsg(null);
      setUploadSuccessMsg(null);
      setConfirmDeleteId(null);
      setEditingPhotoId(null);
      setStagedItems([]);
    }
  }, [isOpen, initialIndex, initialMode, albumKey, canManageAlbum]);

  useEffect(() => {
    if (!canManageAlbum && showUploadPanel) {
      setShowUploadPanel(false);
    }
  }, [canManageAlbum, showUploadPanel]);

  useEffect(() => {
    if (activeIndex >= safePhotos.length && safePhotos.length > 0) {
      setActiveIndex(safePhotos.length - 1);
    }
  }, [safePhotos.length, activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && safePhotos.length > 1 && !editingPhotoId) {
        setActiveIndex((prev) => (prev - 1 + safePhotos.length) % safePhotos.length);
        setConfirmDeleteId(null);
        setEditingPhotoId(null);
      } else if (e.key === 'ArrowRight' && safePhotos.length > 1 && !editingPhotoId) {
        setActiveIndex((prev) => (prev + 1) % safePhotos.length);
        setConfirmDeleteId(null);
        setEditingPhotoId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, safePhotos.length, onClose, editingPhotoId]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const activePhoto = safePhotos[activeIndex] || safePhotos[0] || null;

  const handleFilesChosen = async (fileList: FileList | null) => {
    if (!canManageAlbum || !fileList || fileList.length === 0) return;
    setErrorMsg(null);
    setUploadSuccessMsg(null);
    setIsPreparingFiles(true);

    try {
      const files = Array.from(fileList).slice(0, 6);
      const nextItems: StagedUploadItem[] = [];
      for (const file of files) {
        const compressed = await compressImageToDataUrl(file);
        nextItems.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          dataUrl: compressed.dataUrl,
          title: (defaultSpotName || compressed.fileName || albumTitle).slice(0, 180),
          caption: '',
          spotId: defaultSpotId || (spotOptions?.[0]?.id ?? ''),
        });
      }
      setStagedItems((prev) => [...prev, ...nextItems].slice(0, 6));
      setShowUploadPanel(true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดในการเตรียมไฟล์รูปภาพ');
    } finally {
      setIsPreparingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleSaveUploads = async () => {
    if (stagedItems.length === 0) return;
    if (!effectiveUser || !canManageAlbum) {
      setErrorMsg('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถอัปโหลดภาพและเขียนคำบรรยายได้');
      return;
    }
    if (!effectiveUser.emailVerified) {
      setErrorMsg('บัญชีผู้ดูแลระบบยังไม่ได้ยืนยันอีเมล จึงยังไม่สามารถอัปโหลดรูปได้');
      return;
    }
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มสำหรับวันนี้แล้ว ยังไม่สามารถอัปโหลดรูปใหม่ได้');
      return;
    }

    setIsSavingUpload(true);
    setErrorMsg(null);
    let savedCount = 0;
    let lastCreatedId = '';

    try {
      const uploaderName = (
        effectiveUser.displayName ||
        effectiveUser.email?.split('@')[0] ||
        'ATC Admin'
      )
        .trim()
        .slice(0, 120);

      for (const item of stagedItems) {
        const chosenSpot = spotOptions?.find((s) => s.id === item.spotId) || null;
        const cleanSpotId = (item.spotId || defaultSpotId || '')
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 80);
        const cleanSpotName = (chosenSpot?.name || defaultSpotName || '').trim().slice(0, 200);
        const cleanTitle =
          (item.title || cleanSpotName || albumTitle).trim().slice(0, 200) ||
          albumTitle.slice(0, 200);
        const cleanCaption = item.caption.trim().slice(0, 500);

        const payload = {
          uid: effectiveUser.uid,
          uploaderName,
          albumCategory,
          albumKey: albumKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80),
          spotId: cleanSpotId || null,
          spotName: cleanSpotName || null,
          title: cleanTitle,
          caption: cleanCaption || null,
          imageDataUrl: item.dataUrl,
          createdAt: serverTimestamp(),
        };

        const docRef = await addDoc(collection(db, 'showcasePhotos'), payload);
        lastCreatedId = docRef.id;
        savedCount += 1;
      }

      setStagedItems([]);
      setUploadSuccessMsg(
        `อัปโหลดและบันทึกภาพพร้อมคำบรรยาย ${savedCount} รายการเข้าสู่อัลบั้มเรียบร้อยแล้ว`
      );
      setShowUploadPanel(false);
      setActiveIndex(0);
      if (lastCreatedId && onUploadedPhoto) {
        onUploadedPhoto(lastCreatedId);
      }
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มสำหรับวันนี้แล้ว');
      } else {
        try {
          handleFirestoreError(err, OperationType.CREATE, 'showcasePhotos');
        } catch (wrappedErr) {
          console.error(wrappedErr);
          setErrorMsg('ไม่สามารถบันทึกรูปภาพได้ (เฉพาะ Admin ที่มีสิทธิ์เท่านั้น)');
        }
      }
    } finally {
      setIsSavingUpload(false);
    }
  };

  const handleStartEditCaption = (photo: AlbumPhotoEntry) => {
    if (!canManageAlbum || photo.sourceType !== 'user') return;
    setEditingPhotoId(photo.id);
    setEditTitle(photo.title || '');
    setEditCaption(photo.caption || '');
    setConfirmDeleteId(null);
    setErrorMsg(null);
    setUploadSuccessMsg(null);
  };

  const handleSaveCaptionEdit = async (photo: AlbumPhotoEntry) => {
    if (!canManageAlbum || photo.sourceType !== 'user') return;
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลเต็มสำหรับวันนี้แล้ว');
      return;
    }

    const cleanTitle = editTitle.trim().slice(0, 200);
    if (!cleanTitle) {
      setErrorMsg('กรุณาระบุหัวข้อภาพหรือชื่อกิจกรรม');
      return;
    }

    setIsSavingEdit(true);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'showcasePhotos', photo.id), {
        title: cleanTitle,
        caption: editCaption.trim().slice(0, 500) || null,
        updatedAt: serverTimestamp(),
      });
      setEditingPhotoId(null);
      setUploadSuccessMsg('อัปเดตหัวข้อและคำบรรยายกิจกรรมเรียบร้อยแล้ว');
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลเต็มสำหรับวันนี้แล้ว');
      } else {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `showcasePhotos/${photo.id}`);
        } catch (wrappedErr) {
          console.error(wrappedErr);
          setErrorMsg('ไม่สามารถบันทึกการแก้ไขคำบรรยายได้');
        }
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeletePhoto = async (photo: AlbumPhotoEntry) => {
    if (!canManageAlbum || photo.sourceType !== 'user') return;
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลเต็มสำหรับวันนี้แล้ว');
      return;
    }

    setDeletingId(photo.id);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'showcasePhotos', photo.id));
      setConfirmDeleteId(null);
      setEditingPhotoId(null);
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลเต็มสำหรับวันนี้แล้ว');
      } else {
        try {
          handleFirestoreError(err, OperationType.DELETE, `showcasePhotos/${photo.id}`);
        } catch (wrappedErr) {
          console.error(wrappedErr);
          setErrorMsg('ไม่สามารถลบรูปภาพได้ (เฉพาะ Admin เท่านั้น)');
        }
      }
    } finally {
      setDeletingId(null);
    }
  };

  const activityPhotoCount = safePhotos.filter((p) => p.sourceType === 'user').length;

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[9998] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={`อัลบั้มรูปภาพและกิจกรรม ${albumTitle}`}
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full h-[100dvh] sm:h-[94dvh] sm:max-h-[94dvh] sm:max-w-6xl bg-white sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        >
          {/* Modal Header */}
          <div className="px-4 sm:px-6 py-3 sm:py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0 border-b border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  อัลบั้มภาพ &amp; กิจกรรม ({safePhotos.length} ภาพ · บันทึกโดยทีมงาน {activityPhotoCount} ภาพ)
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                {albumTitle}
              </h3>
              {albumSubtitle && (
                <p className="text-[11px] text-slate-300 truncate">{albumSubtitle}</p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canManageAlbum ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowUploadPanel((prev) => !prev);
                    setEditingPhotoId(null);
                    setErrorMsg(null);
                    setUploadSuccessMsg(null);
                  }}
                  className={cn(
                    'px-3 sm:px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                    showUploadPanel
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                  )}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{showUploadPanel ? 'กลับไปดูอัลบั้ม' : 'อัปโหลดรูป & เขียนคำบรรยาย'}</span>
                </button>
              ) : (
                <span className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-white/10 text-slate-200 text-[11px] font-semibold items-center gap-1.5 whitespace-nowrap">
                  <Eye className="w-3.5 h-3.5 text-emerald-300" />
                  <span>สำหรับผู้โดยสาร · ชมภาพและกิจกรรม</span>
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดอัลบั้ม"
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>ปิด</span>
              </button>
            </div>
          </div>

          {/* Alerts */}
          {(errorMsg || uploadSuccessMsg) && (
            <div className="px-4 sm:px-6 pt-3 shrink-0">
              {errorMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="text-red-500 hover:text-red-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {uploadSuccessMsg && !errorMsg && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{uploadSuccessMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 pb-8 space-y-5">
            {canManageAlbum && showUploadPanel ? (
              /* Admin-only Upload & Caption Writing Workspace */
              <div className="space-y-5">
                <div className="rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-5 sm:p-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-md shadow-indigo-200">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm sm:text-base font-black text-slate-900">
                      อัปโหลดรูปภาพและเขียนคำบรรยายกิจกรรม ({albumTitle})
                    </h4>
                    <p className="text-xs text-slate-600 max-w-xl mx-auto">
                      เฉพาะผู้ดูแลระบบ (Admin) สามารถเพิ่มภาพถ่ายพร้อมคำบรรยายกิจกรรมเพื่อให้ผู้โดยสารรับชมและติดตามความเคลื่อนไหวของบริการได้
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleFilesChosen(e.target.files)}
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleFilesChosen(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isPreparingFiles || isSavingUpload}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {isPreparingFiles ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ImageIcon className="w-4 h-4" />
                      )}
                      <span>เลือกรูปจากเครื่อง / แกลเลอรี</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isPreparingFiles || isSavingUpload}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Camera className="w-4 h-4 text-emerald-600" />
                      <span>ถ่ายภาพจากกล้อง</span>
                    </button>
                  </div>
                </div>

                {/* Staged Preview & Caption Editor List */}
                {stagedItems.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-xs sm:text-sm font-black text-slate-900">
                        รูปภาพที่เตรียมอัปโหลด ({stagedItems.length}/6)
                      </h5>
                      <button
                        type="button"
                        onClick={() => setStagedItems([])}
                        className="text-xs font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        ล้างรายการทั้งหมด
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {stagedItems.map((item) => (
                        <div
                          key={item.localId}
                          className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex gap-3 items-start"
                        >
                          <img
                            src={item.dataUrl}
                            alt={item.title}
                            className="w-24 h-24 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-900"
                          />
                          <div className="flex-1 min-w-0 space-y-2">
                            <input
                              type="text"
                              value={item.title}
                              maxLength={180}
                              onChange={(e) =>
                                setStagedItems((prev) =>
                                  prev.map((x) =>
                                    x.localId === item.localId
                                      ? { ...x, title: e.target.value }
                                      : x
                                  )
                                )
                              }
                              placeholder="หัวข้อกิจกรรม / ชื่อภาพ..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            {spotOptions && spotOptions.length > 0 && (
                              <select
                                value={item.spotId}
                                onChange={(e) =>
                                  setStagedItems((prev) =>
                                    prev.map((x) =>
                                      x.localId === item.localId
                                        ? { ...x, spotId: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              >
                                {spotOptions.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            <textarea
                              rows={3}
                              value={item.caption}
                              maxLength={500}
                              onChange={(e) =>
                                setStagedItems((prev) =>
                                  prev.map((x) =>
                                    x.localId === item.localId
                                      ? { ...x, caption: e.target.value }
                                      : x
                                  )
                                )
                              }
                              placeholder="เขียนคำบรรยายกิจกรรม / รายละเอียดสำหรับผู้โดยสาร..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setStagedItems((prev) =>
                                prev.filter((x) => x.localId !== item.localId)
                              )
                            }
                            aria-label="ลบรูปนี้ออกจากคิว"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setShowUploadPanel(false)}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveUploads}
                        disabled={isSavingUpload}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-md shadow-emerald-100"
                      >
                        {isSavingUpload ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>
                          {isSavingUpload
                            ? 'กำลังบันทึกลงอัลบั้ม...'
                            : `บันทึกรูปและคำบรรยาย (${stagedItems.length})`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : activePhoto ? (
              /* Lightbox Gallery & Activity Caption View (View-only for passengers, Editable for Admin) */
              <div className="space-y-4">
                {/* Lightbox Stage */}
                <div className="relative rounded-2xl bg-slate-950 overflow-hidden border border-slate-200 flex items-center justify-center min-h-[240px] sm:min-h-[360px] max-h-[48dvh] sm:max-h-[54dvh]">
                  <img
                    src={activePhoto.src}
                    alt={activePhoto.title}
                    referrerPolicy="no-referrer"
                    className="max-h-[48dvh] sm:max-h-[54dvh] w-full object-contain select-none"
                  />

                  {safePhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIndex(
                            (prev) => (prev - 1 + safePhotos.length) % safePhotos.length
                          );
                          setConfirmDeleteId(null);
                          setEditingPhotoId(null);
                        }}
                        aria-label="ภาพก่อนหน้า"
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-sm transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIndex((prev) => (prev + 1) % safePhotos.length);
                          setConfirmDeleteId(null);
                          setEditingPhotoId(null);
                        }}
                        aria-label="ภาพถัดไป"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-sm transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}

                  {/* Counter */}
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-mono tabular-nums backdrop-blur-sm border border-white/15">
                    {activeIndex + 1} / {safePhotos.length}
                  </div>
                </div>

                {/* Activity Description, Caption & Admin Actions Bar */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {canManageAlbum && editingPhotoId === activePhoto.id ? (
                    <div className="w-full space-y-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          หัวข้อกิจกรรม / ชื่อภาพ
                        </label>
                        <input
                          type="text"
                          value={editTitle}
                          maxLength={200}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="ระบุหัวข้อกิจกรรมหรือชื่อภาพ..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          คำบรรยายกิจกรรม (สำหรับผู้โดยสารอ่าน)
                        </label>
                        <textarea
                          rows={3}
                          value={editCaption}
                          maxLength={500}
                          onChange={(e) => setEditCaption(e.target.value)}
                          placeholder="เขียนคำบรรยายกิจกรรม / รายละเอียดการบริการ..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPhotoId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveCaptionEdit(activePhoto)}
                          disabled={isSavingEdit}
                          className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {isSavingEdit ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>บันทึกคำบรรยาย</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1',
                              activePhoto.sourceType === 'user'
                                ? 'text-indigo-700'
                                : activePhoto.sourceType === 'google_place'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                            )}
                          >
                            <Camera className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {activePhoto.sourceType === 'user'
                                ? 'กิจกรรมและภาพอัปเดตโดยทีมงาน ATC'
                                : activePhoto.sourceType === 'google_place'
                                ? 'ภาพสถานที่จริงจาก Google Maps'
                                : 'ภาพมาตรฐานแนะนำบริการ'}
                            </span>
                          </span>
                          {activePhoto.spotName && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-slate-600 truncate">
                                {activePhoto.spotName}
                              </span>
                            </>
                          )}
                        </div>

                        <h4 className="text-sm sm:text-base font-black text-slate-900 break-words">
                          {activePhoto.title}
                        </h4>

                        {activePhoto.caption && (
                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">
                            {activePhoto.caption}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                          {activePhoto.sourceType === 'user' && activePhoto.uploaderName && (
                            <span className="inline-flex items-center gap-1 font-medium">
                              <UserIcon className="w-3 h-3 text-indigo-500" />
                              อัปเดตโดย: {activePhoto.uploaderName}
                            </span>
                          )}
                          {activePhoto.attribution && (
                            <span>
                              Credit:{' '}
                              {activePhoto.attribution.uri ? (
                                <a
                                  href={activePhoto.attribution.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline hover:text-slate-900"
                                >
                                  {activePhoto.attribution.displayName}
                                </a>
                              ) : (
                                activePhoto.attribution.displayName
                              )}
                            </span>
                          )}
                          {activePhoto.googleMapsUri && (
                            <a
                              href={activePhoto.googleMapsUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 underline hover:text-slate-900"
                            >
                              <span>ดูบน Google Maps</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Admin-only Edit Caption & Delete Controls */}
                      {canManageAlbum && activePhoto.sourceType === 'user' && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditCaption(activePhoto)}
                            className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>แก้ไขคำบรรยาย</span>
                          </button>

                          {confirmDeleteId === activePhoto.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDeletePhoto(activePhoto)}
                                disabled={deletingId === activePhoto.id}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                {deletingId === activePhoto.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                                <span>ยืนยันลบรูป</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(activePhoto.id)}
                              className="px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ลบรูปนี้</span>
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Album Grid Thumbnails */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-700">
                      ภาพกิจกรรมทั้งหมดในอัลบั้ม ({safePhotos.length})
                    </p>
                    {canManageAlbum && (
                      <button
                        type="button"
                        onClick={() => setShowUploadPanel(true)}
                        className="text-xs font-bold text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>+ เพิ่มรูป &amp; กิจกรรม</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                    {safePhotos.map((photo, idx) => {
                      const isCurrent = idx === activeIndex;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => {
                            setActiveIndex(idx);
                            setConfirmDeleteId(null);
                            setEditingPhotoId(null);
                          }}
                          className={cn(
                            'group relative aspect-[4/3] rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-slate-900 text-left',
                            isCurrent
                              ? 'border-indigo-600 ring-2 ring-indigo-200 shadow-md'
                              : 'border-slate-200 hover:border-slate-400 opacity-85 hover:opacity-100'
                          )}
                        >
                          <img
                            src={photo.src}
                            alt={photo.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-center"
                          />
                          <div className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-slate-950/90 to-transparent">
                            <p className="text-[10px] font-semibold text-white truncate">
                              {photo.title}
                            </p>
                          </div>
                        </button>
                      );
                    })}

                    {/* Admin-only Add Photo Tile */}
                    {canManageAlbum && (
                      <button
                        type="button"
                        onClick={() => setShowUploadPanel(true)}
                        className="aspect-[4/3] rounded-xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/50 hover:bg-indigo-50 flex flex-col items-center justify-center gap-1 text-indigo-700 transition-colors cursor-pointer p-2"
                      >
                        <ImagePlus className="w-5 h-5" />
                        <span className="text-[11px] font-bold text-center leading-tight">
                          เพิ่มรูป &amp; กิจกรรม
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-bold text-slate-600">
                  ยังไม่มีภาพกิจกรรมในอัลบั้มนี้
                </p>
                {canManageAlbum && (
                  <button
                    type="button"
                    onClick={() => setShowUploadPanel(true)}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>อัปโหลดรูปแรกเข้าอัลบั้ม</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer Close Bar */}
          <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <span className="text-[11px] font-medium text-slate-500 truncate">
              {canManageAlbum ? 'โหมดผู้ดูแลระบบ: เพิ่ม แก้ไข และจัดเรียงอัลบั้มได้' : 'สำหรับผู้โดยสาร · ชมภาพสถานที่และกิจกรรม'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>ปิดหน้าต่าง</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
