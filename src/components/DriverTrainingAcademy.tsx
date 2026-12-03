import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  Eye,
  FileCheck2,
  Loader2,
  LogIn,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import { db } from '../firebase';
import { DriverApplication, UserProfile } from '../types';
import { cn, handleFirestoreError, OperationType } from '../lib/utils';
import driverSafetyAcademyPhoto from '../assets/images/driver_safety_academy_1796113439432.jpg';

interface DriverTrainingAcademyProps {
  currentUser: any;
  userProfile: UserProfile | null;
  onSignIn: () => void;
  isQuotaExceeded?: boolean;
}

interface DefensiveTechnique {
  id: string;
  stepNumber: string;
  englishTitle: string;
  thaiTitle: string;
  summary: string;
  keyPractice: string[];
}

const DEFENSIVE_TECHNIQUES: DefensiveTechnique[] = [
  {
    id: 'search_horizon',
    stepNumber: '01',
    englishTitle: 'Search to the Horizon',
    thaiTitle: 'มองการณ์ไกลสู่ขอบฟ้า',
    summary:
      'มองไปข้างหน้าให้ไกล 12–15 วินาที (หรือไกลสุดสายตาบนทางหลวง) แทนการจ้องเพียงท้ายรถคันหน้า เพื่อคาดการณ์จุดติดขัด ทางร่วมทางแยก และเหตุฉุกเฉินล่วงหน้า',
    keyPractice: [
      'สังเกตไฟเบรกของรถที่อยู่ไกลออกไป 3–4 คันข้างหน้าเพื่อชะลอความเร็วก่อนถึงจุดเสี่ยง',
      'อ่านป้ายเตือน งานก่อสร้าง ทางโค้ง และทางม้าลายล่วงหน้าก่อนเปลี่ยนเลนหรือชะลอตัว',
    ],
  },
  {
    id: 'space_visibility',
    stepNumber: '02',
    englishTitle: 'Maintain Space and Visibility',
    thaiTitle: 'รักษาระยะห่างและทัศนวิสัย',
    summary:
      'รักษาระยะห่างด้านหน้าอย่างน้อย 3–4 วินาทีในสภาพปกติ (เพิ่มเป็น 5–6+ วินาทีเมื่อฝนตกหรือเวลากลางคืน) และไม่ขับแช่อยู่ในจุดบอดของรถบรรทุกหรือรถคันอื่น',
    keyPractice: [
      'ตรวจสอบพื้นที่ปลอดภัยรอบตัวรถ 360 องศา เพื่อให้มีทางหลบหลีกหากคันหน้าเบรกกะทันหัน',
      'ปรับกระจกมองข้างและกระจกมองหลังให้ครอบคลุมมุมอับ และหลีกเลี่ยงการจอดชิดท้ายรถใหญ่',
    ],
  },
  {
    id: 'eyes_moving',
    stepNumber: '03',
    englishTitle: 'Always Moving Your Eyes',
    thaiTitle: 'กวาดสายตาตลอดเวลา',
    summary:
      'เคลื่อนไหวสายตาอย่างเป็นระบบทุก 5–8 วินาที ทั้งด้านหน้า กระจกมองข้าง ซ้าย-ขวา และกระจกมองหลัง เพื่อป้องกันอาการเหม่อลอยจากการขับทางไกล (Highway Hypnosis)',
    keyPractice: [
      'ก่อนเคลื่อนตัวผ่านสี่แยกหรือทางร่วม ให้กวาดสายตา ซ้าย → ขวา → ซ้าย ทุกครั้งแม้ได้ไฟเขียว',
      'ไม่จ้องสิ่งเร้าหรือหน้าจอใดๆ นานเกิน 1–2 วินาทีขณะรถเคลื่อนที่',
    ],
  },
  {
    id: 'recognize_responsibility',
    stepNumber: '04',
    englishTitle: 'Recognize and Responsibility',
    thaiTitle: 'ตระหนักรู้ภัยและความรับผิดชอบ',
    summary:
      'ระบุความเสี่ยงล่วงหน้าได้ทันท่วงที (คนเดินเท้า มอเตอร์ไซค์ สภาพถนนลื่น ความเหนื่อยล้า) และยึดถือความรับผิดชอบต่อชีวิตผู้โดยสารเป็นหน้าที่หลักของพนักงานขับรถมืออาชีพ',
    keyPractice: [
      'ประเมินสภาพร่างกายและความพร้อมของตนเองก่อนรับงานทุกครั้ง หากไม่พร้อมต้องแจ้งหัวหน้างานทันที',
      'ขับขี่เผื่อความผิดพลาดของผู้อื่นบนท้องถนนเสมอ ไม่เอาอารมณ์มาตัดสินในการขับขี่',
    ],
  },
  {
    id: 'control_be_seen',
    stepNumber: '05',
    englishTitle: 'Take Control and Be Seen',
    thaiTitle: 'ควบคุมสถานการณ์และทำให้ผู้อื่นมองเห็น',
    summary:
      'สื่อสารเจตนาให้ผู้ร่วมทางทราบอย่างชัดเจนและล่วงหน้าด้วยไฟเลี้ยว ไฟเบรก ไฟหน้า แตรเตือนเมื่อจำเป็น และการสบตาผู้ร่วมทางเพื่อยืนยันว่าอีกฝ่ายเห็นรถของเราแล้ว',
    keyPractice: [
      'เปิดไฟเลี้ยวล่วงหน้าอย่างน้อย 30 เมตร (3–5 วินาที) ก่อนเปลี่ยนเลนหรือเลี้ยวทุกครั้ง',
      'เปิดไฟหน้าในเวลาโพล้เพล้ ฝนตก หรือเส้นทางหมอกลงจัด เพื่อให้รถอื่นมองเห็นได้ชัดเจน',
    ],
  },
];

