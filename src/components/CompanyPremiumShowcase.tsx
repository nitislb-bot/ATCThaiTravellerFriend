import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  CalendarCheck,
  Camera,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileSpreadsheet,
  ImagePlus,
  Images,
  MapPin,
  Plane,
  Share2,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { db } from '../firebase';
import { SUPER_ADMINS } from '../constants';
import { ShowcasePhoto } from '../types';
import { cn, isQuotaError, markWriteQuotaExceeded } from '../lib/utils';
import GoogleFormPassengerModal from './GoogleFormPassengerModal';
import PhotoAlbumModal, { AlbumPhotoEntry } from './PhotoAlbumModal';
import RanongWellnessShowcase from './RanongWellnessShowcase';
import type { SelectedTravelDestination } from './ThailandSafetyShowcase';

import heroPremiumFleetPhoto from '../assets/images/hero_premium_fleet_1795652644971.jpg';
import executiveCabinPhoto from '../assets/images/executive_cabin_safety_1795652646502.jpg';
import safeJourneyProtocolPhoto from '../assets/images/safe_journey_protocol_1795583123834.jpg';

interface FleetClassItem {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  passengers: string;
  luggage: string;
  recommendedFor: string;
}

const FLEET_CLASSES: FleetClassItem[] = [
  {
    id: 'sedan',
    code: '01',
    name: 'Executive Premium Sedan',
    subtitle: 'รถยนต์ผู้บริหารระดับพรีเมี่ยม ห้องโดยสารเงียบ นุ่มนวล',
    passengers: '1–3 ท่าน',
    luggage: '1–3 ใบ',
    recommendedFor: 'รับ-ส่งสนามบิน ผู้บริหาร และภารกิจเร่งด่วนในเมือง',
  },
  {
    id: 'vip-van',
    code: '02',
    name: 'VIP Executive Cabin Van',
    subtitle: 'รถตู้ VIP เบาะกัปตันซีท ปรับเอนไฟฟ้า พร้อมพื้นที่วางขา',
    passengers: '4–10 ท่าน',
    luggage: '4–10 ใบ',
    recommendedFor: 'เดินทางเป็นคณะ ครอบครัว หรือทริปท่องเที่ยวต่างจังหวัด',
  },
  {
    id: 'charter',
    code: '03',
    name: 'Multi-Drop Group Charter',
    subtitle: 'จัดสรรขบวนรถเฉพาะกิจสำหรับทีมงานและหลายจุดส่ง',
    passengers: '11–32 ท่าน',
    luggage: 'รองรับเต็มพิกัด',
    recommendedFor: 'งานสัมมนา ทัศนศึกษา และเส้นทางรับ-ส่งมากกว่า 1 จุด',
  },
];

const SAFETY_STANDARDS = [
  {
    code: '01',
    title: 'ตรวจสภาพรถยนต์พรีเมี่ยม 100% ก่อนออกเดินทาง',
    description:
      'ตรวจเช็กระบบเบรก ยาง ความสะอาดห้องโดยสาร และอุปกรณ์ฉุกเฉินตามรอบทุกเที่ยวบริการ',
  },
  {
    code: '02',
    title: 'พนักงานขับรถมืออาชีพ ผ่านการอบรม Defensive Driving',
    description:
      'คัดกรองประวัติ พักผ่อนเพียงพอก่อนปฏิบัติงาน ปฏิบัติตามวินัยจราจรและความเร็วปลอดภัยอย่างเคร่งครัด',
  },
  {
    code: '03',
    title: 'ติดตามพิกัด GPS แบบเรียลไทม์ พร้อมแจ้งเตือนล่วงหน้า 5 นาที',
    description:
      'ผู้โดยสารตรวจสอบตำแหน่งรถบนแผนที่สดในตั๋วของตนเองได้ตลอดเส้นทาง อัปเดตตำแหน่งต่อเนื่อง',
  },
  {
    code: '04',
    title: 'นัดหมายและเสนอราคาที่โปร่งใส ดูแลตลอด 24 ชั่วโมง',
    description:
      'กำหนดจุดรับ-ส่งได้หลายจุด ระบุจำนวนผู้โดยสารและสัมภาระล่วงหน้า พร้อมทีมแอดมินประสานงานทันที',
  },
];

