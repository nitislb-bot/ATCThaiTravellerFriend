import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Compass,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { cn } from '../lib/utils';

import thailandScenicBackdrop from '../assets/images/thailand_scenic_backdrop_1795583122353.jpg';
import thailandCoastalJourney from '../assets/images/thailand_coastal_journey_1795583122929.jpg';
import thailandCulturalHighlight from '../assets/images/thailand_cultural_highlight_1795583122993.jpg';
import safeJourneyProtocolPhoto from '../assets/images/safe_journey_protocol_1795583123834.jpg';

export interface RegionalDestinationSpot {
  id: string;
  name: string;
  province: string;
  highlight: string;
  lat: number;
  lng: number;
  tripScope: 'in_city' | 'outside_city';
}

export interface SelectedTravelDestination {
  label: string;
  regionLabel: string;
  province?: string;
  lat?: number;
  lng?: number;
  tripScope: 'in_city' | 'outside_city';
}

export interface ThailandHighlightScene {
  id: string;
  label: string;
  englishLabel: string;
  region: string;
  title: string;
  subtitle: string;
  image: string;
  tatPageUrl: string;
  destinations: RegionalDestinationSpot[];
}

export const THAILAND_HIGHLIGHT_SCENES: ThailandHighlightScene[] = [
  {
    id: 'north',
    label: 'ภาคเหนือ',
    englishLabel: 'Northern Thailand',
    region: 'ภาคเหนือ · Northern Thailand',
    title: 'มนต์เสน่ห์ขุนเขาและวัฒนธรรมล้านนา',
    subtitle:
      'สัมผัสอากาศบริสุทธิ์ ยอดดอยสูง และมรดกทางวัฒนธรรมล้านนา จากเชียงใหม่ถึงเชียงราย น่าน และแม่ฮ่องสอน',
    image: thailandCulturalHighlight,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'chiangmai',
        name: 'เชียงใหม่ (ดอยอินทนนท์ & เมืองเก่า)',
        province: 'จ.เชียงใหม่',
        highlight: 'ดอยสูงเสียดฟ้า วัดพระธาตุดอยสุเทพ และย่านนิมมาน',
        lat: 18.7883,
        lng: 98.9853,
        tripScope: 'outside_city',
      },
      {
        id: 'chiangrai',
        name: 'เชียงราย (วัดร่องขุ่น & ดอยแม่สลอง)',
        province: 'จ.เชียงราย',
        highlight: 'ศิลปะร่วมสมัยระดับโลก ไร่ชา และสามเหลี่ยมทองคำ',
        lat: 19.9105,
        lng: 99.8406,
        tripScope: 'outside_city',
      },
      {
        id: 'nan',
        name: 'น่าน (ปัว & ถนนลอยฟ้า)',
        province: 'จ.น่าน',
        highlight: 'เมืองเก่าน่ารัก วัดภูมินทร์ และทิวทัศน์ขุนเขา',
        lat: 18.7756,
        lng: 100.773,
        tripScope: 'outside_city',
      },
      {
        id: 'maehongson',
        name: 'แม่ฮ่องสอน (ปาย & ปางอุ๋ง)',
        province: 'จ.แม่ฮ่องสอน',
        highlight: 'สายหมอกยามเช้า อ่างเก็บน้ำปางอุ๋ง และหมู่บ้านรักไทย',
        lat: 19.302,
        lng: 97.9654,
        tripScope: 'outside_city',
      },
    ],
  },
  {
    id: 'northeast',
    label: 'ภาคอีสาน',
    englishLabel: 'Northeastern (Isan)',
    region: 'ภาคตะวันออกเฉียงเหนือ · Isan',
    title: 'อารยธรรมลุ่มน้ำโขงและธรรมชาติแกรนด์แคนยอน',
    subtitle:
      'ท่องเที่ยวผืนป่ามรดกโลกเขาใหญ่ ริมโขงเชียงคาน และมหัศจรรย์ทะเลบัวแดง พร้อมอาหารพื้นถิ่นอันเลื่องชื่อ',
    image: thailandScenicBackdrop,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'khaoyai',
        name: 'นครราชสีมา (อุทยานแห่งชาติเขาใหญ่)',
        province: 'จ.นครราชสีมา',
        highlight: 'ผืนป่ามรดกโลก น้ำตกเหวสุวัต และไร่องุ่นปากช่อง',
        lat: 14.4386,
        lng: 101.3723,
        tripScope: 'outside_city',
      },
      {
        id: 'loei',
        name: 'เลย (เชียงคาน & ภูกระดึง)',
        province: 'จ.เลย',
        highlight: 'ถนนคนเดินบ้านไม้เก่า ริมแม่น้ำโขง และทะเลหมอกภูทอก',
        lat: 17.8935,
        lng: 101.6536,
        tripScope: 'outside_city',
      },
      {
        id: 'udon',
        name: 'อุดรธานี (ทะเลบัวแดง & บ้านเชียง)',
        province: 'จ.อุดรธานี',
        highlight: 'ทุ่งดอกบัวแดงบานสะพรั่ง และแหล่งมรดกโลกบ้านเชียง',
        lat: 17.4138,
        lng: 102.7872,
        tripScope: 'outside_city',
      },
      {
        id: 'ubon',
        name: 'อุบลราชธานี (สามพันโบก & ผาแต้ม)',
        province: 'จ.อุบลราชธานี',
        highlight: 'แกรนด์แคนยอนเมืองไทย และจุดชมแสงแรกแห่งสยาม',
        lat: 15.2448,
        lng: 104.8473,
        tripScope: 'outside_city',
      },
    ],
  },
  {
    id: 'central',
    label: 'ภาคกลาง',
    englishLabel: 'Central Thailand',
    region: 'ภาคกลาง · Central Thailand',
    title: 'ศูนย์กลางประวัติศาสตร์ ลุ่มน้ำเจ้าพระยา และเมืองมรดกโลก',
    subtitle:
      'เยี่ยมชมความวิจิตรของพระบรมมหาราชวัง เมืองเก่าอยุธยา สายน้ำแควกาญจนบุรี และตลาดน้ำวิถีไทย',
    image: thailandCulturalHighlight,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'bangkok',
        name: 'กรุงเทพมหานคร (วัดพระแก้ว & เจ้าพระยา)',
        province: 'กรุงเทพฯ',
        highlight: 'วัดพระศรีรัตนศาสดาราม ย่านเยาวราช และแลนด์มาร์คริมน้ำ',
        lat: 13.75,
        lng: 100.4913,
        tripScope: 'outside_city',
      },
      {
        id: 'ayutthaya',
        name: 'พระนครศรีอยุธยา (อุทยานประวัติศาสตร์)',
        province: 'จ.พระนครศรีอยุธยา',
        highlight: 'โบราณสถานมรดกโลก วัดไชยวัฒนาราม และกุ้งแม่น้ำ',
        lat: 14.3532,
        lng: 100.5684,
        tripScope: 'outside_city',
      },
      {
        id: 'kanchanaburi',
        name: 'กาญจนบุรี (สะพานข้ามแม่น้ำแคว & เอราวัณ)',
        province: 'จ.กาญจนบุรี',
        highlight: 'น้ำตกเอราวัณ 7 ชั้น แพริมน้ำ และเส้นทางประวัติศาสตร์',
        lat: 14.0227,
        lng: 99.5328,
        tripScope: 'outside_city',
      },
      {
        id: 'sukhothai',
        name: 'สุโขทัย (อุทยานประวัติศาสตร์สุโขทัย)',
        province: 'จ.สุโขทัย',
        highlight: 'รุ่งอรุณแห่งความสุข เมืองมรดกโลก และงานศิลปะสุโขทัย',
        lat: 17.0156,
        lng: 99.7037,
        tripScope: 'outside_city',
      },
    ],
  },
  {
    id: 'east',
    label: 'ภาคตะวันออก',
    englishLabel: 'Eastern Thailand',
    region: 'ภาคตะวันออก · Eastern Coast',
    title: 'ทะเลสีคราม หมู่เกาะแสนสวย และสวนผลไม้เมืองร้อน',
    subtitle:
      'เดินทางสะดวกสู่พัทยา เกาะเสม็ด ชุมชนริมน้ำจันทบูร และหมู่เกาะช้าง-เกาะกูด พร้อมบริการรถรับส่งส่วนตัว',
    image: thailandCoastalJourney,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'pattaya',
        name: 'ชลบุรี (พัทยา & เกาะล้าน)',
        province: 'จ.ชลบุรี',
        highlight: 'หาดทรายขาว คาเฟ่ริมทะเล และกิจกรรมทางน้ำครบวงจร',
        lat: 12.9236,
        lng: 100.8825,
        tripScope: 'outside_city',
      },
      {
        id: 'rayong',
        name: 'ระยอง (เกาะเสม็ด & ทุ่งโปรงทอง)',
        province: 'จ.ระยอง',
        highlight: 'หาดทรายแก้ว น้ำใส และเส้นทางศึกษาธรรมชาติป่าชายเลน',
        lat: 12.5673,
        lng: 101.4547,
        tripScope: 'outside_city',
      },
      {
        id: 'chanthaburi',
        name: 'จันทบุรี (ริมน้ำจันทบูร & หาดคุ้งวิมาน)',
        province: 'จ.จันทบุรี',
        highlight: 'ถนนเลียบทะเลที่สวยที่สุดแห่งหนึ่ง และชุมชนเก่าริมน้ำ',
        lat: 12.6114,
        lng: 102.1039,
        tripScope: 'outside_city',
      },
      {
        id: 'trat',
        name: 'ตราด (เกาะช้าง & เกาะกูด)',
        province: 'จ.ตราด',
        highlight: 'สวรรค์แห่งทะเลตะวันออก น้ำทะเลใสระดับมรกต',
        lat: 12.0468,
        lng: 102.3177,
        tripScope: 'outside_city',
      },
    ],
  },
  {
    id: 'west',
    label: 'ภาคตะวันตก',
    englishLabel: 'Western Thailand',
    region: 'ภาคตะวันตก · Western Thailand',
    title: 'เมืองตากอากาศสุดคลาสสิกและผืนป่าตะวันตก',
    subtitle:
      'พักผ่อนชายหาดหัวหิน-ชะอำ สัมผัสไอเย็นหุบเขาสวนผึ้ง หรือผจญภัยน้ำตกทีลอซูอย่างอุ่นใจ',
    image: thailandCoastalJourney,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'huahin',
        name: 'ประจวบคีรีขันธ์ (หัวหิน & เขาสามร้อยยอด)',
        province: 'จ.ประจวบคีรีขันธ์',
        highlight: 'ชายหาดหัวหิน สถานีรถไฟคลาสสิก และถ้ำพระยานคร',
        lat: 12.5684,
        lng: 99.9577,
        tripScope: 'outside_city',
      },
      {
        id: 'phetchaburi',
        name: 'เพชรบุรี (ชะอำ & แก่งกระจาน)',
        province: 'จ.เพชรบุรี',
        highlight: 'ทะเลหมอกพะเนินทุ่ง พระนครคีรี และหาดชะอำ',
        lat: 12.8,
        lng: 99.9667,
        tripScope: 'outside_city',
      },
      {
        id: 'ratchaburi',
        name: 'ราชบุรี (สวนผึ้ง & ตลาดน้ำดำเนินสะดวก)',
        province: 'จ.ราชบุรี',
        highlight: 'รีสอร์ทท่ามกลางขุนเขา ธารน้ำร้อน และวิถีตลาดน้ำ',
        lat: 13.5283,
        lng: 99.8134,
        tripScope: 'outside_city',
      },
      {
        id: 'tak',
        name: 'ตาก (น้ำตกทีลอซู & แม่สอด)',
        province: 'จ.ตาก',
        highlight: 'น้ำตกหินปูนขนาดใหญ่ระดับโลกกลางเขตรักษาพันธุ์สัตว์ป่า',
        lat: 16.7167,
        lng: 98.5667,
        tripScope: 'outside_city',
      },
    ],
  },
  {
    id: 'south',
    label: 'ภาคใต้',
    englishLabel: 'Southern Thailand',
    region: 'ภาคใต้ · Southern Thailand',
    title: 'ไข่มุกอันดามัน อ่าวไทย และเสน่ห์หาดใหญ่-สงขลา',
    subtitle:
      'ออกเดินทางสู่ทะเลอันดามัน ภูเก็ต กระบี่ เกาะสมุย และสถานที่สำคัญในสงขลา-หาดใหญ่ ด้วยรถโดยสารมาตรฐาน ATC',
    image: thailandScenicBackdrop,
    tatPageUrl: 'https://thai.tourismthailand.org',
    destinations: [
      {
        id: 'ranong',
        name: 'ระนอง (น้ำพุร้อนรักษะวาริน · ภูเขาหญ้า · พหุวัฒนธรรม)',
        province: 'จ.ระนอง',
        highlight: 'เมืองน้ำแร่เพื่อสุขภาพ Wellness วัฒนธรรมไทยใต้-จีน-พม่า และรับส่งสนามบิน UNN',
        lat: 9.9537,
        lng: 98.6548,
        tripScope: 'outside_city',
      },
      {
        id: 'chumphon',
        name: 'ชุมพร (หาดทุ่งวัวแล่น · เขามัทรี · สนามบิน CJM)',
        province: 'จ.ชุมพร',
        highlight: 'ประตูสู่ภาคใต้ ชายหาดขาวเงียบสงบ จุดชมวิวอ่าวชุมพร และท่าเรือไปเกาะเต่า',
        lat: 10.5624,
        lng: 99.2712,
        tripScope: 'outside_city',
      },
      {
        id: 'phangnga',
        name: 'พังงา (เสม็ดนางชี · อ่าวพังงา · เขาหลัก)',
        province: 'จ.พังงา',
        highlight: 'จุดชมวิวอ่าวพังงา รีสอร์ทเขาหลัก เมืองเก่าตะกั่วป่า และท่าเรือสิมิลัน',
        lat: 8.2414,
        lng: 98.4455,
        tripScope: 'outside_city',
      },
      {
        id: 'phuket',
        name: 'ภูเก็ต (เมืองเก่าภูเก็ต · แหลมพรหมเทพ · สนามบิน HKT)',
        province: 'จ.ภูเก็ต',
        highlight: 'สถาปัตยกรรมชิโน-โปรตุกีส หาดป่าตอง-กะตะ และทะเลอันดามันระดับโลก',
        lat: 7.8804,
        lng: 98.3923,
        tripScope: 'outside_city',
      },
      {
        id: 'surat',
        name: 'สุราษฎร์ธานี (เขื่อนเชี่ยวหลาน · เขาสก · เกาะสมุย · สนามบิน URT)',
        province: 'จ.สุราษฎร์ธานี',
        highlight: 'กุ้ยหลินเมืองไทย อุทยานแห่งชาติเขาสก และท่าเรือดอนสักสู่เกาะสมุย-พะงัน',
        lat: 8.9722,
        lng: 98.8178,
        tripScope: 'outside_city',
      },
      {
        id: 'hatyai',
        name: 'สงขลา (หาดใหญ่ & แหลมสมิหลา)',
        province: 'จ.สงขลา',
        highlight: 'ย่านเมืองเก่าสงขลา สวนสาธารณะหาดใหญ่ และทะเลสาบสงขลา',
        lat: 7.0086,
        lng: 100.4747,
        tripScope: 'in_city',
      },
      {
        id: 'krabi',
        name: 'กระบี่ (อ่าวนาง & เกาะพีพี)',
        province: 'จ.กระบี่',
        highlight: 'ภูเขาหินปูนกลางทะเล สระมรกต และหาดไร่เลย์',
        lat: 8.0863,
        lng: 98.9063,
        tripScope: 'outside_city',
      },
    ],
  },
];