interface FlowersItem {
  letter: string;
  keyword: string;
  thaiName: string;
  checkDetail: string;
}

const FLOWERS_CHECKLIST: FlowersItem[] = [
  {
    letter: 'F',
    keyword: 'Fuel & Fluids',
    thaiName: 'น้ำมันเชื้อเพลิงและของเหลว',
    checkDetail: 'ตรวจปริมาณน้ำมันเชื้อเพลิง น้ำมันเบรก น้ำมันพวงมาลัยพาวเวอร์ และน้ำยาฉีดกระจกให้พร้อมตลอดเส้นทาง',
  },
  {
    letter: 'L',
    keyword: 'Lights & Signals',
    thaiName: 'ระบบไฟส่องสว่างและสัญญาณ',
    checkDetail: 'ทดสอบไฟหน้าสูง-ต่ำ ไฟตัดหมอก ไฟเลี้ยว ไฟเบรก ไฟฉุกเฉิน ไฟถอยหลัง และไฟส่องป้ายทะเบียน',
  },
  {
    letter: 'O',
    keyword: 'Oil & Leaks',
    thaiName: 'น้ำมันเครื่องและรอยรั่วซึม',
    checkDetail: 'วัดระดับน้ำมันเครื่องด้วยก้านวัดและก้มตรวจใต้ท้องรถว่าไม่มีคราบน้ำมันหรือของเหลวรั่วซึม',
  },
  {
    letter: 'W',
    keyword: 'Water & Wipers / Windows',
    thaiName: 'น้ำหล่อเย็น ใบปัดน้ำฝน และกระจก',
    checkDetail: 'เช็กระดับน้ำหม้อน้ำถังพัก ยางใบปัดน้ำฝนไม่เสื่อมสภาพ และทำความสะอาดกระจกบานหน้า-หลัง-ข้างให้ใสชัดเจน',
  },
  {
    letter: 'E',
    keyword: 'Electrics & Emergency Kit',
    thaiName: 'ระบบไฟฟ้าและอุปกรณ์ฉุกเฉิน',
    checkDetail: 'ตรวจสอบแบตเตอรี่ แตร ระบบแอร์ กล้องบันทึกภาพ GPS รวมถึงถังดับเพลิง ชุดปฐมพยาบาล และป้ายสามเหลี่ยม',
  },
  {
    letter: 'R',
    keyword: 'Rubber (Tires & Belts)',
    thaiName: 'ยางรถยนต์ ยางอะไหล่ และสายพาน',
    checkDetail: 'เช็กความลึกดอกยาง แรงดันลมยางตามสเปก แก้มยางไม่บวมฉีก น็อตล้อแน่น ยางอะไหล่พร้อม และสายพานไม่แตกลาย',
  },
  {
    letter: 'S',
    keyword: 'Suspension, Steering & Safety Belts',
    thaiName: 'ช่วงล่าง พวงมาลัย เบรก และเข็มขัดนิรภัย',
    checkDetail: 'ตรวจการคืนตัวของพวงมาลัย เบรกมือ ช่วงล่างไม่มีเสียงผิดปกติ และเข็มขัดนิรภัยทุกที่นั่งล็อกแน่นสมบูรณ์',
  },
];

