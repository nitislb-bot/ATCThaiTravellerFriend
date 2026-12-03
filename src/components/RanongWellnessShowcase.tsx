import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  ArrowRight,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  ExternalLink,
  ImagePlus,
  Images,
  Loader2,
  MapPin,
  Plane,
  Route as RouteIcon,
} from 'lucide-react';
import { db } from '../firebase';
import { SUPER_ADMINS } from '../constants';
import { ShowcasePhoto } from '../types';
import { cn, isQuotaError, markWriteQuotaExceeded } from '../lib/utils';
import PhotoAlbumModal, { AlbumPhotoEntry } from './PhotoAlbumModal';
import type { SelectedTravelDestination } from './ThailandSafetyShowcase';

import ranongHotSpringsPhoto from '../assets/images/ranong_wellness_hotsprings_1796121433504.jpg';
import ranongNatureCulturePhoto from '../assets/images/ranong_nature_culture_1796121433764.jpg';
import thailandCoastalJourney from '../assets/images/thailand_coastal_journey_1795583122929.jpg';
import thailandCulturalHighlight from '../assets/images/thailand_cultural_highlight_1795583122993.jpg';
import thailandScenicBackdrop from '../assets/images/thailand_scenic_backdrop_1795583122353.jpg';

export type SouthernProvinceId = 'ranong' | 'chumphon' | 'phangnga' | 'phuket' | 'suratthani';
type ShowcaseDetailTab = 'spots' | 'routes' | 'hidden';

interface RealPlaceAttribution {
  displayName: string;
  uri: string | null;
}

interface RealPlacePhotoItem {
  uri: string;
  googleMapsUri: string | null;
  attributions: RealPlaceAttribution[];
}

interface ProvinceSpot {
  id: string;
  categoryLabel: string;
  name: string;
  englishName: string;
  placeQuery: string;
  district: string;
  transferNote: string;
  highlight: string;
  lat: number;
  lng: number;
}

interface ProvinceRoute {
  id: string;
  code: string;
  title: string;
  duration: string;
  summary: string;
  destinationLabel: string;
  lat: number;
  lng: number;
}

interface SouthernProvinceConfig {
  id: SouthernProvinceId;
  thaiName: string;
  englishName: string;
  shortTag: string;
  airportCode: string;
  headline: string;
  summary: string;
  pillars: string[];
  fallbackImage: string;
  imageCaptionSub: string;
  spots: ProvinceSpot[];
  routes: ProvinceRoute[];
}

function isGmpPlacesQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const anyErr = err as Record<string, unknown> | null;
  return (
    anyErr?.status === 429 ||
    anyErr?.code === 'RESOURCE_EXHAUSTED' ||
    anyErr?.status === 'RESOURCE_EXHAUSTED' ||
    anyErr?.status === 'OVER_QUERY_LIMIT' ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError')
  );
}

