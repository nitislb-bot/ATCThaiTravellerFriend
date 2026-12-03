export interface SearchableLocation {
  id: string;
  name: string;
  thaiName: string;
  category: 'base' | 'transit' | 'hospital' | 'commercial' | 'industrial';
  categoryLabel: string;
  tripScope: 'in_city' | 'outside_city';
  areaDescription: string;
  keywords: string[];
}

export const SEARCHABLE_LOCATIONS: SearchableLocation[] = [
  // SLB & Energy Bases
  {
    id: 'loc-hib-base',
    name: 'SLB HIB base',
    thaiName: 'ฐานหลักปฏิบัติการ SLB HIB หาดใหญ่',
    category: 'base',
    categoryLabel: 'ฐานปฏิบัติการ (Base)',
    tripScope: 'in_city',
    areaDescription: 'ต.คอหงส์ อ.หาดใหญ่ จ.สงขลา (สำนักงานใหญ่)',
    keywords: ['slb', 'hib', 'base', 'hatyai', 'สำนักงาน', 'ฐานหาดใหญ่']
  },
  {
    id: 'loc-sib-base',
    name: 'SLB SIB base',
    thaiName: 'ฐานปฏิบัติการ SLB SIB สงขลา',
    category: 'base',
    categoryLabel: 'ฐานปฏิบัติการ (Base)',
    tripScope: 'in_city',
    areaDescription: 'ต.บ่อยาง อ.เมือง จ.สงขลา',
    keywords: ['slb', 'sib', 'base', 'songkhla', 'สงขลา', 'ฐานสงขลา']
  },
  {
    id: 'loc-songkhla-yard',
    name: 'Songkhla Yard',
    thaiName: 'ลานเก็บพัสดุและอุปกรณ์สงขลา (Songkhla Yard)',
    category: 'base',
    categoryLabel: 'ฐานปฏิบัติการ (Yard)',
    tripScope: 'in_city',
    areaDescription: 'โซนท่าเรือ/โกดัง อ.เมืองสงขลา',
    keywords: ['yard', 'songkhla yard', 'ลานพัก', 'โกดัง', 'ท่าเรือ', 'คลังพัสดุ']
  },
  {
    id: 'loc-hib-s15',
    name: 'SLB HIB S15',
    thaiName: 'ศูนย์ปฏิบัติการพิเศษ S15 (SLB S15 Hub)',
    category: 'base',
    categoryLabel: 'ฐานปฏิบัติการ (Base)',
    tripScope: 'in_city',
    areaDescription: 'โซน S15 หาดใหญ่',
    keywords: ['s15', 'slb s15', 'hib s15']
  },
  {
    id: 'loc-deep-sea-port',
    name: 'ท่าเรือน้ำลึกสงขลา (Songkhla Deep Sea Port)',
    thaiName: 'ท่าเรือน้ำลึกสงขลา (Deep Sea Port)',
    category: 'industrial',
    categoryLabel: 'นอกเมือง (Outside City - 24h)',
    tripScope: 'outside_city',
    areaDescription: 'หัวเขาแดง อ.สิงหนคร จ.สงขลา (เดินทางข้ามแพขนานยนต์)',
    keywords: ['port', 'deep sea', 'ท่าเรือ', 'น้ำลึก', 'สิงหนคร', 'หัวเขาแดง']
  },

  // Airports & Transit
  {
    id: 'loc-hdy-airport',
    name: 'สนามบินนานาชาติหาดใหญ่ (Hat Yai Airport - HDY)',
    thaiName: 'ท่าอากาศยานนานาชาติหาดใหญ่ (HDY)',
    category: 'transit',
    categoryLabel: 'สนามบิน / การเดินทาง',
    tripScope: 'in_city',
    areaDescription: 'ต.คลองหอยโข่ง ใกล้กองบิน 56',
    keywords: ['airport', 'hdy', 'สนามบิน', 'เครื่องบิน', 'แอร์พอร์ต', 'กองบิน 56']
  },
  {
    id: 'loc-hdy-train',
    name: 'สถานีรถไฟชุมทางหาดใหญ่ (Hat Yai Junction Station)',
    thaiName: 'สถานีรถไฟชุมทางหาดใหญ่',
    category: 'transit',
    categoryLabel: 'สถานีรถไฟ',
    tripScope: 'in_city',
    areaDescription: 'ใจกลางเมืองหาดใหญ่ ถนนรถไฟ',
    keywords: ['train', 'station', 'รถไฟ', 'ชุมทางหาดใหญ่', 'สถานี']
  },
  {
    id: 'loc-hdy-bus',
    name: 'สถานีขนส่งผู้โดยสารหาดใหญ่ (Hat Yai Bus Terminal - บขส.)',
    thaiName: 'สถานีขนส่งผู้โดยสาร บขส. หาดใหญ่',
    category: 'transit',
    categoryLabel: 'สถานีขนส่ง',
    tripScope: 'in_city',
    areaDescription: 'ถนนโชติวิทยะกุล อ.หาดใหญ่',
    keywords: ['bus', 'terminal', 'บขส', 'รถทัวร์', 'ขนส่ง']
  },

  // Hospitals & Universities
  {
    id: 'loc-psu-hospital',
    name: 'โรงพยาบาลสงขลานครินทร์ (ม.อ. Hatyai Hospital)',
    thaiName: 'โรงพยาบาล ม.อ. หาดใหญ่',
    category: 'hospital',
    categoryLabel: 'โรงพยาบาล / มหาวิทยาลัย',
    tripScope: 'in_city',
    areaDescription: 'ถนนกาญจนวณิชย์ ต.คอหงส์ อ.หาดใหญ่',
    keywords: ['psu', 'hospital', 'ม.อ.', 'มอ', 'โรงพยาบาลมอ', 'สงขลานครินทร์']
  },
  {
    id: 'loc-psu-campus',
    name: 'มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตหาดใหญ่ (PSU Campus)',
    thaiName: 'ม.อ. วิทยาเขตหาดใหญ่ (ประตู 108 / 109)',
    category: 'hospital',
    categoryLabel: 'มหาวิทยาลัย',
    tripScope: 'in_city',
    areaDescription: 'อ.หาดใหญ่ จ.สงขลา',
    keywords: ['psu campus', 'ม.อ.', 'มหาวิทยาลัย', '108', '109']
  },
  {
    id: 'loc-hatyai-hospital',
    name: 'โรงพยาบาลหาดใหญ่ (Hatyai Hospital)',
    thaiName: 'โรงพยาบาลหาดใหญ่ (รพ.หาดใหญ่)',
    category: 'hospital',
    categoryLabel: 'โรงพยาบาล',
    tripScope: 'in_city',
    areaDescription: 'ถนนรัถการ ต.หาดใหญ่ อ.หาดใหญ่',
    keywords: ['รพ.หาดใหญ่', 'โรงพยาบาลหาดใหญ่', 'hospital']
  },
  {
    id: 'loc-bangkok-hospital-hdy',
    name: 'โรงพยาบาลกรุงเทพหาดใหญ่ (Bangkok Hospital Hatyai)',
    thaiName: 'รพ.กรุงเทพหาดใหญ่',
    category: 'hospital',
    categoryLabel: 'โรงพยาบาล',
    tripScope: 'in_city',
    areaDescription: 'ถนนคลองเรียน 1 อ.หาดใหญ่',
    keywords: ['bangkok hospital', 'กรุงเทพหาดใหญ่', 'คลองเรียน']
  },
  {
    id: 'loc-thaksin-univ',
    name: 'มหาวิทยาลัยทักษิณ สงขลา (Thaksin University)',
    thaiName: 'ม.ทักษิณ วิทยาเขตสงขลา',
    category: 'hospital',
    categoryLabel: 'มหาวิทยาลัย',
    tripScope: 'in_city',
    areaDescription: 'ต.เขารูปช้าง อ.เมือง จ.สงขลา',
    keywords: ['thaksin', 'ทักษิณ', 'เขารูปช้าง']
  },

  // Commercial & Popular Areas
  {
    id: 'loc-central-festival',
    name: 'Central Festival Hatyai (เซ็นทรัล หาดใหญ่)',
    thaiName: 'เซ็นทรัลเฟสติวัล หาดใหญ่',
    category: 'commercial',
    categoryLabel: 'ศูนย์การค้า',
    tripScope: 'in_city',
    areaDescription: 'ถนนกาญจนวณิชย์ แยกคลองหวะ',
    keywords: ['central', 'festival', 'เซ็นทรัล', 'ห้าง', 'คลองหวะ']
  },
  {
    id: 'loc-kim-yong',
    name: 'ตลาดกิมหยง หาดใหญ่ (Kim Yong Market)',
    thaiName: 'ย่านตลาดกิมหยง',
    category: 'commercial',
    categoryLabel: 'ย่านธุรกิจการค้า',
    tripScope: 'in_city',
    areaDescription: 'ถนนศุภสารรังสรรค์ / นิพัทธ์อุทิศ',
    keywords: ['kim yong', 'กิมหยง', 'ตลาด', 'ใจกลางเมือง']
  },
  {
    id: 'loc-lee-gardens',
    name: 'Lee Gardens Plaza (ลีการ์เดนส์ พลาซ่า)',
    thaiName: 'โรงแรมและศูนย์การค้าลีการ์เดนส์',
    category: 'commercial',
    categoryLabel: 'โรงแรม / ย่านใจกลางเมือง',
    tripScope: 'in_city',
    areaDescription: 'ถนนประชาธิปัตย์ หาดใหญ่',
    keywords: ['lee gardens', 'ลีการ์เด้น', 'โรงแรม', 'เสน่หานุสรณ์']
  },
  {
    id: 'loc-samila-beach',
    name: 'แหลมสมิหลา สงขลา (Samila Beach)',
    thaiName: 'หาดสมิหลา / รูปปั้นนางเงือกทอง',
    category: 'commercial',
    categoryLabel: 'แหล่งท่องเที่ยวสงขลา',
    tripScope: 'in_city',
    areaDescription: 'แหลมสมิหลา อ.เมืองสงขลา',
    keywords: ['samila', 'สมิหลา', 'นางเงือก', 'ชายหาดสงขลา']
  },

  // Outside City Destinations (Requires 24-hr advance notice)
  {
    id: 'loc-chalong-industrial',
    name: 'นิคมอุตสาหกรรมภาคใต้ ฉลุง (Chalong Industrial Estate)',
    thaiName: 'นิคมอุตสาหกรรมฉลุง จ.สงขลา',
    category: 'industrial',
    categoryLabel: 'นอกเมือง (Outside City - 24h)',
    tripScope: 'outside_city',
    areaDescription: 'ต.ฉลุง อ.หาดใหญ่ (โซนอุตสาหกรรมชานเมือง)',
    keywords: ['chalong', 'ฉลุง', 'นิคม', 'อุตสาหกรรม']
  },
  {
    id: 'loc-sadao-border',
    name: 'ด่านศุลกากรสะเดา (Sadao Border Customs)',
    thaiName: 'ด่านพรมแดนสะเดา (ไทย-มาเลเซีย)',
    category: 'industrial',
    categoryLabel: 'นอกเมือง (Outside City - 24h)',
    tripScope: 'outside_city',
    areaDescription: 'อ.สะเดา จ.สงขลา (ระยะทาง ~60 กม.)',
    keywords: ['sadao', 'สะเดา', 'ด่านสะเดา', 'มาเลเซีย', 'border']
  },
  {
    id: 'loc-padang-besar',
    name: 'ด่านปาดังเบซาร์ (Padang Besar Border)',
    thaiName: 'ด่านปาดังเบซาร์',
    category: 'industrial',
    categoryLabel: 'นอกเมือง (Outside City - 24h)',
    tripScope: 'outside_city',
    areaDescription: 'อ.สะเดา ติดพรมแดนรัฐปะลิส',
    keywords: ['padang', 'ปาดัง', 'ปาดังเบซาร์']
  },
  {
    id: 'loc-chana-district',
    name: 'อำเภอจะนะ (Chana District Area)',
    thaiName: 'โซนอำเภอจะนะ จ.สงขลา',
    category: 'industrial',
    categoryLabel: 'นอกเมือง (Outside City - 24h)',
    tripScope: 'outside_city',
    areaDescription: 'อ.จะนะ (โรงไฟฟ้าจะนะ / ท่าเรือ)',
    keywords: ['chana', 'จะนะ', 'โรงไฟฟ้าจะนะ']
  }
];

export function searchLocations(query: string): SearchableLocation[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return SEARCHABLE_LOCATIONS.slice(0, 8);

  return SEARCHABLE_LOCATIONS.filter(loc => {
    if (loc.name.toLowerCase().includes(clean)) return true;
    if (loc.thaiName.toLowerCase().includes(clean)) return true;
    if (loc.areaDescription.toLowerCase().includes(clean)) return true;
    if (loc.categoryLabel.toLowerCase().includes(clean)) return true;
    return loc.keywords.some(kw => kw.toLowerCase().includes(clean) || clean.includes(kw.toLowerCase()));
  });
}