interface AssessmentQuestion {
  id: string;
  topic: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'q1',
    topic: '1. Search to the Horizon',
    question:
      'หลักการ "Search to the Horizon" ในการขับขี่เชิงป้องกัน แนะนำให้พนักงานขับรถมองการณ์ไกลไปข้างหน้าประมาณกี่วินาที?',
    options: [
      '2–3 วินาที เฉพาะกันชนท้ายรถคันหน้า',
      '12–15 วินาทีล่วงหน้า (หรือไกลสุดสายตาบนทางหลวง) เพื่อคาดการณ์เหตุการณ์ล่วงหน้า',
      'มองเฉพาะตอนที่จะเปลี่ยนเลนเท่านั้น',
    ],
    correctIndex: 1,
    explanation: 'การมองล่วงหน้า 12–15 วินาทีช่วยให้เห็นรถชะลอตัว จุดก่อสร้าง และความเสี่ยงได้ก่อนถึงจุดเกิดเหตุ',
  },
  {
    id: 'q2',
    topic: '2. Maintain Space & Visibility',
    question:
      'เมื่อต้องขับรถรับ-ส่งผู้โดยสารในขณะที่ฝนตกหนักหรือเวลากลางคืน ควรปฏิบัติตามหลัก "Maintain Space and Visibility" อย่างไร?',
    options: [
      'ขับจี้รถคันหน้าเพื่ออาศัยไฟท้ายนำทาง',
      'เพิ่มระยะห่างความปลอดภัยจาก 3–4 วินาที เป็น 5–6+ วินาที และหลีกเลี่ยงจุดบอดของรถใหญ่',
      'เปิดไฟฉุกเฉินวิ่งตลอดทางโดยไม่ต้องเว้นระยะห่าง',
    ],
    correctIndex: 1,
    explanation: 'ถนนลื่นและทัศนวิสัยต่ำต้องใช้ระยะเบรกมากขึ้น จึงต้องเพิ่มระยะเว้นว่างเป็น 5–6+ วินาทีและไม่อยู่ในจุดบอด',
  },
  {
    id: 'q3',
    topic: '3. Always Moving Your Eyes',
    question:
      'หลักการ "Always Moving Your Eyes" กำหนดให้กวาดสายตาตรวจสอบกระจกมองข้างและกระจกมองหลังบ่อยเพียงใด?',
    options: [
      'ทุกๆ 5–8 วินาที และกวาดซ้าย-ขวา-ซ้ายก่อนผ่านทางแยกทุกครั้ง',
      'ชั่วโมงละ 1 ครั้งเมื่อรู้สึกง่วง',
      'ดูเฉพาะตอนถอยหลังเข้าจอดเท่านั้น',
    ],
    correctIndex: 0,
    explanation: 'การกวาดสายตาทุก 5–8 วินาทีช่วยให้รู้สถานการณ์รอบคันตลอดเวลาและป้องกันอาการเหม่อลอยทางไกล',
  },
  {
    id: 'q4',
    topic: '4 & 5. Recognize/Responsibility & Take Control / Be Seen',
    question:
      'เมื่อพบรถจักรยานยนต์กำลังลังเลที่จะตัดหน้าในทางร่วม ข้อใดสะท้อนหลัก "Take Control and Be Seen" ร่วมกับ "Recognize & Responsibility" ได้ถูกต้องที่สุด?',
    options: [
      'เร่งความเร็วแซงขึ้นไปทันทีเพื่อไม่ให้เสียเวลา',
      'ชะลอความเร็ว เตรียมพร้อมเบรก สื่อสารด้วยไฟหน้า/แตรสั้นๆ และสบตาให้มั่นใจว่าอีกฝ่ายเห็นเราแล้ว',
      'ไม่ต้องชะลอเพราะเราเป็นทางเอก',
    ],
    correctIndex: 1,
    explanation: 'พนักงานขับรถมืออาชีพต้องตระหนักรู้ความเสี่ยง เผื่อความผิดพลาดของผู้อื่น และส่งสัญญาณให้เห็นชัดเจน',
  },
  {
    id: 'q5',
    topic: 'Vehicle Inspection: F.L.O.W.E.R.S',
    question:
      'ในการตรวจสภาพรถก่อนออกเดินทางด้วยเทคนิค F.L.O.W.E.R.S ตัวอักษร "W" และ "R" หมายถึงการตรวจจุดใดตามลำดับ?',
    options: [
      'W = Water & Wipers (น้ำหม้อน้ำ/ใบปัดน้ำฝน/กระจก) และ R = Rubber (ดอกยาง/ลมยาง/สายพาน)',
      'W = Weight (น้ำหนักสัมภาระ) และ R = Radio (วิทยุสื่อสาร)',
      'W = Wash (ล้างรถ) และ R = Route (เส้นทาง)',
    ],
    correctIndex: 0,
    explanation: 'F=Fuel/Fluids, L=Lights, O=Oil/Leaks, W=Water/Wipers/Windows, E=Electrics/Emergency, R=Rubber, S=Suspension/Steering/Seatbelts',
  },
  {
    id: 'q6',
    topic: 'Safety Limitation: 16-Hour Rule',
    question:
      'ตามกฎความปลอดภัย 16-Hour Rule ของ ATC Transportation ข้อใดถูกต้องเกี่ยวกับการจำกัดเวลาปฏิบัติงานขับขี่?',
    options: [
      'สามารถขับต่อเนื่องได้ 16 ชั่วโมงรวดโดยไม่ต้องพักเบรก',
      'เวลารวมทั้งหมดตั้งแต่เริ่มเตรียมรถจนจบงานต้องไม่เกิน 16 ชั่วโมงต่อรอบ และต้องพักเบรกทุก 2 ชม. รวมถึงพักผ่อนก่อนเริ่มกะใหม่อย่างน้อย 8 ชม.',
      'ใช้กฎ 16 ชั่วโมงเฉพาะการเดินทางในเมืองเท่านั้น',
    ],
    correctIndex: 1,
    explanation: 'กฎ 16 ชั่วโมงจำกัดเพดานชั่วโมงปฏิบัติงานรวมสูงสุดไม่เกิน 16 ชม. เพื่อป้องกันความเหนื่อยล้าและหลับในของผู้ขับขี่',
  },
];