const SOUTHERN_PROVINCES: SouthernProvinceConfig[] = [
  {
    id: 'ranong',
    thaiName: 'ระนอง',
    englishName: 'Ranong',
    shortTag: 'น้ำแร่ · UNN',
    airportCode: 'สนามบินระนอง (UNN)',
    headline: 'เมืองน้ำแร่สุขภาพ ธรรมชาติป่าฝน และวัฒนธรรมไทยใต้-จีน-พม่า',
    summary:
      'พักผ่อนเชิงสุขภาพแช่น้ำแร่ร้อนไร้กำมะถันที่รักษะวารินและพรรั้ง เที่ยวภูเขาหญ้า ย่านเมืองเก่าบ้านร้อยปีเทียนสือ พร้อมบริการรับ-ส่งสนามบินระนอง (UNN) และท่าเรือเกาะพยาม',
    pillars: ['Wellness น้ำแร่ร้อน', '3 วัฒนธรรม ไทยใต้-จีน-พม่า', 'ภูเขาหญ้า & เกาะพยาม', 'รับ-ส่งสนามบิน UNN'],
    fallbackImage: ranongHotSpringsPhoto,
    imageCaptionSub: 'Ranong Wellness & Cultural Route',
    spots: [
      {
        id: 'raksawarin',
        categoryLabel: 'Wellness & น้ำแร่',
        name: 'บ่อน้ำร้อนรักษะวาริน (Raksawarin Hot Springs)',
        englishName: 'Raksawarin Mineral Hot Springs',
        placeQuery: 'บ่อน้ำร้อนรักษะวาริน ระนอง',
        district: 'อ.เมืองระนอง',
        transferNote: '25 นาทีจากสนามบิน UNN',
        highlight:
          'บ่อน้ำแร่ร้อนธรรมชาติ 65°C ปราศจากสารกำมะถัน เหมาะสำหรับแช่ตัวและแช่เท้าเพื่อธาราบำบัดกลางสวนป่าธรรมชาติ',
        lat: 9.9537,
        lng: 98.6548,
      },
      {
        id: 'pornrang',
        categoryLabel: 'Forest Onsen',
        name: 'บ่อน้ำร้อนพรรั้ง & น้ำตกหงาว',
        englishName: 'Pornrang Forest Hot Springs',
        placeQuery: 'บ่อน้ำร้อนพรรั้ง ระนอง',
        district: 'อุทยานแห่งชาติน้ำตกหงาว',
        transferNote: '18 นาทีจากสนามบิน UNN',
        highlight:
          'แช่น้ำแร่ร้อนธรรมชาติริมลำธารน้ำเย็นกลางป่าฝนอันเงียบสงบ พร้อมชมวิวภูเขาหญ้าอันเป็นเอกลักษณ์ของจังหวัดระนอง',
        lat: 9.8825,
        lng: 98.6416,
      },
      {
        id: 'thian-sue',
        categoryLabel: '3 วัฒนธรรม',
        name: 'บ้านร้อยปีเทียนสือ & พระราชวังรัตนรังสรรค์',
        englishName: 'Ban Roi Pi Thian Sue & Old Quarter',
        placeQuery: 'บ้านร้อยปีเทียนสือ ระนอง',
        district: 'ย่านเมืองเก่าระนอง',
        transferNote: '25 นาทีจากสนามบิน UNN',
        highlight:
          'สัมผัสสถาปัตยกรรมจีนฮกเกี้ยน วัฒนธรรมไทยใต้ และวิถีริมแม่น้ำกระบุรีฝั่งไทย-เมียนมา พร้อมลิ้มรสอาหารพื้นเมืองสามวัฒนธรรม',
        lat: 9.9657,
        lng: 98.6347,
      },
      {
        id: 'phu-khao-ya',
        categoryLabel: 'Nature & Airport UNN',
        name: 'ภูเขาหญ้า · สนามบินระนอง (UNN) & เกาะพยาม',
        englishName: 'Phu Khao Ya & Ranong Airport Transfer',
        placeQuery: 'ภูเขาหญ้า ระนอง',
        district: 'ต.หงาว · อ.เมืองระนอง',
        transferNote: '15 นาทีจากสนามบิน UNN',
        highlight:
          'แลนด์มาร์คเนินเขาหญ้าสีมรกต–ทอง พร้อมบริการรับ-ส่งสนามบินระนอง (UNN) และท่าเรือสปีดโบ๊ทสู่เกาะพยามโดยทีมมืออาชีพ',
        lat: 9.8938,
        lng: 98.6223,
      },
    ],
    routes: [
      {
        id: 'ranong-route-1',
        code: '01',
        title: 'สนามบินระนอง (UNN) → ภูเขาหญ้า → น้ำพุร้อนรักษะวาริน',
        duration: 'ครึ่งวัน (3–4 ชม.)',
        summary: 'ลงเครื่องแล้วเช็กอินภูเขาหญ้าและแช่น้ำแร่ร้อนเพื่อสุขภาพ ก่อนส่งเข้าที่พักอย่างสะดวกสบาย',
        destinationLabel: 'ทริประนอง Wellness: สนามบินระนอง (UNN) - ภูเขาหญ้า - น้ำพุร้อนรักษะวาริน',
        lat: 9.9537,
        lng: 98.6548,
      },
      {
        id: 'ranong-route-2',
        code: '02',
        title: 'เมืองเก่าระนอง 3 วัฒนธรรม · บ้านเทียนสือ · ปากน้ำระนอง',
        duration: 'เต็มวัน (6–8 ชม.)',
        summary: 'เที่ยวชมย่านประวัติศาสตร์ไทยใต้-จีน-พม่า พระราชวังรัตนรังสรรค์ และจุดชมวิวปากน้ำกระบุรี',
        destinationLabel: 'ทริปวัฒนธรรมระนอง: บ้านร้อยปีเทียนสือ - พระราชวังรัตนรังสรรค์ - ปากน้ำระนอง',
        lat: 9.9657,
        lng: 98.6347,
      },
    ],
  },
  {
    id: 'chumphon',
    thaiName: 'ชุมพร',
    englishName: 'Chumphon',
    shortTag: 'หาดสวย · CJM',
    airportCode: 'สนามบินชุมพร (CJM)',
    headline: 'ประตูสู่ภาคใต้ ชายหาดทุ่งวัวแล่น จุดชมวิวเขามัทรี และหมู่เกาะทะเลอ่าวไทย',
    summary:
      'เดินทางสบายสู่ชายหาดเงียบสงบ จุดชมวิวอ่าวชุมพรและปากน้ำชุมพร ศาลกรมหลวงชุมพรเขตอุดมศักดิ์ รวมถึงบริการรับ-ส่งสนามบินชุมพร (CJM) และท่าเรือไปเกาะเต่า-นางยวน',
    pillars: ['หาดทุ่งวัวแล่น', 'จุดชมวิวเขามัทรี', 'ท่าเรือเกาะเต่า-นางยวน', 'รับ-ส่งสนามบิน CJM'],
    fallbackImage: thailandCoastalJourney,
    imageCaptionSub: 'Chumphon Coastal & Island Gateway',
    spots: [
      {
        id: 'thung-wua-laen',
        categoryLabel: 'Beachfront Relax',
        name: 'หาดทุ่งวัวแล่น (Thung Wua Laen Beach)',
        englishName: 'Thung Wua Laen Beach',
        placeQuery: 'หาดทุ่งวัวแล่น ชุมพร',
        district: 'อ.ปะทิว · จ.ชุมพร',
        transferNote: '25 นาทีจากสนามบิน CJM',
        highlight:
          'ชายหาดทรายขาวละเอียดโค้งยาวบรรยากาศเงียบสงบ เหมาะสำหรับการพักผ่อนริมทะเลและรับประทานอาหารทะเลสดใหม่',
        lat: 10.5624,
        lng: 99.2712,
      },
      {
        id: 'khao-matsee',
        categoryLabel: 'Viewpoint & Heritage',
        name: 'จุดชมวิวเขามัทรี (Khao Matsee Viewpoint)',
        englishName: 'Khao Matsee Viewpoint',
        placeQuery: 'จุดชมวิวเขามัทรี ชุมพร',
        district: 'อ.เมืองชุมพร',
        transferNote: '45 นาทีจากสนามบิน CJM',
        highlight:
          'จุดชมวิว 360 องศาเหนือปากน้ำชุมพรและท้องทะเลอ่าวไทย มองเห็นชุมชนประมงและแนวชายฝั่งได้อย่างสวยงาม',
        lat: 10.4401,
        lng: 99.2392,
      },
      {
        id: 'hat-sai-ri',
        categoryLabel: 'Heritage & Coast',
        name: 'หาดทรายรี & ศาลกรมหลวงชุมพรเขตอุดมศักดิ์',
        englishName: 'Hat Sai Ri & Krom Luang Chumphon Shrine',
        placeQuery: 'หาดทรายรี ศาลกรมหลวงชุมพร',
        district: 'อ.เมืองชุมพร',
        transferNote: '45 นาทีจากสนามบิน CJM',
        highlight:
          'หาดทรายขาวสะอาดที่ตั้งอนุสรณ์สถานพลเรือเอกพระเจ้าบรมวงศ์เธอ กรมหลวงชุมพรเขตอุดมศักดิ์ ริมทะเลอ่าวไทย',
        lat: 10.3917,
        lng: 99.2856,
      },
      {
        id: 'chumphon-islands',
        categoryLabel: 'Marine Park & CJM',
        name: 'อุทยานแห่งชาติหมู่เกาะชุมพร & สนามบิน (CJM)',
        englishName: 'Mu Ko Chumphon National Park',
        placeQuery: 'อุทยานแห่งชาติหมู่เกาะชุมพร',
        district: 'อ.เมือง & อ.ปะทิว · จ.ชุมพร',
        transferNote: 'รับ-ส่งสนามบินและท่าเรือ',
        highlight:
          'เชื่อมต่ออุทยานแห่งชาติหมู่เกาะชุมพร ท่าเรือคาตามารันไปเกาะเต่า และบริการรับ-ส่งสนามบินชุมพร (CJM)',
        lat: 10.3696,
        lng: 99.2228,
      },
    ],
    routes: [
      {
        id: 'chumphon-route-1',
        code: '01',
        title: 'สนามบินชุมพร (CJM) → หาดทุ่งวัวแล่น → จุดชมวิวเขามัทรี',
        duration: 'ครึ่งวัน / เต็มวัน',
        summary: 'รับ-ส่งสนามบินชุมพรตรงเวลา พาพักผ่อนริมหาดทุ่งวัวแล่น ชมวิวปากน้ำที่เขามัทรี และสักการะหาดทรายรี',
        destinationLabel: 'ทริปชุมพร: สนามบินชุมพร (CJM) - หาดทุ่งวัวแล่น - เขามัทรี',
        lat: 10.5624,
        lng: 99.2712,
      },
      {
        id: 'chumphon-route-2',
        code: '02',
        title: 'เชื่อมต่อท่าเรือไปเกาะเต่า / เส้นทางเชื่อมชุมพร–ระนอง',
        duration: 'ตามเวลาเดินทาง',
        summary: 'เดินทางต่อเนื่องถึงท่าเรือทุ่งมะขามน้อยหรือเส้นทางท่องเที่ยวเชิงสุขภาพเชื่อมต่อไปจังหวัดระนอง',
        destinationLabel: 'บริการรถรับส่งชุมพร: ท่าเรือทุ่งมะขามน้อย - เส้นทางเชื่อมระนอง',
        lat: 10.3696,
        lng: 99.2228,
      },
    ],
  },
  {
    id: 'phangnga',
    thaiName: 'พังงา',
    englishName: 'Phang Nga',
    shortTag: 'เสม็ดนางชี · เขาหลัก',
    airportCode: 'เชื่อมสนามบิน HKT / UNN',
    headline: 'มหัศจรรย์อ่าวพังงา จุดชมวิวเสม็ดนางชี ชายหาดเขาหลัก และเมืองเก่าตะกั่วป่า',
    summary:
      'สัมผัสวิวเขาหินปูนอ่าวพังงาที่เสม็ดนางชี พักผ่อนรีสอร์ทเขาหลัก เที่ยวย่านวัฒนธรรมชิโน-โปรตุกีสตะกั่วป่า พร้อมรถรับ-ส่งท่าเรือสิมิลัน-สุรินทร์และสนามบินใกล้เคียง',
    pillars: ['เสม็ดนางชี & อ่าวพังงา', 'เขาหลัก Wellness Resort', 'ท่าเรือสิมิลัน-สุรินทร์', 'เมืองเก่าตะกั่วป่า'],
    fallbackImage: ranongNatureCulturePhoto,
    imageCaptionSub: 'Phang Nga Limestone Bay & Coastal Wellness',
    spots: [
      {
        id: 'samet-nangshe',
        categoryLabel: 'Andaman Panorama',
        name: 'จุดชมวิวเสม็ดนางชี (Samet Nangshe Viewpoint)',
        englishName: 'Samet Nangshe Viewpoint',
        placeQuery: 'เสม็ดนางชี พังงา',
        district: 'อ.ตะกั่วทุ่ง · จ.พังงา',
        transferNote: '45 นาทีจากสนามบินภูเก็ต',
        highlight:
          'จุดชมทิวทัศน์ยอดนิยมเหนือหมู่เกาะหินปูนอ่าวพังงา เหมาะชมแสงเช้าและพักผ่อนท่ามกลางธรรมชาติทะเลอันดามัน',
        lat: 8.2414,
        lng: 98.4455,
      },
      {
        id: 'phangnga-bay',
        categoryLabel: 'Marine National Park',
        name: 'อุทยานแห่งชาติอ่าวพังงา & เขาพิงกัน',
        englishName: 'Ao Phang Nga National Park',
        placeQuery: 'อุทยานแห่งชาติอ่าวพังงา',
        district: 'อ.เมืองพังงา',
        transferNote: 'บริการรับ-ส่งถึงท่าเรือ',
        highlight:
          'ชมภูเขาหินปูนกลางทะเลสีมรกต เกาะปันหยี และเขาตะปู แลนด์มาร์คอันดามันระดับโลก',
        lat: 8.3747,
        lng: 98.5015,
      },
      {
        id: 'khao-lak',
        categoryLabel: 'Beach & Wellness',
        name: 'หาดเขาหลัก & ท่าเรือทับละมุ (สิมิลัน)',
        englishName: 'Khao Lak Beach & Tab Lamu Pier',
        placeQuery: 'หาดเขาหลัก พังงา',
        district: 'อ.ตะกั่วป่า · จ.พังงา',
        transferNote: '75 นาทีจากสนามบินภูเก็ต',
        highlight:
          'โซนรีสอร์ทริมทะเลอันเงียบสงบ เชื่อมต่อท่าเรือทับละมุเพื่อเดินทางสู่หมู่เกาะสิมิลันและหมู่เกาะสุรินทร์',
        lat: 8.6365,
        lng: 98.2489,
      },
      {
        id: 'takua-pa',
        categoryLabel: 'Cultural Heritage',
        name: 'ย่านเมืองเก่าตะกั่วป่า (ถนนสายวัฒนธรรม)',
        englishName: 'Takua Pa Old Town',
        placeQuery: 'เมืองเก่าตะกั่วป่า พังงา',
        district: 'อ.ตะกั่วป่า · จ.พังงา',
        transferNote: 'เส้นทางเชื่อมเขาหลัก–ระนอง',
        highlight:
          'เดินชมตึกแถวเก่าสไตล์ชิโน-โปรตุกีส สะพานเหล็กบุญสูง และลิ้มรสอาหารพื้นถิ่นภาคใต้ริมเส้นทางธรรมชาติอันดามัน',
        lat: 8.854,
        lng: 98.3536,
      },
    ],
    routes: [
      {
        id: 'phangnga-route-1',
        code: '01',
        title: 'สนามบินภูเก็ต (HKT) → จุดชมวิวเสม็ดนางชี → รีสอร์ทเขาหลัก',
        duration: 'ครึ่งวัน / รับ-ส่งต่อทริป',
        summary: 'รับจากสนามบินแวะชมพาโนรามาอ่าวพังงาที่เสม็ดนางชี ก่อนส่งต่อเข้าที่พักในย่านเขาหลัก',
        destinationLabel: 'ทริปพังงา: เสม็ดนางชี - อ่าวพังงา - เขาหลัก',
        lat: 8.2414,
        lng: 98.4455,
      },
      {
        id: 'phangnga-route-2',
        code: '02',
        title: 'รับ-ส่งท่าเรือทับละมุ (สิมิลัน) · เมืองเก่าตะกั่วป่า · เชื่อมระนอง',
        duration: 'เต็มวัน / ตามเวลาเรือ',
        summary: 'รองรับการเดินทางระหว่างเขาหลัก คุระบุรี เมืองเก่าตะกั่วป่า และจังหวัดระนองอย่างสะดวก',
        destinationLabel: 'ทริปพังงา: ท่าเรือทับละมุ - เมืองเก่าตะกั่วป่า - เขาหลัก',
        lat: 8.6365,
        lng: 98.2489,
      },
    ],
  },
  {
    id: 'phuket',
    thaiName: 'ภูเก็ต',
    englishName: 'Phuket',
    shortTag: 'เมืองเก่า · HKT',
    airportCode: 'สนามบินภูเก็ต (HKT)',
    headline: 'ไข่มุกอันดามัน เมืองเก่าชิโน-โปรตุกีส แหลมพรหมเทพ และชายหาดระดับโลก',
    summary:
      'บริการรถผู้บริหารและรถตู้ VIP รับ-ส่งสนามบินนานาชาติภูเก็ต (HKT) เที่ยวชมเมืองเก่าภูเก็ต จุดชมวิวแหลมพรหมเทพ หาดป่าตอง-กะตะ-กะรน และเชื่อมต่อพังงา-กระบี่',
    pillars: ['เมืองเก่าชิโน-โปรตุกีส', 'แหลมพรหมเทพ & หาดในหาน', 'ป่าตอง · กะตะ · กะรน', 'รับ-ส่งสนามบิน HKT'],
    fallbackImage: thailandCulturalHighlight,
    imageCaptionSub: 'Phuket Old Town & Andaman Airport Transfer',
    spots: [
      {
        id: 'phuket-old-town',
        categoryLabel: 'Cultural Quarter',
        name: 'ย่านเมืองเก่าภูเก็ต (ถนนถลาง & ซอยรมณีย์)',
        englishName: 'Phuket Old Town',
        placeQuery: 'ย่านเมืองเก่าภูเก็ต ถนนถลาง',
        district: 'อ.เมืองภูเก็ต',
        transferNote: '45 นาทีจากสนามบิน HKT',
        highlight:
          'สถาปัตยกรรมชิโน-โปรตุกีสอันงดงาม คาเฟ่ ศิลปะสตรีทอาร์ต และอาหารพื้นเมืองปักษ์ใต้-บาบ๋า ย่าหยา',
        lat: 7.8848,
        lng: 98.3879,
      },
      {
        id: 'promthep-cape',
        categoryLabel: 'Sunset Landmark',
        name: 'แหลมพรหมเทพ & หาดในหาน',
        englishName: 'Promthep Cape Phuket',
        placeQuery: 'แหลมพรหมเทพ ภูเก็ต',
        district: 'อ.เมืองภูเก็ต',
        transferNote: '60 นาทีจากสนามบิน HKT',
        highlight:
          'จุดชมวิวพระอาทิตย์ตกดินที่สวยที่สุดแห่งหนึ่งของประเทศไทย พร้อมชายหาดน้ำใสทางตอนใต้ของเกาะภูเก็ต',
        lat: 7.759,
        lng: 98.3052,
      },
      {
        id: 'patong-kata',
        categoryLabel: 'Andaman Beaches',
        name: 'หาดป่าตอง · หาดกะตะ · หาดกะรน',
        englishName: 'Patong Beach Phuket',
        placeQuery: 'หาดป่าตอง ภูเก็ต',
        district: 'อ.กะทู้ & อ.เมืองภูเก็ต',
        transferNote: '45–60 นาทีจากสนามบิน HKT',
        highlight:
          'บริการรับ-ส่งถึงหน้าโรงแรม รีสอร์ท และท่าเรือท่องเที่ยวรอบเกาะภูเก็ตด้วยรถยนต์ส่วนตัวพร้อมคนขับ',
        lat: 7.8965,
        lng: 98.2967,
      },
      {
        id: 'wat-chalong',
        categoryLabel: 'Heritage & HKT Airport',
        name: 'วัดไชยธาราราม (วัดฉลอง) & สนามบินภูเก็ต (HKT)',
        englishName: 'Wat Chalong & Phuket Airport',
        placeQuery: 'วัดไชยธาราราม วัดฉลอง ภูเก็ต',
        district: 'อ.เมือง & อ.ถลาง · จ.ภูเก็ต',
        transferNote: 'บริการรับ-ส่ง 24 ชม.',
        highlight:
          'สักการะวัดคู่บ้านคู่เมืองภูเก็ต พร้อมบริการรถรับ-ส่งตรงเที่ยวบินสนามบินภูเก็ต (HKT) เชื่อมพังงา-กระบี่',
        lat: 7.8467,
        lng: 98.3369,
      },
    ],
    routes: [
      {
        id: 'phuket-route-1',
        code: '01',
        title: 'รับ-ส่งสนามบินภูเก็ต (HKT) ↔ ย่านเมืองเก่า / ป่าตอง / กะตะ-กะรน',
        duration: 'ตามเที่ยวบิน / เหมาวัน',
        summary: 'รถผู้บริหารหรือรถตู้ VIP รอรับหน้าอาคารผู้โดยสาร ส่งตรงถึงโรงแรมหรือทริปซิตี้ทัวร์รอบเกาะ',
        destinationLabel: 'บริการรถภูเก็ต: สนามบินภูเก็ต (HKT) - เมืองเก่าภูเก็ต - ป่าตอง/กะตะ',
        lat: 7.8848,
        lng: 98.3879,
      },
      {
        id: 'phuket-route-2',
        code: '02',
        title: 'ภูเก็ตซิตี้ทัวร์: เมืองเก่าภูเก็ต → วัดฉลอง → แหลมพรหมเทพ',
        duration: 'เต็มวัน (6–8 ชม.)',
        summary: 'รวมไฮไลท์วัฒนธรรม วิวทะเล และจุดชมพระอาทิตย์ตกยอดนิยม พร้อมเวลาเดินทางที่ยืดหยุ่น',
        destinationLabel: 'ทริปภูเก็ต: เมืองเก่าภูเก็ต - วัดฉลอง - แหลมพรหมเทพ',
        lat: 7.759,
        lng: 98.3052,
      },
    ],
  },
  {
    id: 'suratthani',
    thaiName: 'สุราษฎร์ธานี',
    englishName: 'Surat Thani',
    shortTag: 'เขาสก · สมุย · URT',
    airportCode: 'สนามบินสุราษฎร์ฯ (URT)',
    headline: 'กุ้ยหลินเมืองไทย เขื่อนเชี่ยวหลาน ป่าฝนเขาสก และประตูสู่เกาะสมุย-พะงัน',
    summary:
      'เดินทางสู่เขื่อนรัชชประภา (เชี่ยวหลาน) และอุทยานแห่งชาติเขาสก พักผ่อนท่ามกลางผืนป่าและสายน้ำ พร้อมบริการรับ-ส่งสนามบินสุราษฎร์ธานี (URT) และท่าเรือดอนสัก',
    pillars: ['เขื่อนเชี่ยวหลาน (กุ้ยหลิน)', 'ป่าฝนอุทยานฯ เขาสก', 'ท่าเรือดอนสัก–เกาะสมุย', 'รับ-ส่งสนามบิน URT'],
    fallbackImage: thailandScenicBackdrop,
    imageCaptionSub: 'Surat Thani Nature Sanctuary & Gulf Islands Gateway',
    spots: [
      {
        id: 'cheow-lan',
        categoryLabel: 'Nature Sanctuary',
        name: 'เขื่อนรัชชประภา (เขื่อนเชี่ยวหลาน · กุ้ยหลินเมืองไทย)',
        englishName: 'Cheow Lan Lake (Ratchaprapha Dam)',
        placeQuery: 'เขื่อนรัชชประภา เขื่อนเชี่ยวหลาน สุราษฎร์ธานี',
        district: 'อ.บ้านตาขุน · จ.สุราษฎร์ธานี',
        transferNote: '60 นาทีจากสนามบิน URT',
        highlight:
          'ทะเลสาบสีมรกตโอบล้อมด้วยภูเขาหินปูนตระหง่าน เหมาะกับการล่องเรือ พักแพกลางน้ำ และฟื้นฟูจิตใจท่ามกลางธรรมชาติ',
        lat: 8.9722,
        lng: 98.8178,
      },
      {
        id: 'khao-sok',
        categoryLabel: 'Rainforest Wellness',
        name: 'อุทยานแห่งชาติเขาสก & เส้นทางป่าฝนโบราณ',
        englishName: 'Khao Sok National Park',
        placeQuery: 'อุทยานแห่งชาติเขาสก สุราษฎร์ธานี',
        district: 'อ.พนม · จ.สุราษฎร์ธานี',
        transferNote: '75 นาทีจากสนามบิน URT',
        highlight:
          'ผืนป่าดงดิบที่เก่าแก่ที่สุดแห่งหนึ่งของโลก สูดอากาศบริสุทธิ์ ล่องห่วงยางชมธรรมชาติ และเชื่อมต่อไปยังฝั่งตะกั่วป่า-พังงา',
        lat: 8.9163,
        lng: 98.5297,
      },
      {
        id: 'koh-samui',
        categoryLabel: 'Ferry & Island Gateway',
        name: 'ท่าเรือดอนสัก · เชื่อมเกาะสมุย & เกาะพะงัน',
        englishName: 'Koh Samui & Donsak Pier Transfer',
        placeQuery: 'เกาะสมุย สุราษฎร์ธานี',
        district: 'อ.ดอนสัก & เกาะสมุย',
        transferNote: '70 นาทีจากสนามบิน URT',
        highlight:
          'บริการรับ-ส่งตรงเวลาจากสนามบินสุราษฎร์ธานี (URT) ถึงท่าเรือเฟอร์รี่ดอนสัก เพื่อข้ามสู่เกาะสมุยและเกาะพะงัน',
        lat: 9.512,
        lng: 100.0136,
      },
      {
        id: 'hin-phat',
        categoryLabel: 'Scenic Landmark & URT',
        name: 'อุทยานธรรมเขานาในหลวง & สนามบิน (URT)',
        englishName: 'Wat Khao Na Nai Luang & URT Airport',
        placeQuery: 'อุทยานธรรมเขานาในหลวง สุราษฎร์ธานี',
        district: 'อ.พนม & อ.พุนพิน · จ.สุราษฎร์ธานี',
        transferNote: '45 นาทีจากสนามบิน URT',
        highlight:
          'ชมซุ้มประตูพุทธวดีและเจดีย์ลอยฟ้าท่ามกลางทะเลหมอกยามเช้า พร้อมรับ-ส่งตรงเที่ยวบินสนามบินสุราษฎร์ธานี (URT)',
        lat: 8.8555,
        lng: 98.7867,
      },
    ],
    routes: [
      {
        id: 'surat-route-1',
        code: '01',
        title: 'สนามบินสุราษฎร์ฯ (URT) → เขื่อนเชี่ยวหลาน → อุทยานฯ เขาสก',
        duration: 'เต็มวัน / รับ-ส่งแพที่พัก',
        summary: 'รับตรงจากสนามบินถึงท่าเรือเขื่อนรัชชประภาและรีสอร์ทในเขาสกอย่างราบรื่น',
        destinationLabel: 'ทริปสุราษฎร์ธานี: สนามบิน URT - เขื่อนเชี่ยวหลาน - อุทยานฯ เขาสก',
        lat: 8.9722,
        lng: 98.8178,
      },
      {
        id: 'surat-route-2',
        code: '02',
        title: 'สนามบินสุราษฎร์ฯ (URT) ↔ ท่าเรือดอนสัก (ไปเกาะสมุย / เกาะพะงัน)',
        duration: 'ตามรอบเรือเฟอร์รี่',
        summary: 'จัดรถส่วนตัวหรือรถตู้ VIP ส่งตรงถึงท่าเรือเฟอร์รี่ดอนสักทันรอบเรือที่ต้องการ',
        destinationLabel: 'บริการรถสุราษฎร์ธานี: สนามบิน URT - ท่าเรือดอนสัก (เกาะสมุย/พะงัน)',
        lat: 9.3189,
        lng: 99.6967,
      },
    ],
  },
];