interface SafetyProtocolItem {
  id: string;
  code: string;
  title: string;
  description: string;
}

const SAFETY_PROTOCOLS: SafetyProtocolItem[] = [
  {
    id: 'inspection',
    code: '01',
    title: 'ตรวจสภาพรถ 12 จุดก่อนออกเดินทาง',
    description: 'เช็กเบรก ลมยาง ระบบแอร์ และความสะอาดห้องโดยสารก่อนรับผู้โดยสารทุกทริป',
  },
  {
    id: 'seatbelt',
    code: '02',
    title: 'มาตรฐานความปลอดภัยห้องโดยสาร',
    description: 'เข็มขัดนิรภัยครบทุกที่นั่ง พร้อมชุดปฐมพยาบาลและอุปกรณ์ฉุกเฉินประจำรถ',
  },
  {
    id: 'speed_fatigue',
    code: '03',
    title: 'พนักงานขับรถมืออาชีพชำนาญเส้นทางทั่วไทย',
    description: 'ควบคุมความเร็วตามกฎหมาย ตรวจความพร้อมคนขับก่อนออกงานทุกครั้ง',
  },
  {
    id: 'gps_support',
    code: '04',
    title: 'ติดตามรถ Live GPS & ศูนย์ดูแล 24 ชม.',
    description: 'ผู้โดยสารดูพิกัดรถบนแผนที่แบบเรียลไทม์ พร้อมแชทประสานงานกับ Admin ได้ทันที',
  },
];