export default function DriverTrainingAcademy({
  currentUser,
  userProfile,
  onSignIn,
  isQuotaExceeded,
}: DriverTrainingAcademyProps) {
  const [imgError, setImgError] = useState(false);
  const [existingApp, setExistingApp] = useState<DriverApplication | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);

  // Interactive Training Progress State
  const [activeStage, setActiveStage] = useState<'defensive' | 'flowers' | 'rule16' | 'assessment'>('defensive');
  const [completedTechniques, setCompletedTechniques] = useState<string[]>([
    'search_horizon',
    'space_visibility',
    'eyes_moving',
    'recognize_responsibility',
    'control_be_seen',
  ]);
  const [checkedFlowers, setCheckedFlowers] = useState<string[]>(FLOWERS_CHECKLIST.map((f) => f.letter));
  const [dutyStartHour, setDutyStartHour] = useState<number>(6);
  const [plannedDutyHours, setPlannedDutyHours] = useState<number>(12);
  const [rule16Acknowledged, setRule16Acknowledged] = useState<boolean>(false);

  // Assessment State
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [assessmentSubmitted, setAssessmentSubmitted] = useState(false);

  // Application Submission Form
  const [driverName, setDriverName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [nationalIdOrLicense, setNationalIdOrLicense] = useState('');
  const [licenseType, setLicenseType] = useState('ใบอนุญาตขับรถยนต์สาธารณะ (ท.2 / สาธารณะ)');
  const [yearsOfExperience, setYearsOfExperience] = useState<number>(3);
  const [experience, setExperience] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleType, setVehicleType] = useState('VIP Cabin Van');
  const [vehicleCapacity, setVehicleCapacity] = useState<number>(10);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setExistingApp(null);
      return;
    }
    setDriverName((prev) => prev || userProfile?.name || currentUser.displayName || '');
    setPhoneNumber((prev) => prev || userProfile?.phoneNumber || '');

    setLoadingExisting(true);
    const q = query(collection(db, 'driverApplications'), where('uid', '==', currentUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const docs = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as DriverApplication)
            .sort((a, b) => {
              const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
              const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
              return tB - tA;
            });
          setExistingApp(docs[0]);
        } else {
          setExistingApp(null);
        }
        setLoadingExisting(false);
      },
      (err) => {
        console.warn('Could not load existing driver applications:', err);
        setLoadingExisting(false);
      }
    );

    return () => unsub();
  }, [currentUser, userProfile]);

  const assessmentResult = useMemo(() => {
    let correct = 0;
    ASSESSMENT_QUESTIONS.forEach((q) => {
      if (answers[q.id] === q.correctIndex) {
        correct += 1;
      }
    });
    const total = ASSESSMENT_QUESTIONS.length;
    const score = Math.round((correct / total) * 100);
    const allAnswered = ASSESSMENT_QUESTIONS.every((q) => typeof answers[q.id] === 'number');
    const passed = allAnswered && correct >= 5; // >= 80% (5/6)
    return { correct, total, score, allAnswered, passed };
  }, [answers]);

  const allTechniquesReady = completedTechniques.length === DEFENSIVE_TECHNIQUES.length;
  const allFlowersReady = checkedFlowers.length === FLOWERS_CHECKLIST.length;
  const trainingPrerequisitesReady = allTechniquesReady && allFlowersReady && rule16Acknowledged;

  const simulatedEndHour = (dutyStartHour + plannedDutyHours) % 24;
  const isRule16Compliant = plannedDutyHours <= 16;

  const toggleTechnique = (id: string) => {
    setCompletedTechniques((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleFlowerLetter = (letter: string) => {
    setCheckedFlowers((prev) =>
      prev.includes(letter) ? prev.filter((item) => item !== letter) : [...prev, letter]
    );
  };

  const handleGradeAssessment = () => {
    setAssessmentSubmitted(true);
    setSubmitError(null);
  };

  const handleSubmitDriverApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!currentUser) {
      onSignIn();
      return;
    }
    if (isQuotaExceeded) {
      setSubmitError('โควต้าการบันทึกข้อมูลของระบบเต็มสำหรับวันนี้ กรุณาลองใหม่วันพรุ่งนี้');
      return;
    }
    if (!trainingPrerequisitesReady) {
      setSubmitError(
        'กรุณายืนยันการเรียนรู้ครบทั้ง 3 ส่วน (Defensive Driving 5 เทคนิค, F.L.O.W.E.R.S และรับทราบกฎ 16-Hour Rule)'
      );
      return;
    }
    if (!assessmentResult.passed) {
      setAssessmentSubmitted(true);
      setSubmitError('กรุณาทำแบบทดสอบประเมินผลให้ผ่านเกณฑ์อย่างน้อย 5 ใน 6 ข้อ (80% ขึ้นไป) ก่อนส่งใบสมัคร');
      return;
    }
    if (!driverName.trim() || !phoneNumber.trim() || !vehiclePlate.trim() || !experience.trim()) {
      setSubmitError('กรุณากรอกชื่อ เบอร์โทรศัพท์ ประสบการณ์ขับขี่ และข้อมูลรถยนต์ให้ครบถ้วน');
      return;
    }

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'driverApplications'), {
        uid: currentUser.uid,
        email: currentUser.email || '',
        driverName: driverName.trim(),
        phoneNumber: phoneNumber.trim(),
        experience: experience.trim(),
        vehiclePlate: vehiclePlate.trim().toUpperCase(),
        vehicleType: vehicleType.trim(),
        vehicleCapacity: Number(vehicleCapacity) || 4,
        nationalIdOrLicense: nationalIdOrLicense.trim(),
        licenseType,
        yearsOfExperience: Number(yearsOfExperience) || 0,
        defensiveDrivingModulesCompleted: completedTechniques,
        flowersInspectionMastered: allFlowersReady,
        sixteenHourRuleAcknowledged: rule16Acknowledged,
        assessmentScore: assessmentResult.score,
        assessmentCorrectCount: assessmentResult.correct,
        assessmentTotalCount: assessmentResult.total,
        assessmentPassed: assessmentResult.passed,
        trainingCompletedAt: serverTimestamp(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });

      setSubmitSuccess(
        `ส่งใบสมัครและผลประเมิน Defensive Driving (${assessmentResult.score}%) สำเร็จแล้ว ทีมงาน Admin จะตรวจสอบและอนุมัติสิทธิ์คนขับให้คุณโดยเร็ว`
      );
    } catch (err) {
      console.error('Driver training application submit error:', err);
      setSubmitError('ไม่สามารถส่งใบสมัครฝึกอบรมได้ กรุณาลองใหม่อีกครั้ง');
      try {
        handleFirestoreError(err, OperationType.CREATE, 'driverApplications');
      } catch {
        // handled by UI message
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Driver Career & Academy Overview Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[220px] bg-slate-900">
            {!imgError ? (
              <img
                src={driverSafetyAcademyPhoto}
                alt="ATC Transportation Driver Pre-Trip Inspection & Training Academy"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 to-emerald-950 flex items-center justify-center">
                <ShieldCheck className="w-12 h-12 text-emerald-300" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white space-y-1">
              <p className="text-xs font-semibold text-emerald-300">
                ATC Driver Academy · Safety Certification
              </p>
              <p className="text-base font-bold leading-snug">
                อบรมและประเมินมาตรฐานความปลอดภัยก่อนร่วมทีมพนักงานขับรถมืออาชีพ
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span className="font-bold text-emerald-700">ร่วมงานกับ ATC Transportation</span>
                <span aria-hidden="true">·</span>
                <span>Defensive Driving 5 Techniques</span>
                <span aria-hidden="true">·</span>
                <span>F.L.O.W.E.R.S Inspection</span>
                <span aria-hidden="true">·</span>
                <span>16-Hour Rule</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight text-balance">
                หลักสูตรฝึกอบรมและประเมินผลสำหรับผู้สมัครพนักงานขับรถ ATC Transportation
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                พนักงานขับรถของ <strong>ATC Transportation</strong> ดูแลผู้โดยสารองค์กรและแขก VIP ด้วยมาตรฐานความปลอดภัยสูงสุด ผู้สมัครต้องศึกษาและผ่านการประเมินทั้ง 3 หลักสูตรบังคับก่อนส่งใบสมัครเพื่อให้ทีม Admin อนุมัติเข้าปฏิบัติงาน
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-xs">
              <div className="space-y-1">
                <p className="font-bold text-slate-900">01. Defensive Driving (5 หลัก)</p>
                <p className="text-slate-600">ทักษะขับขี่เชิงป้องกัน คาดการณ์ภัย รักษาระยะ และสื่อสารชัดเจน</p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-slate-900">02. F.L.O.W.E.R.S Check</p>
                <p className="text-slate-600">ขั้นตอนตรวจสภาพรถ 7 หมวดก่อนออกปฏิบัติงานทุกเที่ยววิ่ง</p>
              </div>
              <div className="space-y-1">
                <p className="font-bold text-slate-900">03. 16-Hour Quality Rule</p>
                <p className="text-slate-600">จำกัดชั่วโมงงานไม่เกิน 16 ชม./รอบ เพื่อป้องกันความล้าและหลับใน</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Existing Application Status Card */}
      {!loadingExisting && existingApp && (
        <div
          className={cn(
            'rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
            existingApp.status === 'approved'
              ? 'bg-emerald-50 border-emerald-200'
              : existingApp.status === 'rejected'
              ? 'bg-rose-50 border-rose-200'
              : 'bg-indigo-50 border-indigo-200'
          )}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="text-slate-900">
                สถานะใบสมัครพนักงานขับรถล่าสุด: {existingApp.driverName} ({existingApp.vehiclePlate})
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={cn(
                  existingApp.status === 'approved'
                    ? 'text-emerald-700'
                    : existingApp.status === 'rejected'
                    ? 'text-rose-700'
                    : 'text-indigo-700'
                )}
              >
                {existingApp.status === 'approved'
                  ? 'อนุมัติแล้ว (เข้าใช้งานแท็บ Driver Dashboard ได้เลย)'
                  : existingApp.status === 'rejected'
                  ? 'ไม่ผ่านการพิจารณา (สามารถทบทวนและสมัครใหม่ได้)'
                  : 'รอ Admin ตรวจสอบและอนุมัติ'}
              </span>
            </div>
            {typeof existingApp.assessmentScore === 'number' && (
              <p className="text-xs text-slate-600 tabular-nums">
                ผลประเมิน Defensive Driving &amp; Safety: <strong>{existingApp.assessmentScore}%</strong>{' '}
                {existingApp.flowersInspectionMastered ? '· F.L.O.W.E.R.S ครบถ้วน' : ''}{' '}
                {existingApp.sixteenHourRuleAcknowledged ? '· ยืนยันกฎ 16 ชั่วโมงแล้ว' : ''}
              </p>
            )}
          </div>
          {existingApp.status === 'approved' && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('switch-tab', { detail: 'driver' }))}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
            >
              เปิดหน้างานพนักงานขับรถ
            </button>
          )}
        </div>
      )}

      {/* Stage Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-sm">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveStage('defensive')}
            className={cn(
              'px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors',
              activeStage === 'defensive'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span className="truncate">1. Defensive Driving ({completedTechniques.length}/5)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStage('flowers')}
            className={cn(
              'px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors',
              activeStage === 'flowers'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <Wrench className="w-4 h-4 shrink-0" />
            <span className="truncate">2. ตรวจรถ F.L.O.W.E.R.S ({checkedFlowers.length}/7)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStage('rule16')}
            className={cn(
              'px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors',
              activeStage === 'rule16'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="truncate">3. กฎเวลาขับขี่ 16 ชม.</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStage('assessment')}
            className={cn(
              'px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors',
              activeStage === 'assessment'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100'
            )}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">4. แบบประเมิน &amp; สมัครคนขับ</span>
          </button>
        </div>
      </div>

      {/* Stage 1: Defensive Driving 5 Techniques */}
      {activeStage === 'defensive' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h4 className="text-lg sm:text-xl font-black text-slate-900">
                บทเรียนที่ 1 · 5 เทคนิคการขับขี่เชิงป้องกัน (Defensive Driving Skill &amp; Techniques)
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                ศึกษาวิธีปฏิบัติทั้ง 5 เทคนิคให้ครบถ้วนและทำเครื่องหมายรับทราบในแต่ละข้อก่อนเข้าสู่บทเรียนถัดไป
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-indigo-700 tabular-nums shrink-0">
              ยืนยันแล้ว {completedTechniques.length} / {DEFENSIVE_TECHNIQUES.length} เทคนิค
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {DEFENSIVE_TECHNIQUES.map((tech) => {
              const checked = completedTechniques.includes(tech.id);
              return (
                <div key={tech.id} className="py-5 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1">
                    <span className="text-base font-mono font-black text-indigo-600 tabular-nums pt-0.5 shrink-0">
                      {tech.stepNumber}.
                    </span>
                    <div className="space-y-2">
                      <div>
                        <h5 className="text-base font-black text-slate-900">
                          {tech.englishTitle} <span className="font-semibold text-slate-500">({tech.thaiTitle})</span>
                        </h5>
                        <p className="text-sm text-slate-700 leading-relaxed mt-1">{tech.summary}</p>
                      </div>
                      <ul className="space-y-1 text-xs text-slate-600">
                        {tech.keyPractice.map((kp, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-indigo-500 font-bold">·</span>
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleTechnique(tech.id)}
                    className={cn(
                      'self-start px-4 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                      checked
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    )}
                  >
                    <CheckCircle2 className={cn('w-4 h-4', checked ? 'text-emerald-600' : 'text-slate-400')} />
                    <span>{checked ? 'เข้าใจและพร้อมปฏิบัติ' : 'ยืนยันการเรียนรู้'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setActiveStage('flowers')}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              ถัดไป · บทเรียนการตรวจสภาพรถ F.L.O.W.E.R.S
            </button>
          </div>
        </div>
      )}

      {/* Stage 2: F.L.O.W.E.R.S Vehicle Inspection */}
      {activeStage === 'flowers' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h4 className="text-lg sm:text-xl font-black text-slate-900">
                บทเรียนที่ 2 · การตรวจเช็กสภาพรถก่อนเดินทางด้วยเทคนิค F.L.O.W.E.R.S
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                พนักงานขับรถ ATC Transportation ทุกคนต้องตรวจเช็กทั้ง 7 หมวดก่อนออกรถทุกวัน เพื่อป้องกันเหตุขัดข้องระหว่างทาง
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-indigo-700 tabular-nums shrink-0">
              ฝึกตรวจครบ {checkedFlowers.length} / 7 หมวด
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FLOWERS_CHECKLIST.map((item) => {
              const checked = checkedFlowers.includes(item.letter);
              return (
                <button
                  key={item.letter}
                  type="button"
                  onClick={() => toggleFlowerLetter(item.letter)}
                  className={cn(
                    'text-left p-4 rounded-xl border transition-colors flex items-start gap-4 cursor-pointer',
                    checked
                      ? 'bg-emerald-50/50 border-emerald-300'
                      : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                  )}
                >
                  <div
                    className={cn(
                      'w-10 h-10 rounded-xl font-mono font-black text-lg flex items-center justify-center shrink-0',
                      checked ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
                    )}
                  >
                    {item.letter}
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-black text-slate-900">
                        {item.keyword} <span className="font-semibold text-slate-500">· {item.thaiName}</span>
                      </p>
                      <CheckCircle2
                        className={cn('w-4 h-4 shrink-0', checked ? 'text-emerald-600' : 'text-slate-300')}
                      />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.checkDetail}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveStage('defensive')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
            >
              ย้อนกลับ
            </button>
            <button
              type="button"
              onClick={() => setActiveStage('rule16')}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              ถัดไป · กฎจำกัดชั่วโมงขับขี่ 16-Hour Rule
            </button>
          </div>
        </div>
      )}

      {/* Stage 3: 16-Hour Rule Quality Driving Time Limitation */}
      {activeStage === 'rule16' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="pb-4 border-b border-slate-200">
            <h4 className="text-lg sm:text-xl font-black text-slate-900">
              บทเรียนที่ 3 · กฎ 16 ชั่วโมงเพื่อคุณภาพและความปลอดภัยในการขับขี่ (16-Hour Rule)
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              จำกัดระยะเวลาปฏิบัติงานรวมทั้งหมดเพื่อป้องกันความเหนื่อยล้าสะสม (Driver Fatigue) และภาวะหลับใน
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <p className="text-2xl font-black text-slate-900 tabular-nums">≤ 16 ชม.</p>
              <p className="text-xs font-bold text-slate-900">เพดานเวลาปฏิบัติงานรวมต่อรอบ (Duty Window)</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                นับตั้งแต่เริ่มตรวจรถ F.L.O.W.E.R.S และออกเดินทางรับผู้โดยสารคนแรก จนถึงเวลาส่งผู้โดยสารคนสุดท้ายและนำรถกลับเข้าจุดจอด
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <p className="text-2xl font-black text-slate-900 tabular-nums">ทุก 2 ชม.</p>
              <p className="text-xs font-bold text-slate-900">หยุดพักเบรกฟื้นฟูสมาธิ 15 นาที</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                ทุกๆ 2 ชั่วโมงของการขับขี่ (หรือระยะทาง 150–200 กม.) ต้องจอดพักในจุดแวะพักที่ปลอดภัยอย่างน้อย 15 นาที
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <p className="text-2xl font-black text-slate-900 tabular-nums">≥ 8 ชม.</p>
              <p className="text-xs font-bold text-slate-900">เวลาพักผ่อนต่อเนื่องก่อนเริ่มกะถัดไป</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                ต้องมีเวลาพักผ่อนนอนหลับที่มีคุณภาพอย่างน้อย 8 ชั่วโมงเต็มก่อนรับงานรอบใหม่ หากล้าต้องแจ้ง Admin เพื่อเปลี่ยนกะทันที
              </p>
            </div>
          </div>

          {/* Interactive 16-Hour Duty Window Simulator */}
          <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-sm font-black text-slate-900">
                แบบจำลองตรวจสอบชั่วโมงงานตามกฎ 16-Hour Rule (Interactive Safety Check)
              </h5>
              <span
                className={cn(
                  'text-xs font-bold inline-flex items-center gap-1.5',
                  isRule16Compliant ? 'text-emerald-700' : 'text-rose-700'
                )}
              >
                {isRule16Compliant ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ผ่านเกณฑ์ความปลอดภัย (ภายใน 16 ชั่วโมง)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    <span>เกินเพดาน 16 ชั่วโมง — ต้องจัดคนขับสับเปลี่ยนหรือค้างคืน</span>
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  เวลาเริ่มเตรียมรถ / ออกกะ (น.)
                </label>
                <select
                  value={dutyStartHour}
                  onChange={(e) => setDutyStartHour(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 tabular-nums"
                >
                  {[4, 5, 6, 7, 8, 9, 10, 12, 14].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00 น.
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  ชั่วโมงงานรวมในรอบนั้น: <strong className="tabular-nums">{plannedDutyHours} ชั่วโมง</strong>
                </label>
                <input
                  type="range"
                  min={4}
                  max={20}
                  value={plannedDutyHours}
                  onChange={(e) => setPlannedDutyHours(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs space-y-0.5">
                <span className="text-slate-500 block">เวลาสิ้นสุดกะโดยประมาณ</span>
                <span
                  className={cn(
                    'text-sm font-black tabular-nums',
                    isRule16Compliant ? 'text-slate-900' : 'text-rose-700'
                  )}
                >
                  {String(simulatedEndHour).padStart(2, '0')}:00 น. ({plannedDutyHours} ชม. รวม)
                </span>
              </div>
            </div>
          </div>

          <label
            className={cn(
              'flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors',
              rule16Acknowledged
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-amber-50/70 border-amber-200 text-slate-800'
            )}
          >
            <input
              type="checkbox"
              checked={rule16Acknowledged}
              onChange={(e) => setRule16Acknowledged(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-xs sm:text-sm font-bold leading-relaxed">
              ข้าพเจ้ารับทราบและยินดีปฏิบัติตามกฎ 16-Hour Rule (ปฏิบัติงานรวมไม่เกิน 16 ชั่วโมงต่อรอบ หยุดพักทุก 2 ชั่วโมง และพักผ่อนไม่น้อยกว่า 8 ชั่วโมงก่อนเริ่มกะถัดไป) เพื่อความปลอดภัยของผู้โดยสาร ATC Transportation
            </span>
          </label>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveStage('flowers')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
            >
              ย้อนกลับ
            </button>
            <button
              type="button"
              onClick={() => setActiveStage('assessment')}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black transition-colors cursor-pointer"
            >
              ถัดไป · ทำแบบทดสอบประเมินผล &amp; ส่งใบสมัคร
            </button>
          </div>
        </div>
      )}

      {/* Stage 4: Assessment Quiz + Driver Application Form */}
      {activeStage === 'assessment' && (
        <div className="space-y-6">
          {/* Training Readiness Summary Strip */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
              <span className={allTechniquesReady ? 'text-emerald-700' : 'text-amber-700'}>
                {allTechniquesReady ? '✓' : '○'} Defensive Driving ({completedTechniques.length}/5)
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={allFlowersReady ? 'text-emerald-700' : 'text-amber-700'}>
                {allFlowersReady ? '✓' : '○'} F.L.O.W.E.R.S ({checkedFlowers.length}/7)
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={rule16Acknowledged ? 'text-emerald-700' : 'text-amber-700'}>
                {rule16Acknowledged ? '✓' : '○'} ยืนยันกฎ 16-Hour Rule
              </span>
            </div>
            {!rule16Acknowledged && (
              <button
                type="button"
                onClick={() => setActiveStage('rule16')}
                className="text-xs font-bold text-indigo-700 underline underline-offset-4 cursor-pointer"
              >
                ไปกดยืนยันกฎ 16 ชั่วโมงก่อนส่งใบสมัคร
              </button>
            )}
          </div>

          {/* Interactive Assessment Quiz */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h4 className="text-lg font-black text-slate-900">
                  แบบทดสอบประเมินผลหลักสูตร (Defensive Driving · F.L.O.W.E.R.S · 16-Hour Rule)
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  ตอบคำถามทั้ง 6 ข้อให้ผ่านเกณฑ์อย่างน้อย 5 ข้อ (80%) เพื่อรับรองความพร้อมก่อนลงทะเบียนเป็นพนักงานขับรถ
                </p>
              </div>
              {assessmentSubmitted && (
                <div
                  className={cn(
                    'px-4 py-2 rounded-xl text-xs font-black tabular-nums border shrink-0',
                    assessmentResult.passed
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  )}
                >
                  คะแนน: {assessmentResult.correct}/{assessmentResult.total} ({assessmentResult.score}%){' '}
                  {assessmentResult.passed ? '— ผ่านเกณฑ์' : '— กรุณาทบทวนและตอบใหม่'}
                </div>
              )}
            </div>

            <div className="space-y-6">
              {ASSESSMENT_QUESTIONS.map((q, qIdx) => {
                const chosen = answers[q.id];
                const isCorrect = chosen === q.correctIndex;
                return (
                  <div key={q.id} className="space-y-2.5 pb-5 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <p className="text-xs font-bold text-indigo-700">{q.topic}</p>
                    <p className="text-sm font-bold text-slate-900">
                      {qIdx + 1}. {q.question}
                    </p>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        return (
                          <label
                            key={optIdx}
                            className={cn(
                              'flex items-start gap-3 p-3 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors',
                              selected
                                ? assessmentSubmitted
                                  ? optIdx === q.correctIndex
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                                    : 'bg-rose-50 border-rose-400 text-rose-950 font-semibold'
                                  : 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                                : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100'
                            )}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={selected}
                              onChange={() => {
                                setAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                                if (assessmentSubmitted) setAssessmentSubmitted(false);
                              }}
                              className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>

                    {assessmentSubmitted && (
                      <p
                        className={cn(
                          'text-xs font-medium px-3 py-2 rounded-lg',
                          isCorrect ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'
                        )}
                      >
                        {isCorrect ? 'ถูกต้อง: ' : 'คำอธิบายเพิ่มเติม: '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-500 tabular-nums">
                ตอบแล้ว {Object.keys(answers).length} / {ASSESSMENT_QUESTIONS.length} ข้อ
              </span>
              <button
                type="button"
                onClick={handleGradeAssessment}
                disabled={!assessmentResult.allAnswered}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                ตรวจคะแนนแบบประเมิน
              </button>
            </div>
          </div>

          {/* Driver Personal & Vehicle Registration Form */}
          <form
            onSubmit={handleSubmitDriverApplication}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6"
          >
            <div className="pb-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-lg font-black text-slate-900">
                  แบบฟอร์มลงทะเบียนผู้สมัครพนักงานขับรถและข้อมูลรถยนต์ (Driver Registration)
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  ข้อมูลการอบรมและผลคะแนนประเมิน Defensive Driving จะถูกแนบไปพร้อมใบสมัครเพื่อให้ Admin พิจารณาอนุมัติ
                </p>
              </div>
              <Award className="w-6 h-6 text-indigo-600 shrink-0 hidden sm:block" />
            </div>

            {!currentUser && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-bold text-amber-950">
                  กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ใช้รับงานคนขับ ก่อนกดส่งใบสมัคร
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>เข้าสู่ระบบ Google</span>
                </button>
              </div>
            )}

            {submitError && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                {submitError}
              </div>
            )}

            {submitSuccess && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ชื่อ-นามสกุล ผู้สมัคร (Driver Name) *</label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="ชื่อ-นามสกุล ตรงตามใบขับขี่"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">เบอร์โทรศัพท์ติดต่อ (Phone Number) *</label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="081-234-5678"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ประสบการณ์ขับขี่ (ปี)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={yearsOfExperience}
                  onChange={(e) => setYearsOfExperience(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ประเภทใบอนุญาตขับขี่ (License Type) *</label>
                <select
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="ใบอนุญาตขับรถยนต์สาธารณะ (ท.2 / สาธารณะ)">
                    ใบอนุญาตขับรถยนต์สาธารณะ (ท.2 / สาธารณะ)
                  </option>
                  <option value="ใบอนุญาตขับรถยนต์ส่วนบุคคล (5 ปี)">
                    ใบอนุญาตขับรถยนต์ส่วนบุคคล (5 ปี)
                  </option>
                  <option value="ใบอนุญาตขับรถขนส่ง (บ.2 / ท.3)">
                    ใบอนุญาตขับรถขนส่ง (บ.2 / ท.3)
                  </option>
                </select>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">เลขที่ใบอนุญาตขับขี่ (License No.)</label>
                <input
                  type="text"
                  value={nationalIdOrLicense}
                  onChange={(e) => setNationalIdOrLicense(e.target.value)}
                  placeholder="ระบุเลขที่ใบอนุญาตขับขี่"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ทะเบียนรถ (Plate No.) *</label>
                <input
                  type="text"
                  required
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  placeholder="เช่น กข 1234 สข"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold uppercase text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">ประเภทรถที่นำมาให้บริการ (Vehicle Class)</label>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="Executive Sedan">Executive Sedan (รถยนต์นั่งผู้บริหาร)</option>
                  <option value="VIP Cabin Van">VIP Cabin Van (รถตู้ VIP)</option>
                  <option value="SUV / MPV">SUV / MPV (รถยนต์อเนกประสงค์)</option>
                  <option value="Mini Bus / Charter">Mini Bus / Charter (รถมินิบัส / คณะ)</option>
                </select>
              </div>

              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">จำนวนที่นั่งผู้โดยสาร (Seat Capacity)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={vehicleCapacity}
                  onChange={(e) => setVehicleCapacity(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 tabular-nums focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                ประวัติและประสบการณ์ขับขี่ (เช่น เส้นทางที่ชำนาญ การรับรองผู้บริหาร หรือการอบรมความปลอดภัยที่ผ่านมา) *
              </label>
              <textarea
                rows={3}
                required
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                placeholder="อธิบายประสบการณ์ขับขี่ เส้นทางประจำ และทักษะการบริการผู้โดยสาร..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 flex items-center gap-2">
                <Compass className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  ผลประเมินปัจจุบัน:{' '}
                  <strong className={assessmentResult.passed ? 'text-emerald-700' : 'text-amber-700'}>
                    {assessmentResult.correct}/{assessmentResult.total} ({assessmentResult.score}%)
                  </strong>
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black inline-flex items-center gap-2 shadow-md shadow-indigo-200 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>กำลังส่งใบสมัคร...</span>
                  </>
                ) : currentUser ? (
                  <>
                    <Truck className="w-4 h-4" />
                    <span>ส่งใบสมัครและผลอบรมพนักงานขับรถ</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>เข้าสู่ระบบ Google และส่งใบสมัคร</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