interface RanongWellnessShowcaseProps {
  onBookDestination: (destination: SelectedTravelDestination) => void;
  currentUser?: User | null;
  isAdmin?: boolean;
  onSignIn?: () => void;
}

export default function RanongWellnessShowcase({
  onBookDestination,
  currentUser,
  isAdmin = false,
  onSignIn,
}: RanongWellnessShowcaseProps) {
  const placesLib = useMapsLibrary('places');
  const [selectedProvinceId, setSelectedProvinceId] = useState<SouthernProvinceId>('ranong');
  const [selectedSpotByProvince, setSelectedSpotByProvince] = useState<Record<string, string>>({});
  const [detailTab, setDetailTab] = useState<ShowcaseDetailTab>('spots');

  // Fresh Google Places Photos for the active tourist place (not persisted/cached per GMP ToS 3.2.3(b))
  const [placePhotos, setPlacePhotos] = useState<RealPlacePhotoItem[]>([]);
  const [resolvedPlaceTitle, setResolvedPlaceTitle] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);

  const canManageShowcase = Boolean(
    currentUser &&
      (isAdmin ||
        (currentUser.email &&
          SUPER_ADMINS.includes(currentUser.email.toLowerCase().trim())))
  );

  // User-uploaded destination photos persisted in Firestore showcasePhotos
  const [uploadedDestinationPhotos, setUploadedDestinationPhotos] = useState<ShowcasePhoto[]>([]);
  const [albumModalState, setAlbumModalState] = useState<{
    isOpen: boolean;
    mode: 'view' | 'upload';
    initialIndex: number;
  }>({ isOpen: false, mode: 'view', initialIndex: 0 });

  useEffect(() => {
    const q = query(
      collection(db, 'showcasePhotos'),
      where('albumCategory', '==', 'destination')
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
        setUploadedDestinationPhotos(items);
      },
      (err) => {
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
        } else {
          console.warn('Destination showcase photos listener warning:', err);
        }
      }
    );
    return () => unsubscribe();
  }, []);

  const activeProvince = useMemo(
    () =>
      SOUTHERN_PROVINCES.find((p) => p.id === selectedProvinceId) ||
      SOUTHERN_PROVINCES[0],
    [selectedProvinceId]
  );

  const activeSpot = useMemo(() => {
    const savedId = selectedSpotByProvince[activeProvince.id];
    return (
      activeProvince.spots.find((s) => s.id === savedId) ||
      activeProvince.spots[0]
    );
  }, [activeProvince, selectedSpotByProvince]);

  // Fetch genuine photos of the active tourist attraction via Places API (New)
  useEffect(() => {
    let isCancelled = false;
    setPlacePhotos([]);
    setResolvedPlaceTitle(null);
    setPhotoIndex(0);
    setPhotoLoadFailed(false);

    if (!placesLib) {
      setIsLoadingPhoto(false);
      return;
    }

    setIsLoadingPhoto(true);

    const fetchRealPlacePhotos = async () => {
      try {
        const request: google.maps.places.SearchByTextRequest = {
          textQuery: activeSpot.placeQuery,
          fields: ['displayName', 'photos'],
          locationBias: {
            center: { lat: activeSpot.lat, lng: activeSpot.lng },
            radius: 25000,
          },
          language: 'th',
          region: 'th',
          maxResultCount: 1,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        };

        const { places } = await placesLib.Place.searchByText(request);
        if (isCancelled) return;

        const firstPlace = places?.[0];
        if (firstPlace?.photos && firstPlace.photos.length > 0) {
          const items: RealPlacePhotoItem[] = firstPlace.photos
            .slice(0, 4)
            .map((photo) => ({
              uri: photo.getURI({ maxWidth: 1200, maxHeight: 800 }),
              googleMapsUri: photo.googleMapsURI || null,
              attributions: (photo.authorAttributions || []).map((attr) => ({
                displayName: attr.displayName || 'Google Maps Contributor',
                uri: attr.uri || null,
              })),
            }))
            .filter((item) => Boolean(item.uri));

          setPlacePhotos(items);
          setResolvedPlaceTitle(firstPlace.displayName || null);
        }
      } catch (err) {
        if (!isCancelled) {
          if (isGmpPlacesQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else {
            console.warn('Places photo fetch warning:', err);
          }
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingPhoto(false);
        }
      }
    };

    void fetchRealPlacePhotos();

    return () => {
      isCancelled = true;
    };
  }, [placesLib, activeSpot.id, activeSpot.placeQuery, activeSpot.lat, activeSpot.lng]);

  // Merge user-uploaded photos for the selected province (prioritizing activeSpot first),
  // live Google Places real photos (transient), and bundled province fallback.
  const provinceUserPhotoEntries: AlbumPhotoEntry[] = useMemo(() => {
    const forProvince = uploadedDestinationPhotos.filter(
      (p) => p.albumKey === activeProvince.id
    );
    const activeSpotUploads = forProvince.filter((p) => p.spotId === activeSpot.id);
    const otherSpotUploads = forProvince.filter((p) => p.spotId !== activeSpot.id);
    return [...activeSpotUploads, ...otherSpotUploads].map((p) => ({
      id: p.id || `user-${p.title}`,
      src: p.imageDataUrl,
      title: p.title,
      caption: p.caption || null,
      sourceType: 'user',
      spotId: p.spotId || null,
      spotName: p.spotName || activeSpot.name,
      uploaderName: p.uploaderName,
      uid: p.uid,
      createdAt: p.createdAt,
    }));
  }, [uploadedDestinationPhotos, activeProvince.id, activeSpot.id, activeSpot.name]);

  const transientPlacePhotoEntries: AlbumPhotoEntry[] = useMemo(() => {
    if (photoLoadFailed || placePhotos.length === 0) return [];
    return placePhotos.map((p, idx) => ({
      id: `gmp-${activeSpot.id}-${idx}`,
      src: p.uri,
      title: resolvedPlaceTitle || activeSpot.name,
      caption: activeSpot.highlight,
      sourceType: 'google_place',
      spotId: activeSpot.id,
      spotName: activeSpot.name,
      attribution: p.attributions?.[0] || null,
      googleMapsUri: p.googleMapsUri,
    }));
  }, [photoLoadFailed, placePhotos, activeSpot.id, activeSpot.name, activeSpot.highlight, resolvedPlaceTitle]);

  const fallbackPhotoEntry: AlbumPhotoEntry = useMemo(
    () => ({
      id: `fallback-${activeProvince.id}`,
      src: activeProvince.fallbackImage,
      title: activeSpot.name,
      caption: activeProvince.summary,
      sourceType: 'default',
      spotId: activeSpot.id,
      spotName: activeSpot.name,
    }),
    [activeProvince.id, activeProvince.fallbackImage, activeProvince.summary, activeSpot.id, activeSpot.name]
  );

  // Photos shown in the card carousel (real Google Places photos + user uploads for this spot, or fallback)
  const cardCarouselPhotos: AlbumPhotoEntry[] = useMemo(() => {
    const spotUploads = provinceUserPhotoEntries.filter((p) => p.spotId === activeSpot.id);
    const combined = [...spotUploads, ...transientPlacePhotoEntries];
    return combined.length > 0 ? combined : [fallbackPhotoEntry];
  }, [provinceUserPhotoEntries, activeSpot.id, transientPlacePhotoEntries, fallbackPhotoEntry]);

  // Full album shown in the modal (all uploads in the province + Google Places photos + fallback)
  const provinceAlbumPhotos: AlbumPhotoEntry[] = useMemo(() => {
    const combined = [...provinceUserPhotoEntries, ...transientPlacePhotoEntries];
    return combined.length > 0 ? combined : [fallbackPhotoEntry];
  }, [provinceUserPhotoEntries, transientPlacePhotoEntries, fallbackPhotoEntry]);

  const currentCardPhoto =
    cardCarouselPhotos[photoIndex % cardCarouselPhotos.length] || fallbackPhotoEntry;
  const displayedImageSrc = currentCardPhoto.src;
  const primaryAttribution = currentCardPhoto.attribution || null;

  const openDestinationAlbum = (mode: 'view' | 'upload') => {
    const safeMode = canManageShowcase ? mode : 'view';
    const modalIdx = Math.max(
      0,
      provinceAlbumPhotos.findIndex((p) => p.id === currentCardPhoto.id)
    );
    setAlbumModalState({
      isOpen: true,
      mode: safeMode,
      initialIndex: modalIdx,
    });
  };

  const handleSelectProvince = (provinceId: SouthernProvinceId) => {
    setSelectedProvinceId(provinceId);
    if (detailTab === 'hidden') {
      setDetailTab('spots');
    }
  };

  const handleImgError = () => {
    if (cardCarouselPhotos.length > 1 && photoIndex < cardCarouselPhotos.length - 1) {
      setPhotoIndex((prev) => prev + 1);
      return;
    }
    setPhotoLoadFailed(true);
  };

  const handleBook = (label: string, lat: number, lng: number) => {
    onBookDestination({
      label,
      regionLabel: `ภาคใต้ · จ.${activeProvince.thaiName} (${activeProvince.englishName})`,
      province: `จ.${activeProvince.thaiName}`,
      lat,
      lng,
      tripScope: 'outside_city',
    });
  };

  return (
    <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden">
      {/* Top Interactive Province Chooser + Focused Real-Location Visual Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch border-b border-slate-200">
        {/* CSS selector 1 target region: Clean Button-Based Selector for Southern Destinations */}
        <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5 bg-white">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex flex-wrap items-center gap-2 text-emerald-700">
                <Compass className="w-4 h-4 shrink-0" />
                <span>Southern Travel Options · 5 จังหวัดอันดามัน–อ่าวไทย</span>
              </div>
              <span className="text-slate-500">
                คลิกเลือกจังหวัดเพื่อชมภาพสถานที่จริงและจองรถเดินทาง
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-snug text-balance">
                เลือกจังหวัดปลายทางสำหรับการเดินทางและท่องเที่ยวภาคใต้
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {activeProvince.headline} — {activeProvince.summary}
              </p>
            </div>
          </div>

          {/* Interactive Province Selector Buttons */}
          <div className="space-y-3">
            <div
              role="group"
              aria-label="เลือกจังหวัดปลายทางในภาคใต้"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2"
            >
              {SOUTHERN_PROVINCES.map((prov) => {
                const isSelected = prov.id === activeProvince.id;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    onClick={() => handleSelectProvince(prov.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-0.5',
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                        : 'bg-slate-50 hover:bg-emerald-50/60 text-slate-800 border-slate-200 hover:border-emerald-300'
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-black whitespace-nowrap">
                        {prov.thaiName}
                      </span>
                      {isSelected && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <span
                      className={cn(
                        'text-[11px] font-medium truncate',
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      )}
                    >
                      {prov.shortTag}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Clean Inline Highlights + Action View Switcher */}
            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                <Plane className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="font-bold text-slate-900">{activeProvince.airportCode}</span>
                {activeProvince.pillars.slice(0, 3).map((item) => (
                  <React.Fragment key={item}>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{item}</span>
                  </React.Fragment>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailTab('spots')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                    detailTab === 'spots'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  จุดท่องเที่ยว ({activeProvince.spots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('routes')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                    detailTab === 'routes'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  เส้นทางแนะนำ ({activeProvince.routes.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDetailTab((prev) => (prev === 'hidden' ? 'spots' : 'hidden'))
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  aria-label={detailTab === 'hidden' ? 'แสดงรายละเอียด' : 'ย่อรายละเอียด'}
                >
                  {detailTab === 'hidden' ? (
                    <>
                      <span>ดูข้อมูล</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>ย่อ</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* CSS selector 2 target: Real Tourist Place Photo for Selected Province & Spot */}
        <div className="lg:col-span-5 relative min-h-[250px] lg:min-h-full bg-slate-900 overflow-hidden group">
          <img
            src={displayedImageSrc}
            alt={`${currentCardPhoto.title} จังหวัด${activeProvince.thaiName}`}
            referrerPolicy="no-referrer"
            onClick={() => openDestinationAlbum('view')}
            onError={handleImgError}
            title="คลิกเพื่อเปิดดูอัลบั้มรูปภาพทั้งหมดหรืออัปโหลดรูปที่ถ่ายเอง"
            className="w-full h-full object-cover object-center transition-all duration-300 cursor-pointer group-hover:scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/20 pointer-events-none" />

          {/* Top-right Controls: Loading status / Photo Switcher / Album & Upload */}
          <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-1.5 z-10">
            {isLoadingPhoto && (
              <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>กำลังโหลดภาพสถานที่จริง...</span>
              </span>
            )}
            {cardCarouselPhotos.length > 1 && (
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/75 text-white backdrop-blur-sm border border-white/15">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPhotoIndex(
                      (prev) => (prev - 1 + cardCarouselPhotos.length) % cardCarouselPhotos.length
                    );
                  }}
                  aria-label="ภาพสถานที่จริงก่อนหน้า"
                  className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono tabular-nums px-1">
                  {(photoIndex % cardCarouselPhotos.length) + 1}/{cardCarouselPhotos.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPhotoIndex((prev) => (prev + 1) % cardCarouselPhotos.length);
                  }}
                  aria-label="ภาพสถานที่จริงถัดไป"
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
                openDestinationAlbum('view');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1.5 backdrop-blur-sm border border-white/15 transition-colors cursor-pointer"
            >
              <Images className="w-3.5 h-3.5 text-emerald-300" />
              <span>ดูอัลบั้ม ({provinceAlbumPhotos.length})</span>
            </button>

            {canManageShowcase && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openDestinationAlbum('upload');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/95 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 backdrop-blur-sm border border-emerald-400/40 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>อัปโหลดรูป</span>
              </button>
            )}
          </div>

          {/* Bottom Caption + Google Places Real Photo Attribution or Activity Caption */}
          <div className="absolute bottom-3.5 left-4 right-4 text-white space-y-1 pointer-events-none">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-300">
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>
                {currentCardPhoto.sourceType === 'user'
                  ? `กิจกรรม & ภาพท่องเที่ยว · ${currentCardPhoto.uploaderName || 'ทีมงาน ATC'}`
                  : currentCardPhoto.sourceType === 'google_place'
                  ? 'ภาพสถานที่จริง'
                  : activeProvince.imageCaptionSub}
              </span>
              <span aria-hidden="true">·</span>
              <span>จ.{activeProvince.thaiName}</span>
            </div>
            <p className="text-sm sm:text-base font-black leading-snug">
              {currentCardPhoto.sourceType === 'user'
                ? currentCardPhoto.title
                : resolvedPlaceTitle || activeSpot.name}
            </p>
            {currentCardPhoto.sourceType === 'user' && currentCardPhoto.caption && (
              <p className="text-xs text-slate-200/95 line-clamp-2 leading-relaxed">
                {currentCardPhoto.caption}
              </p>
            )}
            {(primaryAttribution || currentCardPhoto.googleMapsUri) && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300 pt-0.5 pointer-events-auto">
                {primaryAttribution && (
                  <span>
                    Credit:{' '}
                    {primaryAttribution.uri ? (
                      <a
                        href={primaryAttribution.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-white"
                      >
                        {primaryAttribution.displayName}
                      </a>
                    ) : (
                      primaryAttribution.displayName
                    )}
                  </span>
                )}
                {currentCardPhoto.googleMapsUri && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={currentCardPhoto.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline hover:text-white"
                    >
                      <span>Google Maps</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Clean View: Spots / Routes / Compact Bar */}
      {detailTab === 'hidden' ? (
        <div className="px-5 sm:px-7 py-3.5 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold text-slate-900">จ.{activeProvince.thaiName}:</span>
            <span>{activeSpot.name}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDetailTab('spots')}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              เลือกจุดหมายเพิ่ม
            </button>
            <button
              type="button"
              onClick={() => handleBook(activeSpot.name, activeSpot.lat, activeSpot.lng)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>จองรถไป {activeProvince.thaiName}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : detailTab === 'spots' ? (
        <div className="p-5 sm:p-7 bg-slate-50/60">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Clean 2x2 Button Grid for Selected Province Spots */}
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
              {activeProvince.spots.map((spot) => {
                const isSpotSelected = spot.id === activeSpot.id;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() =>
                      setSelectedSpotByProvince((prev) => ({
                        ...prev,
                        [activeProvince.id]: spot.id,
                      }))
                    }
                    className={cn(
                      'text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 cursor-pointer',
                      isSpotSelected
                        ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200 shadow-sm'
                        : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/20'
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-700">
                          {spot.categoryLabel}
                        </span>
                        {isSpotSelected && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                        {spot.name}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
                      <span className="truncate">{spot.district}</span>
                      <span className="font-semibold text-teal-700 shrink-0">
                        {spot.transferNote}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Clean Focused Detail & Booking Card */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-bold text-emerald-700">{activeSpot.categoryLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    {activeSpot.transferNote}
                  </span>
                </div>

                <div>
                  <h4 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                    {activeSpot.name}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeSpot.englishName} · {activeSpot.district}
                  </p>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {activeSpot.highlight}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {activeSpot.lat.toFixed(4)}, {activeSpot.lng.toFixed(4)} · จ.{activeProvince.thaiName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleBook(activeSpot.name, activeSpot.lat, activeSpot.lng)}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-md shadow-emerald-100 transition-colors cursor-pointer"
                >
                  <CalendarCheck className="w-4 h-4" />
                  <span>จองรถเดินทางไปจุดนี้ (จ.{activeProvince.thaiName})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5 sm:p-7 bg-slate-50/60">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeProvince.routes.map((route) => (
              <div
                key={route.id}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-emerald-700 inline-flex items-center gap-1.5">
                      <RouteIcon className="w-3.5 h-3.5" />
                      {route.code}. เส้นทางแนะนำ จ.{activeProvince.thaiName}
                    </span>
                    <span>{route.duration}</span>
                  </div>
                  <h4 className="text-sm sm:text-base font-black text-slate-900 leading-snug">
                    {route.title}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {route.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleBook(route.destinationLabel, route.lat, route.lng)
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>เลือกเส้นทางนี้เพื่อจองรถ</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <PhotoAlbumModal
        isOpen={albumModalState.isOpen}
        onClose={() => setAlbumModalState((prev) => ({ ...prev, isOpen: false }))}
        albumTitle={`อัลบั้มท่องเที่ยว จ.${activeProvince.thaiName} (${activeProvince.englishName})`}
        albumSubtitle={activeSpot.name}
        albumCategory="destination"
        albumKey={activeProvince.id}
        defaultSpotId={activeSpot.id}
        defaultSpotName={activeSpot.name}
        spotOptions={activeProvince.spots.map((s) => ({ id: s.id, name: s.name }))}
        photos={provinceAlbumPhotos}
        initialIndex={albumModalState.initialIndex}
        initialMode={albumModalState.mode}
        currentUser={currentUser}
        isAdmin={canManageShowcase}
        onSignIn={onSignIn}
        onUploadedPhoto={() => setPhotoIndex(0)}
      />
    </div>
  );
}