export default function CompanyPremiumShowcase({
  onBookNow,
  onExploreTourism,
  onViewTickets,
  onOpenRegistrationPortal,
  currentUser,
  isAdmin = false,
  onSignIn,
}: {
  onBookNow: (destination?: SelectedTravelDestination) => void;
  onExploreTourism: () => void;
  onViewTickets: () => void;
  onOpenRegistrationPortal?: (track: 'passenger' | 'driver') => void;
  currentUser?: User | null;
  isAdmin?: boolean;
  onSignIn?: () => void;
}) {
  const [selectedFleetId, setSelectedFleetId] = useState<string>('vip-van');
  const [imgError, setImgError] = useState<Record<string, boolean>>({});
  const [copiedTrack, setCopiedTrack] = useState<'passenger' | 'driver' | null>(null);
  const [isGoogleFormModalOpen, setIsGoogleFormModalOpen] = useState(false);

  const canManageShowcase = Boolean(
    currentUser &&
      (isAdmin ||
        (currentUser.email &&
          SUPER_ADMINS.includes(currentUser.email.toLowerCase().trim())))
  );

  const [activityUploadedPhotos, setActivityUploadedPhotos] = useState<ShowcasePhoto[]>([]);
  const [heroPhotoIndex, setHeroPhotoIndex] = useState(0);
  const [heroAlbumModal, setHeroAlbumModal] = useState<{
    isOpen: boolean;
    mode: 'view' | 'upload';
    initialIndex: number;
  }>({ isOpen: false, mode: 'view', initialIndex: 0 });

  const [fleetUploadedPhotos, setFleetUploadedPhotos] = useState<ShowcasePhoto[]>([]);
  const [fleetPhotoIndex, setFleetPhotoIndex] = useState(0);
  const [fleetAlbumModal, setFleetAlbumModal] = useState<{
    isOpen: boolean;
    mode: 'view' | 'upload';
    initialIndex: number;
  }>({ isOpen: false, mode: 'view', initialIndex: 0 });

  useEffect(() => {
    const q = query(
      collection(db, 'showcasePhotos'),
      where('albumCategory', 'in', ['fleet', 'activity'])
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as ShowcasePhoto[];
        items.sort((a, b) => {
          const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });
        setActivityUploadedPhotos(items.filter((i) => i.albumCategory === 'activity'));
        setFleetUploadedPhotos(items.filter((i) => i.albumCategory === 'fleet'));
      },
      (err) => {
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
        } else {
          console.warn('Showcase photos listener warning:', err);
        }
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setFleetPhotoIndex(0);
  }, [selectedFleetId]);

  const heroActivityAlbumPhotos: AlbumPhotoEntry[] = useMemo(() => {
    const uploadedEntries: AlbumPhotoEntry[] = activityUploadedPhotos.map((p) => ({
      id: p.id || `activity-${p.title}`,
      src: p.imageDataUrl,
      title: p.title,
      caption: p.caption || null,
      sourceType: 'user',
      spotId: p.spotId || 'hero-activity',
      spotName: p.spotName || 'กิจกรรมและบริการ ATC Transportation',
      uploaderName: p.uploaderName,
      uid: p.uid,
      createdAt: p.createdAt,
    }));

    const bundledHeroDefaults: AlbumPhotoEntry[] = [
      {
        id: 'default-hero-dispatch',
        src: heroPremiumFleetPhoto,
        title: 'พร้อมรับ-ส่งตรงเวลา ด้วยรถพรีเมี่ยมมาตรฐานบริษัท',
        caption:
          'Pre-Trip Certified · GPS Monitored — กิจกรรมต้อนรับผู้โดยสารและดูแลการเดินทางตลอด 24 ชั่วโมง',
        sourceType: 'default',
        spotName: 'กิจกรรมและบริการ ATC Transportation',
      },
      {
        id: 'default-hero-cabin',
        src: executiveCabinPhoto,
        title: 'มาตรฐานห้องโดยสาร VIP สะดวกสบายตลอดเส้นทาง',
        caption: 'ทำความสะอาดและฆ่าเชื้อห้องโดยสารทุกครั้งก่อนออกเดินทางให้บริการ',
        sourceType: 'default',
        spotName: 'Executive Cabin Comfort',
      },
      {
        id: 'default-hero-safety',
        src: safeJourneyProtocolPhoto,
        title: 'กิจกรรมตรวจเช็กสภาพรถและความปลอดภัยก่อนออกเดินทาง',
        caption: 'Defensive Driving & F.L.O.W.E.R.S Inspection ทุกเที่ยวบริการ',
        sourceType: 'default',
        spotName: 'Safety Academy & Pre-Trip Check',
      },
    ];

    return [...uploadedEntries, ...bundledHeroDefaults];
  }, [activityUploadedPhotos]);

  const activeHeroPhoto =
    heroActivityAlbumPhotos[heroPhotoIndex % heroActivityAlbumPhotos.length] ||
    heroActivityAlbumPhotos[0];

  const openHeroAlbum = (mode: 'view' | 'upload') => {
    const safeMode = canManageShowcase ? mode : 'view';
    setHeroAlbumModal({
      isOpen: true,
      mode: safeMode,
      initialIndex: heroPhotoIndex % heroActivityAlbumPhotos.length,
    });
  };

  const selectedFleet =
    FLEET_CLASSES.find((f) => f.id === selectedFleetId) || FLEET_CLASSES[0];

  const fleetAlbumPhotos: AlbumPhotoEntry[] = useMemo(() => {
    const matchingUploads: AlbumPhotoEntry[] = fleetUploadedPhotos
      .filter((p) => p.albumKey === selectedFleet.id)
      .map((p) => ({
        id: p.id || `upload-${p.title}`,
        src: p.imageDataUrl,
        title: p.title,
        caption: p.caption || null,
        sourceType: 'user',
        spotId: p.spotId || null,
        spotName: p.spotName || selectedFleet.name,
        uploaderName: p.uploaderName,
        uid: p.uid,
        createdAt: p.createdAt,
      }));

    const bundledDefaults: AlbumPhotoEntry[] = [
      {
        id: `default-${selectedFleet.id}-cabin`,
        src: executiveCabinPhoto,
        title: `${selectedFleet.name} · ห้องโดยสารมาตรฐานพรีเมี่ยม`,
        caption: selectedFleet.subtitle,
        sourceType: 'default',
        spotName: selectedFleet.name,
      },
      {
        id: `default-${selectedFleet.id}-fleet`,
        src: heroPremiumFleetPhoto,
        title: 'ขบวนรถผู้บริหาร ATC Transportation',
        caption: 'ตรวจเช็กสภาพรถและมาตรฐานความสะอาดก่อนออกเดินทางทุกเที่ยว',
        sourceType: 'default',
        spotName: selectedFleet.name,
      },
      {
        id: `default-${selectedFleet.id}-safety`,
        src: safeJourneyProtocolPhoto,
        title: 'มาตรฐานความปลอดภัยก่อนออกปฏิบัติงาน',
        caption: 'Pre-Trip Certified · Defensive Driving & F.L.O.W.E.R.S Inspection',
        sourceType: 'default',
        spotName: selectedFleet.name,
      },
    ];

    return [...matchingUploads, ...bundledDefaults];
  }, [fleetUploadedPhotos, selectedFleet]);

  const activeFleetPhoto =
    fleetAlbumPhotos[fleetPhotoIndex % fleetAlbumPhotos.length] || fleetAlbumPhotos[0];

  const openFleetAlbum = (mode: 'view' | 'upload') => {
    const safeMode = canManageShowcase ? mode : 'view';
    setFleetAlbumModal({
      isOpen: true,
      mode: safeMode,
      initialIndex: fleetPhotoIndex % fleetAlbumPhotos.length,
    });
  };

  const handleShareExternalLink = async (track: 'passenger' | 'driver') => {
    const shareUrl = `${window.location.origin}/?tab=register&page=portal&track=${track}`;
    const shareTitle =
      track === 'passenger'
        ? 'ลงทะเบียนผู้โดยสาร ATC Transportation (ข้อมูลการเดินทางระหว่างประเทศ)'
        : 'สมัครอบรมพนักงานขับรถ ATC Transportation (Defensive Driving · F.L.O.W.E.R.S · 16-Hour Rule)';

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else if (typeof navigator.share === 'function') {
        await navigator.share({ title: shareTitle, url: shareUrl });
      }
      setCopiedTrack(track);
      setTimeout(() => {
        setCopiedTrack((prev) => (prev === track ? null : prev));
      }, 2500);
    } catch {
      try {
        if (typeof navigator.share === 'function') {
          await navigator.share({ title: shareTitle, url: shareUrl });
        }
      } catch {
        // user cancelled share sheet
      }
    }
  };

  return (
    <section
      aria-label="ATC Transportation แนะนำบริษัทและมาตรฐานความปลอดภัยการเดินทางด้วยรถยนต์พรีเมี่ยม"
      className="w-full max-w-2xl lg:max-w-6xl my-2 sm:my-4 space-y-6"
    >
      {/* Hero Section: Company Overview + Primary Booking CTA */}
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Narrative & CTA */}
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-700">
                <span>ATC Transportation</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-500">Executive Fleet & Safety-First Mobility</span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight leading-tight text-balance">
                บริการเดินทางด้วยรถยนต์พรีเมี่ยม มาตรฐานความปลอดภัยระดับสากล
              </h2>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                <strong>ATC Transportation</strong> ผู้ให้บริการรถยนต์พรีเมี่ยมพร้อมพนักงานขับรถมืออาชีพ สำหรับการเดินทางติดต่อธุรกิจ รับ-ส่งสนามบิน และเดินทางทั่วประเทศไทย ดูแลทุกเที่ยววิ่งด้วยระบบติดตามพิกัดสดและมาตรการความปลอดภัยอย่างเข้มงวด
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onBookNow()}
                  className="px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-black inline-flex items-center gap-2 shadow-lg shadow-indigo-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <CalendarCheck className="w-4 h-4" />
                  <span>จองตั๋วเพื่อนัดหมายการเดินทาง</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onViewTickets}
                  className="px-4 py-3.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Ticket className="w-4 h-4 text-indigo-600" />
                  <span>ดูตั๋วของฉัน</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>ต้องการคำแนะนำเส้นทางท่องเที่ยวในประเทศ?</span>
                <button
                  type="button"
                  onClick={onExploreTourism}
                  className="font-bold text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  <span>เปิดหน้า 2: ข้อมูลท่องเที่ยวในประเทศ</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Dominant Hero Visual (CSS selector 3 target) */}
          <div className="lg:col-span-6 relative min-h-[260px] sm:min-h-[340px] lg:min-h-full bg-slate-900 overflow-hidden group">
            {!imgError.hero && activeHeroPhoto ? (
              <img
                src={activeHeroPhoto.src}
                alt={activeHeroPhoto.title}
                referrerPolicy="no-referrer"
                onClick={() => openHeroAlbum('view')}
                onError={() => {
                  if (
                    heroActivityAlbumPhotos.length > 1 &&
                    heroPhotoIndex < heroActivityAlbumPhotos.length - 1
                  ) {
                    setHeroPhotoIndex((prev) => prev + 1);
                  } else {
                    setImgError((prev) => ({ ...prev, hero: true }));
                  }
                }}
                title="คลิกเพื่อชมภาพกิจกรรมและรายละเอียดบริการ"
                className="w-full h-full object-cover object-center cursor-pointer transition-transform duration-300 group-hover:scale-[1.02]"
              />
            ) : (
              <div
                onClick={() => openHeroAlbum('view')}
                className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-800 flex items-center justify-center cursor-pointer"
              >
                <Car className="w-16 h-16 text-indigo-300/60" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent pointer-events-none" />

            {/* Top-right Controls: View Activity Album (All) + Upload & Caption (Admin only) */}
            <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-1.5 z-10">
              {heroActivityAlbumPhotos.length > 1 && (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/75 text-white backdrop-blur-sm border border-white/15">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeroPhotoIndex(
                        (prev) =>
                          (prev - 1 + heroActivityAlbumPhotos.length) %
                          heroActivityAlbumPhotos.length
                      );
                    }}
                    aria-label="ภาพกิจกรรมก่อนหน้า"
                    className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums px-1">
                    {(heroPhotoIndex % heroActivityAlbumPhotos.length) + 1}/
                    {heroActivityAlbumPhotos.length}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeroPhotoIndex(
                        (prev) => (prev + 1) % heroActivityAlbumPhotos.length
                      );
                    }}
                    aria-label="ภาพกิจกรรมถัดไป"
                    className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openHeroAlbum('view');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1.5 backdrop-blur-sm border border-white/15 transition-colors cursor-pointer"
              >
                <Images className="w-3.5 h-3.5 text-amber-300" />
                <span>ดูกิจกรรม ({heroActivityAlbumPhotos.length})</span>
              </button>

              {canManageShowcase && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openHeroAlbum('upload');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/95 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 backdrop-blur-sm border border-indigo-400/40 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>อัปโหลดรูป</span>
                </button>
              )}
            </div>

            <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-end justify-between gap-3 text-white pointer-events-none">
              <div className="space-y-0.5 min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1.5">
                  <Camera className="w-3 h-3 shrink-0" />
                  <span>
                    {activeHeroPhoto?.sourceType === 'user'
                      ? `กิจกรรมล่าสุด · ${activeHeroPhoto.uploaderName || 'ทีมงาน ATC'}`
                      : 'Pre-Trip Certified · GPS Monitored · คลิกชมภาพกิจกรรม'}
                  </span>
                </p>
                <p className="text-sm sm:text-base font-bold line-clamp-1">
                  {activeHeroPhoto?.title}
                </p>
                {activeHeroPhoto?.caption && (
                  <p className="text-xs text-slate-200/90 line-clamp-1">
                    {activeHeroPhoto.caption}
                  </p>
                )}
              </div>
              <span className="text-xs font-mono tabular-nums text-white/90 shrink-0">
                24/7 Dispatch
              </span>
            </div>
          </div>
        </div>

        {/* Full-Width Proof Strip below Hero */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-t border-slate-200 bg-slate-50/70">
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">100%</p>
            <p className="text-xs font-semibold text-slate-600">
              ตรวจเช็กสภาพรถและความพร้อมพนักงานขับก่อนออกรถ
            </p>
          </div>
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">5 นาที</p>
            <p className="text-xs font-semibold text-slate-600">
              แจ้งเตือนอัตโนมัติล่วงหน้าก่อนรถเดินทางถึงจุดนัดรับ
            </p>
          </div>
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">1–32 ที่นั่ง</p>
            <p className="text-xs font-semibold text-slate-600">
              รองรับตั้งแต่รถเก๋งผู้บริหาร รถตู้ VIP จนถึงรถคณะ
            </p>
          </div>
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">6 ภูมิภาค</p>
            <p className="text-xs font-semibold text-slate-600">
              ครอบคลุมการเดินทางในเมืองและท่องเที่ยวทั่วไทย
            </p>
          </div>
        </div>
      </div>

      {/* Section 2: Safety Standards & Executive Fleet Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: 01-04 Editorial Safety Pillars */}
        <div className="lg:col-span-7 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-bold text-indigo-700">
              Safety Protocol & Service Capabilities
            </p>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight text-balance">
              มาตรฐานความปลอดภัยที่ดูแลคุณในทุกกิโลเมตร
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              ทุกขั้นตอนการบริการออกแบบเพื่อให้ผู้โดยสารมั่นใจทั้งความสะดวกสบาย ความตรงต่อเวลา และความปลอดภัยตลอดเส้นทาง
            </p>
          </div>

          <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
            {SAFETY_STANDARDS.map((item) => (
              <div key={item.code} className="py-4 flex items-start gap-4">
                <span className="text-sm font-mono font-bold text-indigo-600 tabular-nums pt-0.5 shrink-0">
                  {item.code}.
                </span>
                <div className="space-y-1">
                  <h4 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>รองรับการจองล่วงหน้า การเรียกรถด่วน และจุดลงรถหลายจุด</span>
            </div>
            <button
              type="button"
              onClick={() => onBookNow()}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>เริ่มกรอกตั๋วจองรถ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Premium Cabin & Fleet Selector */}
        <div className="lg:col-span-5 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden flex flex-col justify-between">
          <div>
            <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden group">
              {!imgError.cabin && activeFleetPhoto ? (
                <img
                  src={activeFleetPhoto.src}
                  alt={activeFleetPhoto.title}
                  referrerPolicy="no-referrer"
                  onClick={() => openFleetAlbum('view')}
                  onError={() => {
                    if (fleetAlbumPhotos.length > 1 && fleetPhotoIndex < fleetAlbumPhotos.length - 1) {
                      setFleetPhotoIndex((prev) => prev + 1);
                    } else {
                      setImgError((prev) => ({ ...prev, cabin: true }));
                    }
                  }}
                  title="คลิกเพื่อเปิดดูอัลบั้มรูปภาพรถและห้องโดยสาร"
                  className="w-full h-full object-cover object-center cursor-pointer transition-transform duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <div
                  onClick={() => openFleetAlbum('view')}
                  className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center cursor-pointer"
                >
                  <Users className="w-12 h-12 text-amber-300/60" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent pointer-events-none" />

              {/* Top-right Album & Upload Controls */}
              <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-1.5 z-10">
                {fleetAlbumPhotos.length > 1 && (
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/75 text-white backdrop-blur-sm border border-white/15">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFleetPhotoIndex(
                          (prev) => (prev - 1 + fleetAlbumPhotos.length) % fleetAlbumPhotos.length
                        );
                      }}
                      aria-label="ภาพรถก่อนหน้า"
                      className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono tabular-nums px-1">
                      {(fleetPhotoIndex % fleetAlbumPhotos.length) + 1}/{fleetAlbumPhotos.length}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFleetPhotoIndex((prev) => (prev + 1) % fleetAlbumPhotos.length);
                      }}
                      aria-label="ภาพรถถัดไป"
                      className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openFleetAlbum('view');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1.5 backdrop-blur-sm border border-white/15 transition-colors cursor-pointer"
                >
                  <Images className="w-3.5 h-3.5 text-amber-300" />
                  <span>ดูอัลบั้ม ({fleetAlbumPhotos.length})</span>
                </button>

                {canManageShowcase && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openFleetAlbum('upload');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600/95 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 backdrop-blur-sm border border-indigo-400/40 transition-colors cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>อัปโหลดรูป</span>
                  </button>
                )}
              </div>

              <div className="absolute bottom-3 left-4 right-4 text-white pointer-events-none">
                <p className="text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1.5">
                  <Camera className="w-3 h-3 shrink-0" />
                  <span>
                    {activeFleetPhoto?.sourceType === 'user'
                      ? `กิจกรรม & ภาพรถ · ${activeFleetPhoto.uploaderName || 'ทีมงาน ATC'}`
                      : 'Executive Cabin Comfort · คลิกที่ภาพเพื่อดูอัลบั้ม'}
                  </span>
                </p>
                <p className="text-sm sm:text-base font-bold line-clamp-1">
                  {activeFleetPhoto?.sourceType === 'user'
                    ? activeFleetPhoto.title
                    : 'เลือกระดับรถที่เหมาะกับจำนวนผู้โดยสารและสัมภาระ'}
                </p>
                {activeFleetPhoto?.sourceType === 'user' && activeFleetPhoto.caption && (
                  <p className="text-[11px] text-slate-200/90 line-clamp-1">
                    {activeFleetPhoto.caption}
                  </p>
                )}
              </div>
            </div>

            <div className="p-5 space-y-4">
              {/* Fleet Class Selector Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {FLEET_CLASSES.map((fleet) => (
                  <button
                    key={fleet.id}
                    type="button"
                    onClick={() => setSelectedFleetId(fleet.id)}
                    className={cn(
                      'flex-1 px-2.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap truncate',
                      fleet.id === selectedFleetId
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {fleet.code}. {fleet.id === 'sedan' ? 'Sedan' : fleet.id === 'vip-van' ? 'VIP Van' : 'Group'}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900">
                  {selectedFleet.name}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {selectedFleet.subtitle}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">รองรับผู้โดยสาร</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {selectedFleet.passengers}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">ความจุสัมภาระ</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {selectedFleet.luggage}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 pt-1">
                  <strong className="text-slate-800">เหมาะสำหรับ:</strong> {selectedFleet.recommendedFor}
                </p>
              </div>
            </div>
          </div>

          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {!imgError.safety ? (
                <img
                  src={safeJourneyProtocolPhoto}
                  alt="การตรวจสอบความพร้อมก่อนออกเดินทาง"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError((prev) => ({ ...prev, safety: true }))}
                  className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200"
                />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
              <span className="text-xs font-medium text-slate-600 truncate">
                แอดมินจัดรถตามจำนวนผู้โดยสารและสัมภาระจริง
              </span>
            </div>
            <button
              type="button"
              onClick={() => onBookNow()}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              นัดหมายรถ
            </button>
          </div>
        </div>
      </div>

      {/* Section 2.5: Ranong Wellness, Nature, Multicultural Heritage & UNN Airport Transfer */}
      <RanongWellnessShowcase
        onBookDestination={(dest) => onBookNow(dest)}
        currentUser={currentUser}
        isAdmin={isAdmin}
        onSignIn={onSignIn}
      />

      {/* Section 3: Clear Gateway to Page 2 (Domestic Tourism Options) */}
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-teal-700">
              หน้าที่ 2 · ตัวเลือกเส้นทางท่องเที่ยวในประเทศไทย
            </p>
            <h3 className="text-lg font-black text-slate-900 leading-snug">
              ยังไม่มีปลายทางในใจ? เลือกชมแหล่งท่องเที่ยวในประเทศทั้ง 6 ภาคเพื่อประกอบการตัดสินใจ
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              รวบรวมข้อมูลสถานที่ท่องเที่ยวยอดนิยมและลิงก์การท่องเที่ยวแห่งประเทศไทย (ททท.) ให้คุณเลือกจุดหมายที่ต้องการ แล้วกดส่งต่อเข้าหน้าจองเดินทางได้ทันที
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onExploreTourism}
            className="px-5 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 shadow-md shadow-teal-100 transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="w-4 h-4" />
            <span>ไปหน้าที่ 2: ข้อมูลท่องเที่ยวในประเทศ</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Section 4: Separated Registration Cards (Passenger Onboarding & Driver Safety Academy) + External Share */}
      {onOpenRegistrationPortal && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Passenger Registration (Separated) */}
          <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-indigo-200/80 shadow-xl p-6 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                  <Plane className="w-4 h-4" />
                  <span>01 · สำหรับผู้โดยสาร (Passenger Registration)</span>
                </span>
                <span className="text-[11px] font-mono font-semibold text-slate-400">
                  International Profile
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
                ลงทะเบียนโปรไฟล์ผู้โดยสาร (ข้อมูลการบินระหว่างประเทศ)
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                กรอกข้อมูลส่วนบุคคล หนังสือเดินทาง/บัตรประชาชน ผู้ติดต่อฉุกเฉิน และประเภทรถที่ต้องการ เพื่อเตรียมพร้อมก่อนจองตั๋วเดินทางกับ ATC Transportation
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenRegistrationPortal('passenger')}
                className="flex-1 sm:flex-initial px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-md shadow-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>ลงทะเบียนผู้โดยสาร</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setIsGoogleFormModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-200"
                title="สร้าง Google Form สำหรับผู้โดยสารระหว่างประเทศเพื่อให้กรอกข้อมูลและส่งลิงก์ได้สะดวก"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>สร้าง Google Form ให้ผู้โดยสารกรอก</span>
              </button>
            </div>
          </div>

          {/* Card 2: Driver Training & Assessment Registration (Separated) */}
          <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-emerald-200/80 shadow-xl p-6 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <Award className="w-4 h-4" />
                  <span>02 · สำหรับพนักงานขับรถ (Driver Academy)</span>
                </span>
                <span className="text-[11px] font-mono font-semibold text-slate-400">
                  Safety Certification
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
                สมัครฝึกอบรมและทดสอบเป็นพนักงานขับรถ ATC Team
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                เข้าศึกษาหลักสูตรขับขี่เชิงป้องกัน Defensive Driving 5 เทคนิค · การตรวจรถ F.L.O.W.E.R.S · กฎจำกัดเวลาขับขี่ 16 ชั่วโมง พร้อมทำแบบประเมินออนไลน์เพื่อสมัครงาน
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenRegistrationPortal('driver')}
                className="flex-1 sm:flex-initial px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-md shadow-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>สมัครอบรมพนักงานขับรถ</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleShareExternalLink('driver')}
                className={cn(
                  'px-3.5 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  copiedTrack === 'driver'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-200'
                )}
                title="คัดลอกลิงก์หน้าอบรมและสมัครพนักงานขับรถเพื่อส่งต่อให้บุคคลภายนอกกรอกข้อมูล"
              >
                {copiedTrack === 'driver' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>คัดลอกลิงก์อบรมคนขับแล้ว!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>แชร์ลิงก์ให้บุคคลภายนอก</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleFormPassengerModal
        isOpen={isGoogleFormModalOpen}
        onClose={() => setIsGoogleFormModalOpen(false)}
      />

      <PhotoAlbumModal
        isOpen={fleetAlbumModal.isOpen}
        onClose={() => setFleetAlbumModal((prev) => ({ ...prev, isOpen: false }))}
        albumTitle={`อัลบั้มภาพรถและห้องโดยสาร · ${selectedFleet.name}`}
        albumSubtitle={selectedFleet.subtitle}
        albumCategory="fleet"
        albumKey={selectedFleet.id}
        defaultSpotId={selectedFleet.id}
        defaultSpotName={selectedFleet.name}
        photos={fleetAlbumPhotos}
        initialIndex={fleetAlbumModal.initialIndex}
        initialMode={fleetAlbumModal.mode}
        currentUser={currentUser}
        isAdmin={canManageShowcase}
        onSignIn={onSignIn}
        onUploadedPhoto={() => setFleetPhotoIndex(0)}
      />

      <PhotoAlbumModal
        isOpen={heroAlbumModal.isOpen}
        onClose={() => setHeroAlbumModal((prev) => ({ ...prev, isOpen: false }))}
        albumTitle="อัลบั้มกิจกรรมและบริการ · ATC Transportation"
        albumSubtitle="ภาพบรรยากาศการให้บริการ กิจกรรมต้อนรับ และความพร้อมก่อนออกเดินทาง"
        albumCategory="activity"
        albumKey="hero-activity"
        defaultSpotId="hero-activity"
        defaultSpotName="กิจกรรมและบริการ ATC Transportation"
        photos={heroActivityAlbumPhotos}
        initialIndex={heroAlbumModal.initialIndex}
        initialMode={heroAlbumModal.mode}
        currentUser={currentUser}
        isAdmin={canManageShowcase}
        onSignIn={onSignIn}
        onUploadedPhoto={() => setHeroPhotoIndex(0)}
      />
    </section>
  );
}