interface ThailandSafetyShowcaseProps {
  selectedSceneId: string;
  onSelectScene: (sceneId: string) => void;
  onStartBooking?: (destination?: SelectedTravelDestination) => void;
  onViewTickets?: () => void;
  onBackToHome?: () => void;
}

export default function ThailandSafetyShowcase({
  selectedSceneId,
  onSelectScene,
  onStartBooking,
  onViewTickets,
  onBackToHome,
}: ThailandSafetyShowcaseProps) {
  const activeRegion =
    THAILAND_HIGHLIGHT_SCENES.find((s) => s.id === selectedSceneId) ||
    THAILAND_HIGHLIGHT_SCENES[0];

  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(
    activeRegion.destinations[0]?.id || null
  );
  const [customDestinationInput, setCustomDestinationInput] = useState('');
  const [checkedProtocols, setCheckedProtocols] = useState<Record<string, boolean>>({
    inspection: true,
    seatbelt: true,
    speed_fatigue: true,
    gps_support: true,
  });
  const [imgError, setImgError] = useState<Record<string, boolean>>({});
  const [protocolConfirmed, setProtocolConfirmed] = useState(false);

  const handleSelectRegion = (regionId: string) => {
    onSelectScene(regionId);
    const nextRegion = THAILAND_HIGHLIGHT_SCENES.find((r) => r.id === regionId);
    if (nextRegion && nextRegion.destinations.length > 0) {
      setSelectedSpotId(nextRegion.destinations[0].id);
      setCustomDestinationInput('');
    }
  };

  const selectedSpot =
    activeRegion.destinations.find((d) => d.id === selectedSpotId) ||
    activeRegion.destinations[0];

  const resolvedChoiceLabel = customDestinationInput.trim() || selectedSpot?.name || activeRegion.label;

  const handleBookChosenDestination = () => {
    if (!onStartBooking) return;
    const customTrimmed = customDestinationInput.trim();
    if (customTrimmed) {
      onStartBooking({
        label: customTrimmed,
        regionLabel: activeRegion.label,
        tripScope: 'outside_city',
      });
      return;
    }
    onStartBooking({
      label: selectedSpot.name,
      regionLabel: activeRegion.label,
      province: selectedSpot.province,
      lat: selectedSpot.lat,
      lng: selectedSpot.lng,
      tripScope: selectedSpot.tripScope,
    });
  };

  const toggleProtocol = (id: string) => {
    setProtocolConfirmed(false);
    setCheckedProtocols((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = SAFETY_PROTOCOLS.filter((p) => checkedProtocols[p.id]).length;

  return (
    <section
      aria-label="แหล่งข้อมูลการท่องเที่ยวแต่ละภาคของประเทศไทยและบริการเดินทาง ATC Transportation"
      className="w-full max-w-2xl lg:max-w-6xl my-2 sm:my-4 space-y-5"
    >
      {/* Top Official Tourism Authority of Thailand (TAT) Portal Strip */}
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-200">
            <Globe className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {onBackToHome && (
                <>
                  <button
                    type="button"
                    onClick={onBackToHome}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>กลับหน้าแรก</span>
                  </button>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                </>
              )}
              <span className="text-indigo-700">หน้าที่ 2 · ข้อมูลการท่องเที่ยวในประเทศ (ททท.)</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-emerald-700">บริการเดินทางโดย ATC Transportation</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              เลือกจุดหมายท่องเที่ยวในประเทศทั้ง 6 ภาค เพื่อเป็นตัวเลือกในการเดินทาง
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              สำรวจข้อมูลสถานที่ท่องเที่ยวจากเว็บไซต์การท่องเที่ยวแห่งประเทศไทย (ททท.) แล้วเลือกปลายทางที่ต้องการด้านล่าง ทาง <strong className="text-indigo-700">ATC Transportation</strong> พร้อมจัดบริการรถพรีเมี่ยมและพนักงานขับรถดูแลท่านอย่างปลอดภัย
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://thai.tourismthailand.org"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 shadow-md shadow-indigo-200 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>เว็บไซต์ ททท. (ไทย)</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href="https://www.tourismthailand.org"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>TAT Global</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </a>
          <a
            href="tel:1672"
            className="px-3 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5 text-amber-600" />
            <span>สายด่วน ททท. 1672</span>
          </a>
        </div>
      </div>

      {/* Main Grid: Regional Explorer (Left) + Passenger Destination Chooser & Safety Care (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: 6-Region Thailand Tourism Showcase */}
        <div className="lg:col-span-7 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden flex flex-col">
          {/* Hero Scenic Banner for Active Region */}
          <div className="relative min-h-[250px] sm:min-h-[270px] flex flex-col justify-between bg-slate-900">
            {!imgError[activeRegion.id] ? (
              <img
                src={activeRegion.image}
                alt={activeRegion.title}
                referrerPolicy="no-referrer"
                onError={() =>
                  setImgError((prev) => ({ ...prev, [activeRegion.id]: true }))
                }
                className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-teal-900 via-slate-900 to-amber-900 flex items-center justify-center">
                <Compass className="w-12 h-12 text-amber-300/60" />
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/50 to-slate-950/40" />

            {/* 6 Regional Selector Tabs */}
            <div className="relative z-10 p-4 sm:p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-300 tracking-wide">
                  {activeRegion.region}
                </span>
                <a
                  href={activeRegion.tatPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[11px] font-bold inline-flex items-center gap-1 backdrop-blur-sm transition-colors"
                >
                  <span>เปิดข้อมูลภาคนี้บน ททท.</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 bg-slate-950/65 backdrop-blur-md rounded-xl border border-white/15">
                {THAILAND_HIGHLIGHT_SCENES.map((region) => (
                  <button
                    key={region.id}
                    type="button"
                    onClick={() => handleSelectRegion(region.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0',
                      region.id === activeRegion.id
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'text-white/85 hover:text-white hover:bg-white/10'
                    )}
                  >
                    {region.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Region Editorial Summary */}
            <div className="relative z-10 p-4 sm:p-5 space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-tight">
                {activeRegion.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-100/95 leading-relaxed max-w-2xl">
                {activeRegion.subtitle}
              </p>
            </div>
          </div>

          {/* Regional Destinations Grid: Passenger picks where they want to go */}
          <div className="p-4 sm:p-5 space-y-3 flex-1 flex flex-col justify-between bg-slate-50/70">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-indigo-600" />
                  เลือกจังหวัด / แหล่งท่องเที่ยวใน{activeRegion.label}ที่อยากไป
                </p>
                <span className="text-[11px] font-semibold text-slate-500">
                  คลิกเลือกจุดหมาย
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeRegion.destinations.map((spot) => {
                  const isPicked = !customDestinationInput.trim() && selectedSpot?.id === spot.id;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => {
                        setSelectedSpotId(spot.id);
                        setCustomDestinationInput('');
                      }}
                      className={cn(
                        'text-left p-3 rounded-xl border transition-all flex flex-col justify-between gap-1.5',
                        isPicked
                          ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200 shadow-sm'
                          : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-black text-indigo-600 uppercase">
                            {spot.province}
                          </span>
                          <p className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                            {spot.name}
                          </p>
                        </div>
                        {isPicked && (
                          <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        {spot.highlight}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Destination Input from TAT Website */}
            <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
              <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                หรือระบุสถานที่ท่องเที่ยวอื่นจากเว็บไซต์ ททท. ที่ท่านอยากไป:
              </label>
              <input
                type="text"
                value={customDestinationInput}
                onChange={(e) => setCustomDestinationInput(e.target.value)}
                placeholder={`เช่น น้ำตก... วัด... หาด... ใน${activeRegion.label} หรือทั่วไทย`}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Right: ATC Transportation Concierge Booking & Safety Protocol Card */}
        <div className="lg:col-span-5 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden flex flex-col justify-between">
          <div>
            {/* Compact Safety Photo Banner */}
            <div className="relative h-28 bg-slate-900 overflow-hidden">
              {!imgError.safety ? (
                <img
                  src={safeJourneyProtocolPhoto}
                  alt="ATC Transportation Safe Journey Inspection"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImgError((prev) => ({ ...prev, safety: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-r from-teal-900 to-slate-900" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/50 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-emerald-300">
                    ATC Transportation Travel Care
                  </p>
                  <h3 className="text-base font-extrabold text-white leading-tight">
                    จัดบริการดูแลการเดินทางอย่างปลอดภัย
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-white/90 font-semibold shrink-0">
                  {completedCount}/{SAFETY_PROTOCOLS.length} Ready
                </span>
              </div>
            </div>

            {/* Selected Destination Confirmation Box */}
            <div className="p-4 border-b border-slate-100 bg-gradient-to-br from-indigo-50/70 to-emerald-50/50 space-y-3">
              <div className="space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                  <Navigation className="w-3.5 h-3.5" /> จุดหมายการเดินทางที่ท่านเลือก ({activeRegion.label})
                </p>
                <p className="text-sm sm:text-base font-black text-slate-900">
                  {resolvedChoiceLabel}
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  ทาง <strong>ATC Transportation</strong> จะจัดสรรรถที่เหมาะสมพร้อมพนักงานขับรถมืออาชีพดูแลการเดินทางให้ท่านเพื่อความสะดวกสบายและปลอดภัยตลอดทริป
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onStartBooking && (
                  <button
                    type="button"
                    onClick={handleBookChosenDestination}
                    className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-indigo-200 transition-colors"
                  >
                    <span>จองเดินทางไปที่นี่ (Book Trip)</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
                {onViewTickets && (
                  <button
                    type="button"
                    onClick={onViewTickets}
                    className="py-2.5 px-3.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    ดูตั๋วของฉัน
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Safety Checklist */}
            <div className="p-4 space-y-2">
              {SAFETY_PROTOCOLS.map((item) => {
                const isChecked = Boolean(checkedProtocols[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleProtocol(item.id)}
                    className={cn(
                      'w-full text-left p-2.5 rounded-xl border transition-colors flex items-start gap-2.5',
                      isChecked
                        ? 'bg-emerald-50/70 border-emerald-200/80 hover:bg-emerald-50'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    )}
                  >
                    <CheckCircle2
                      className={cn(
                        'w-4 h-4 shrink-0 mt-0.5 transition-colors',
                        isChecked ? 'text-emerald-600' : 'text-slate-300'
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 leading-snug">
                        {item.code}. {item.title}
                      </p>
                      <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                {protocolConfirmed
                  ? 'ยืนยันมาตรฐานความปลอดภัยแล้ว'
                  : 'ตรวจสอบมาตรการเดินทางปลอดภัย'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setProtocolConfirmed(true)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0',
                protocolConfirmed
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              )}
            >
              {protocolConfirmed ? 'พร้อมเดินทางปลอดภัย' : 'รับทราบมาตรการ'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
